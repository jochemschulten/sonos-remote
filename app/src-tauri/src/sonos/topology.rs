use serde::Serialize;
use crate::sonos::soap::{soap, esc};
const NS:&str="urn:schemas-upnp-org:service:ZoneGroupTopology:1";
const AV:&str="urn:schemas-upnp-org:service:AVTransport:1";
#[derive(Serialize,Clone)]#[serde(rename_all="camelCase")] pub struct Member{pub uuid:String,pub ip:String,pub room:String}
#[derive(Serialize,Clone)]#[serde(rename_all="camelCase")] pub struct ZoneGroup{pub coordinator_uuid:String,pub coordinator_ip:String,pub room:String,pub members:Vec<Member>}
fn attr(s:&str,n:&str)->Option<String>{let k=format!("{n}=\"");Some(s.split_once(&k)?.1.split_once('"')?.0.to_string())}
pub fn parse(xml:&str)->Vec<ZoneGroup>{
 let decoded=xml.replace("&lt;","<").replace("&gt;",">").replace("&quot;","\"").replace("&amp;","&");let mut out=vec![];
 for part in decoded.split("<ZoneGroup ").skip(1){let Some(coord)=attr(part,"Coordinator") else{continue};let chunk=part.split("</ZoneGroup>").next().unwrap_or("");let mut ms=vec![];
 for m in chunk.split("<ZoneGroupMember ").skip(1){let a=m.split("/>").next().unwrap_or(m);if attr(a,"Invisible").as_deref()==Some("1"){continue}let uuid=attr(a,"UUID").unwrap_or_default();if uuid.is_empty(){continue}let loc=attr(a,"Location").unwrap_or_default();let ip=loc.split("//").nth(1).unwrap_or("").split(':').next().unwrap_or("").to_string();ms.push(Member{uuid,ip,room:attr(a,"ZoneName").unwrap_or_default()})}
 if ms.is_empty(){continue}let c=ms.iter().find(|m|m.uuid==coord).unwrap_or(&ms[0]);out.push(ZoneGroup{coordinator_uuid:coord,coordinator_ip:c.ip.clone(),room:c.room.clone(),members:ms});}out
}
pub async fn groups(ip:&str)->Result<Vec<ZoneGroup>,String>{let x=soap(ip,"/ZoneGroupTopology/Control",NS,"GetZoneGroupState","").await?;let st=x.split_once("<ZoneGroupState>").and_then(|p|p.1.split_once("</ZoneGroupState>")).map(|p|p.0).unwrap_or("");Ok(parse(st))}
pub async fn join(ip:&str,uuid:&str)->Result<(),String>{soap(ip,"/MediaRenderer/AVTransport/Control",AV,"SetAVTransportURI",&format!("<InstanceID>0</InstanceID><CurrentURI>x-rincon:{}</CurrentURI><CurrentURIMetaData></CurrentURIMetaData>",esc(uuid))).await.map(|_|())}
pub async fn leave(ip:&str)->Result<(),String>{soap(ip,"/MediaRenderer/AVTransport/Control",AV,"BecomeCoordinatorOfStandaloneGroup","<InstanceID>0</InstanceID>").await.map(|_|())}
#[cfg(test)]mod tests{use super::*;#[test]fn topology_skips_invisible(){let x="&lt;ZoneGroup Coordinator=\"RINCON_A\"&gt;&lt;ZoneGroupMember UUID=\"RINCON_A\" ZoneName=\"Living\" Location=\"http://1.2.3.4:1400/x\"/&gt;&lt;ZoneGroupMember UUID=\"RINCON_B\" ZoneName=\"sat\" Invisible=\"1\"/&gt;&lt;/ZoneGroup&gt;";assert_eq!(parse(x)[0].members.len(),1)}}
