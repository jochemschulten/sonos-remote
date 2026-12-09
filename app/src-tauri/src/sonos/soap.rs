use serde::Serialize;
use std::sync::OnceLock;
use std::time::Duration;

const AV: &str = "urn:schemas-upnp-org:service:AVTransport:1";
const RC: &str = "urn:schemas-upnp-org:service:RenderingControl:1";
const GRC: &str = "urn:schemas-upnp-org:service:GroupRenderingControl:1";

static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn client() -> Result<&'static reqwest::Client, String> {
    if let Some(client) = CLIENT.get() {
        return Ok(client);
    }
    let built = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|error| error.to_string())?;
    let _ = CLIENT.set(built);
    CLIENT
        .get()
        .ok_or_else(|| "Kon HTTP-client niet initialiseren".to_string())
}

/// Encodeert tekst als XML-tekst of attribuutwaarde.
pub fn esc(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

/// Decodeert één XML-escapinglaag; ampersands moeten als laatste worden verwerkt.
pub fn unesc(value: &str) -> String {
    value
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

pub async fn soap(
    ip: &str,
    path: &str,
    namespace: &str,
    action: &str,
    inner: &str,
) -> Result<String, String> {
    let body = format!(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?><s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:{action} xmlns:u=\"{namespace}\">{inner}</u:{action}></s:Body></s:Envelope>"
    );
    let response = client()?
        .post(format!("http://{ip}:1400{path}"))
        .header("Content-Type", "text/xml; charset=\"utf-8\"")
        .header("SOAPACTION", format!("\"{namespace}#{action}\""))
        .body(body)
        .send()
        .await
        .map_err(|error| format!("Sonos {action} @ {ip}: {error}"))?;
    let status = response.status();
    let text = response.text().await.map_err(|error| error.to_string())?;
    if !status.is_success() {
        return Err(format!(
            "Sonos {action} faalde ({status}): {}",
            &text[..text.len().min(200)]
        ));
    }
    Ok(text)
}

/// Haalt de inhoud van een eenvoudig XML-element op.
pub fn tag<'a>(xml: &'a str, name: &str) -> Option<&'a str> {
    let open = format!("<{name}>");
    let close = format!("</{name}>");
    xml.split_once(&open)?
        .1
        .split_once(&close)
        .map(|pair| pair.0)
}

pub fn radio_uri(url: &str) -> String {
    if url.starts_with("x-") {
        url.to_string()
    } else {
        let without_scheme = url
            .strip_prefix("http://")
            .or_else(|| url.strip_prefix("https://"))
            .unwrap_or(url);
        format!("x-rincon-mp3radio://{without_scheme}")
    }
}

pub fn radio_metadata(title: &str) -> String {
    format!(
        r#"<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"><item id="R:0/0/0" parentID="R:0/0" restricted="true"><dc:title>{}</dc:title><upnp:class>object.item.audioItem.audioBroadcast</upnp:class><desc id="cdudn" nameSpace="urn:schemas-rinconnetworks-com:metadata-1-0/">SA_RINCON65031_</desc></item></DIDL-Lite>"#,
        esc(title)
    )
}

pub async fn play_radio(ip: &str, url: &str, title: &str) -> Result<(), String> {
    let uri = radio_uri(url);
    let metadata = radio_metadata(title);
    soap(ip, "/MediaRenderer/AVTransport/Control", AV, "SetAVTransportURI", &format!("<InstanceID>0</InstanceID><CurrentURI>{}</CurrentURI><CurrentURIMetaData>{}</CurrentURIMetaData>", esc(&uri), esc(&metadata))).await?;
    soap(
        ip,
        "/MediaRenderer/AVTransport/Control",
        AV,
        "Play",
        "<InstanceID>0</InstanceID><Speed>1</Speed>",
    )
    .await?;
    Ok(())
}

pub async fn stop(ip: &str) -> Result<(), String> {
    transport(ip, "Stop", "<InstanceID>0</InstanceID>").await
}
pub async fn pause(ip: &str) -> Result<(), String> {
    transport(ip, "Pause", "<InstanceID>0</InstanceID>").await
}
async fn transport(ip: &str, action: &str, args: &str) -> Result<(), String> {
    soap(ip, "/MediaRenderer/AVTransport/Control", AV, action, args)
        .await
        .map(|_| ())
}

pub async fn get_transport_state(ip: &str) -> Result<String, String> {
    let xml = soap(
        ip,
        "/MediaRenderer/AVTransport/Control",
        AV,
        "GetTransportInfo",
        "<InstanceID>0</InstanceID>",
    )
    .await?;
    Ok(tag(&xml, "CurrentTransportState")
        .unwrap_or("UNKNOWN")
        .to_string())
}
async fn volume_call(ip: &str, group: bool, action: &str, args: &str) -> Result<String, String> {
    let (path, namespace) = if group {
        ("/MediaRenderer/GroupRenderingControl/Control", GRC)
    } else {
        ("/MediaRenderer/RenderingControl/Control", RC)
    };
    soap(ip, path, namespace, action, args).await
}
async fn read_volume(ip: &str, group: bool) -> Result<u8, String> {
    let args = if group {
        "<InstanceID>0</InstanceID>"
    } else {
        "<InstanceID>0</InstanceID><Channel>Master</Channel>"
    };
    let xml = volume_call(
        ip,
        group,
        if group { "GetGroupVolume" } else { "GetVolume" },
        args,
    )
    .await?;
    Ok(tag(&xml, "CurrentVolume")
        .and_then(|value| value.parse().ok())
        .unwrap_or(0))
}
async fn write_volume(ip: &str, group: bool, value: u8) -> Result<(), String> {
    let args = if group {
        format!(
            "<InstanceID>0</InstanceID><DesiredVolume>{}</DesiredVolume>",
            value.min(100)
        )
    } else {
        format!(
            "<InstanceID>0</InstanceID><Channel>Master</Channel><DesiredVolume>{}</DesiredVolume>",
            value.min(100)
        )
    };
    volume_call(
        ip,
        group,
        if group { "SetGroupVolume" } else { "SetVolume" },
        &args,
    )
    .await
    .map(|_| ())
}
pub async fn get_volume(ip: &str) -> Result<u8, String> {
    read_volume(ip, false).await
}
pub async fn set_volume(ip: &str, value: u8) -> Result<(), String> {
    write_volume(ip, false, value).await
}
pub async fn get_group_volume(ip: &str) -> Result<u8, String> {
    read_volume(ip, true).await
}
pub async fn set_group_volume(ip: &str, value: u8) -> Result<(), String> {
    write_volume(ip, true, value).await
}

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NowPlaying {
    pub state: String,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub stream_content: Option<String>,
    pub station_name: Option<String>,
    pub uri: Option<String>,
}
fn nested_value(xml: &str, name: &str) -> Option<String> {
    tag(xml, name).map(unesc).filter(|value| !value.is_empty())
}

pub async fn now_playing(ip: &str) -> Result<NowPlaying, String> {
    let (transport, position, media) = tokio::try_join!(
        soap(
            ip,
            "/MediaRenderer/AVTransport/Control",
            AV,
            "GetTransportInfo",
            "<InstanceID>0</InstanceID>"
        ),
        soap(
            ip,
            "/MediaRenderer/AVTransport/Control",
            AV,
            "GetPositionInfo",
            "<InstanceID>0</InstanceID>"
        ),
        soap(
            ip,
            "/MediaRenderer/AVTransport/Control",
            AV,
            "GetMediaInfo",
            "<InstanceID>0</InstanceID>"
        )
    )?;
    let state = tag(&transport, "CurrentTransportState")
        .unwrap_or("UNKNOWN")
        .to_string();
    let track = tag(&position, "TrackMetaData")
        .map(unesc)
        .unwrap_or_default();
    let media = tag(&media, "CurrentURIMetaData")
        .map(unesc)
        .unwrap_or_default();
    Ok(NowPlaying {
        state,
        title: nested_value(&track, "dc:title"),
        artist: nested_value(&track, "dc:creator"),
        album: nested_value(&track, "upnp:album"),
        stream_content: nested_value(&track, "r:streamContent"),
        station_name: nested_value(&media, "dc:title"),
        uri: tag(&position, "TrackURI")
            .map(str::to_string)
            .filter(|value| !value.is_empty()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn xml_escape_and_unescape_preserve_double_encoded_entities() {
        assert_eq!(esc("a&<\"'"), "a&amp;&lt;&quot;&apos;");
        assert_eq!(unesc("&amp;quot;"), "&quot;");
    }
    #[test]
    fn radio_uri_and_didl_match_reference_wire_format() {
        assert_eq!(
            radio_uri("https://radio.example/live"),
            "x-rincon-mp3radio://radio.example/live"
        );
        assert_eq!(radio_uri("x-sonosapi-stream:abc"), "x-sonosapi-stream:abc");
        let didl = radio_metadata("Rock & Jazz");
        assert!(didl.contains("<dc:title>Rock &amp; Jazz</dc:title>"));
        assert!(didl.contains("SA_RINCON65031_"));
        assert_eq!(esc(&didl).matches("&amp;lt;").count(), 0);
    }
    #[test]
    fn parses_volume_wire_response() {
        assert_eq!(
            tag("<CurrentVolume>37</CurrentVolume>", "CurrentVolume")
                .unwrap()
                .parse::<u8>()
                .unwrap(),
            37
        );
    }
    #[test]
    fn parses_now_playing_fields_from_fixture() {
        let encoded = "&lt;DIDL-Lite&gt;&lt;dc:title&gt;Artist - Song&lt;/dc:title&gt;&lt;dc:creator&gt;Artist&lt;/dc:creator&gt;&lt;upnp:album&gt;Album&lt;/upnp:album&gt;&lt;r:streamContent&gt;Artist - Song&lt;/r:streamContent&gt;&lt;/DIDL-Lite&gt;";
        let track = unesc(encoded);
        assert_eq!(
            nested_value(&track, "r:streamContent").as_deref(),
            Some("Artist - Song")
        );
        assert_eq!(
            nested_value(&track, "dc:creator").as_deref(),
            Some("Artist")
        );
    }
}
