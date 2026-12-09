use crate::Speaker;
use std::collections::{HashMap, HashSet};
use std::net::{IpAddr, Ipv4Addr, UdpSocket};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Semaphore;

fn text(xml: &str, name: &str) -> Option<String> {
    let open = format!("<{name}>");
    let close = format!("</{name}>");
    let value = xml.split_once(&open)?.1.split_once(&close)?.0;
    Some(crate::sonos::soap::unesc(value))
}

/// Validates a device description and returns the Sonos identity advertised by it.
pub async fn check_speaker(ip: &str) -> Option<Speaker> {
    let response = reqwest::Client::builder()
        .timeout(Duration::from_millis(400))
        .build()
        .ok()?
        .get(format!("http://{ip}:1400/xml/device_description.xml"))
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let xml = response.text().await.ok()?;
    if !xml.to_ascii_lowercase().contains("sonos") {
        return None;
    }
    let room = text(&xml, "roomName").unwrap_or_else(|| "Onbekend".to_string());
    let name = text(&xml, "friendlyName").unwrap_or_else(|| room.clone());
    let model_name = text(&xml, "modelName").unwrap_or_default();
    let uuid = text(&xml, "UDN").map(|value| value.trim_start_matches("uuid:").to_string());
    Some(Speaker {
        ip: ip.to_string(),
        name,
        room,
        model_name,
        uuid,
    })
}

fn local_subnet() -> Option<[u8; 3]> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    match socket.local_addr().ok()?.ip() {
        IpAddr::V4(address) if !address.is_loopback() && !address.is_unspecified() => {
            let octets = address.octets();
            Some([octets[0], octets[1], octets[2]])
        }
        _ => None,
    }
}

async fn subnet_scan(found: tokio::sync::mpsc::UnboundedSender<Speaker>) {
    let Some(subnet) = local_subnet() else {
        return;
    };
    let semaphore = Arc::new(Semaphore::new(64));
    let mut tasks = tokio::task::JoinSet::new();
    for host in 1..=254 {
        let permit = match semaphore.clone().acquire_owned().await {
            Ok(permit) => permit,
            Err(_) => break,
        };
        let ip = Ipv4Addr::new(subnet[0], subnet[1], subnet[2], host).to_string();
        tasks.spawn(async move {
            let _permit = permit;
            check_speaker(&ip).await
        });
    }
    while let Some(result) = tasks.join_next().await {
        if let Ok(Some(speaker)) = result {
            let _ = found.send(speaker);
        }
    }
}

async fn ssdp_scan(found: tokio::sync::mpsc::UnboundedSender<Speaker>) {
    let responses = tokio::task::spawn_blocking(|| {
        let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
        socket.set_read_timeout(Some(Duration::from_millis(250))).ok()?;
        let request = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: urn:schemas-upnp-org:device:ZonePlayer:1\r\n\r\n";
        socket.send_to(request.as_bytes(), "239.255.255.250:1900").ok()?;
        let until = std::time::Instant::now() + Duration::from_secs(2);
        let mut results = Vec::new();
        let mut buffer = [0_u8; 4096];
        while std::time::Instant::now() < until {
            match socket.recv_from(&mut buffer) {
                Ok((length, _)) => {
                    let packet = String::from_utf8_lossy(&buffer[..length]);
                    if let Some(location) = packet.lines().find(|line| line.to_ascii_lowercase().starts_with("location:")) {
                        results.push(location[9..].trim().to_string());
                    }
                }
                Err(error) if matches!(error.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => continue,
                Err(_) => break,
            }
        }
        Some(results)
    }).await.ok().flatten().unwrap_or_default();
    let mut tasks = tokio::task::JoinSet::new();
    for url in responses {
        tasks.spawn(async move {
            let parsed = reqwest::Url::parse(&url).ok()?;
            let ip = parsed.host_str()?.to_string();
            let client = reqwest::Client::builder()
                .timeout(Duration::from_secs(2))
                .build()
                .ok()?;
            let xml = client.get(url).send().await.ok()?.text().await.ok()?;
            if !xml.to_ascii_lowercase().contains("sonos") {
                return None;
            }
            let room = text(&xml, "roomName").unwrap_or_else(|| "Onbekend".into());
            Some(Speaker {
                ip,
                name: text(&xml, "friendlyName").unwrap_or_else(|| room.clone()),
                room,
                model_name: text(&xml, "modelName").unwrap_or_default(),
                uuid: text(&xml, "UDN").map(|value| value.trim_start_matches("uuid:").to_string()),
            })
        });
    }
    while let Some(result) = tasks.join_next().await {
        if let Ok(Some(speaker)) = result {
            let _ = found.send(speaker);
        }
    }
}

/// Merges discoveries by UUID and IP, replacing stale cached identity on IP reuse.
pub fn merge_speakers(existing: &[Speaker], discovered: &[Speaker]) -> Vec<Speaker> {
    let mut by_ip: HashMap<String, Speaker> = existing
        .iter()
        .cloned()
        .map(|speaker| (speaker.ip.clone(), speaker))
        .collect();
    let mut order: Vec<String> = existing.iter().map(|speaker| speaker.ip.clone()).collect();
    for speaker in discovered {
        if !by_ip.contains_key(&speaker.ip) {
            order.push(speaker.ip.clone());
        }
        by_ip.insert(speaker.ip.clone(), speaker.clone());
    }
    let discovered_ids: HashSet<&str> = discovered
        .iter()
        .filter_map(|speaker| speaker.uuid.as_deref())
        .collect();
    let mut seen_ids = HashSet::new();
    order
        .into_iter()
        .filter_map(|ip| by_ip.remove(&ip))
        .filter(|speaker| {
            if let Some(uuid) = speaker.uuid.as_deref() {
                if discovered_ids.contains(uuid)
                    && !discovered
                        .iter()
                        .any(|entry| entry.ip == speaker.ip && entry.uuid.as_deref() == Some(uuid))
                {
                    return false;
                }
                seen_ids.insert(uuid.to_string())
            } else {
                true
            }
        })
        .collect()
}

/// Checks cached devices first, then performs SSDP and local /24 discovery concurrently.
pub async fn discover<F>(cached: Vec<Speaker>, on_update: F) -> Result<Vec<Speaker>, String>
where
    F: Fn(&[Speaker]) + Send + Sync + 'static,
{
    let callback = Arc::new(on_update);
    let mut checks = tokio::task::JoinSet::new();
    for old in cached {
        let callback = callback.clone();
        checks.spawn(async move {
            check_speaker(&old.ip)
                .await
                .map(|speaker| (speaker, callback))
        });
    }
    let mut current = Vec::new();
    while let Some(result) = checks.join_next().await {
        if let Ok(Some((speaker, callback))) = result {
            current = merge_speakers(&current, &[speaker]);
            callback(&current);
        }
    }
    let (sender, mut receiver) = tokio::sync::mpsc::unbounded_channel();
    let ssdp = tokio::spawn(ssdp_scan(sender.clone()));
    let subnet = tokio::spawn(subnet_scan(sender.clone()));
    drop(sender);
    while let Some(speaker) = receiver.recv().await {
        current = merge_speakers(&current, &[speaker]);
        callback(&current);
    }
    let _ = tokio::join!(ssdp, subnet);
    Ok(current)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn speaker(ip: &str, uuid: &str) -> Speaker {
        Speaker {
            ip: ip.into(),
            name: uuid.into(),
            room: "Room".into(),
            model_name: "One".into(),
            uuid: Some(uuid.into()),
        }
    }
    #[test]
    fn merge_replaces_stale_uuid_at_reused_ip_and_deduplicates_identity() {
        let merged = merge_speakers(
            &[
                speaker("192.168.1.2", "OLD"),
                speaker("192.168.1.3", "KEEP"),
            ],
            &[
                speaker("192.168.1.2", "NEW"),
                speaker("192.168.1.4", "KEEP"),
            ],
        );
        assert_eq!(
            merged
                .iter()
                .map(|entry| entry.uuid.as_deref().unwrap())
                .collect::<Vec<_>>(),
            vec!["NEW", "KEEP"]
        );
    }
    #[test]
    fn parses_device_description_fixture() {
        let xml = "<root><roomName>Living</roomName><friendlyName>Sonos Living</friendlyName><modelName>Sonos One</modelName><UDN>uuid:RINCON_A1</UDN></root>";
        assert_eq!(text(xml, "roomName").as_deref(), Some("Living"));
        assert_eq!(text(xml, "UDN").as_deref(), Some("uuid:RINCON_A1"));
    }
}
