use crate::sonos::soap::{esc, soap, unesc};
use serde::Serialize;

const NAMESPACE: &str = "urn:schemas-upnp-org:service:ZoneGroupTopology:1";
const AV: &str = "urn:schemas-upnp-org:service:AVTransport:1";

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Member {
    pub uuid: String,
    pub ip: String,
    pub room: String,
}
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ZoneGroup {
    pub coordinator_uuid: String,
    pub coordinator_ip: String,
    pub room: String,
    pub members: Vec<Member>,
}

fn attribute(xml: &str, name: &str) -> Option<String> {
    let marker = format!("{name}=\"");
    xml.split_once(&marker)?
        .1
        .split_once('"')
        .map(|pair| unesc(pair.0))
}
fn elements<'a>(xml: &'a str, name: &str) -> Vec<&'a str> {
    let marker = format!("<{name}");
    let mut rest = xml;
    let mut found = Vec::new();
    while let Some(index) = rest.find(&marker) {
        rest = &rest[index + marker.len()..];
        if rest.starts_with('>') || rest.starts_with('/') {
            continue;
        }
        if let Some(end) = rest.find('>') {
            found.push(&rest[..end]);
            rest = &rest[end + 1..];
        } else {
            break;
        }
    }
    found
}

/// Parses the escaped ZoneGroupState payload, excluding bonded invisible devices.
pub fn parse(xml: &str) -> Vec<ZoneGroup> {
    let decoded = unesc(&unesc(xml));
    let mut result = Vec::new();
    let mut rest = decoded.as_str();
    while let Some(start) = rest.find("<ZoneGroup ") {
        rest = &rest[start + "<ZoneGroup ".len()..];
        let Some(open_end) = rest.find('>') else {
            break;
        };
        let header = &rest[..open_end];
        let Some(coordinator) = attribute(header, "Coordinator") else {
            rest = &rest[open_end + 1..];
            continue;
        };
        let content = &rest[open_end + 1..];
        let Some(group_end) = content.find("</ZoneGroup>") else {
            break;
        };
        let mut members = Vec::new();
        for member in elements(&content[..group_end], "ZoneGroupMember") {
            if attribute(member, "Invisible").as_deref() == Some("1") {
                continue;
            }
            let uuid = attribute(member, "UUID").unwrap_or_default();
            if uuid.is_empty() {
                continue;
            }
            let location = attribute(member, "Location").unwrap_or_default();
            let ip = location
                .split_once("//")
                .map(|pair| pair.1.split([':', '/']).next().unwrap_or(""))
                .unwrap_or("")
                .to_string();
            members.push(Member {
                uuid,
                ip,
                room: attribute(member, "ZoneName").unwrap_or_default(),
            });
        }
        if let Some(coordinator_member) = members
            .iter()
            .find(|member| member.uuid == coordinator)
            .or_else(|| members.first())
        {
            result.push(ZoneGroup {
                coordinator_uuid: coordinator,
                coordinator_ip: coordinator_member.ip.clone(),
                room: coordinator_member.room.clone(),
                members,
            });
        }
        rest = &content[group_end + "</ZoneGroup>".len()..];
    }
    result
}

pub async fn get_zone_group_state(ip: &str) -> Result<Vec<ZoneGroup>, String> {
    let response = soap(
        ip,
        "/ZoneGroupTopology/Control",
        NAMESPACE,
        "GetZoneGroupState",
        "",
    )
    .await?;
    let state = crate::sonos::soap::tag(&response, "ZoneGroupState").unwrap_or("");
    Ok(parse(state))
}
pub async fn join_group(member_ip: &str, coordinator_uuid: &str) -> Result<(), String> {
    soap(member_ip, "/MediaRenderer/AVTransport/Control", AV, "SetAVTransportURI", &format!("<InstanceID>0</InstanceID><CurrentURI>x-rincon:{}</CurrentURI><CurrentURIMetaData></CurrentURIMetaData>", esc(coordinator_uuid))).await.map(|_| ())
}
pub async fn leave_group(member_ip: &str) -> Result<(), String> {
    soap(
        member_ip,
        "/MediaRenderer/AVTransport/Control",
        AV,
        "BecomeCoordinatorOfStandaloneGroup",
        "<InstanceID>0</InstanceID>",
    )
    .await
    .map(|_| ())
}

/// Backwards-compatible name used by the read-only integration test.
pub async fn groups(ip: &str) -> Result<Vec<ZoneGroup>, String> {
    get_zone_group_state(ip).await
}

#[cfg(test)]
mod tests {
    use super::*;
    const FIXTURE: &str = "&amp;lt;ZoneGroups&amp;gt;&amp;lt;ZoneGroup Coordinator=\"RINCON_A\"&amp;gt;&amp;lt;ZoneGroupMember UUID=\"RINCON_A\" ZoneName=\"Living\" Location=\"http://192.168.1.2:1400/xml\"/&amp;gt;&amp;lt;ZoneGroupMember UUID=\"RINCON_B\" ZoneName=\"Kitchen\" Location=\"http://192.168.1.3:1400/xml\"/&amp;gt;&amp;lt;ZoneGroupMember UUID=\"RINCON_SUB\" ZoneName=\"Sub\" Invisible=\"1\"/&amp;gt;&amp;lt;/ZoneGroup&amp;gt;&amp;lt;ZoneGroup Coordinator=\"RINCON_C\"&amp;gt;&amp;lt;ZoneGroupMember UUID=\"RINCON_C\" ZoneName=\"Office\" Location=\"http://192.168.1.4:1400/xml\"/&amp;gt;&amp;lt;/ZoneGroup&amp;gt;&amp;lt;/ZoneGroups&amp;gt;";
    #[test]
    fn parses_grouped_and_standalone_speakers_and_ignores_satellites() {
        let groups = parse(FIXTURE);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].members.len(), 2);
        assert_eq!(groups[0].coordinator_ip, "192.168.1.2");
        assert_eq!(groups[1].members.len(), 1);
    }
}
