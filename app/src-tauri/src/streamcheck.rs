use serde::Serialize;
use std::time::Duration;
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamInfo {
    pub url: String,
    pub content_type: String,
    pub bitrate: Option<u32>,
    pub codec: Option<String>,
}
pub fn playlist(body: &str) -> Option<String> {
    body.lines()
        .map(str::trim)
        .find(|l| !l.is_empty() && !l.starts_with('#') && !l.starts_with('['))
        .map(str::to_string)
}
pub async fn check(url: &str) -> Result<StreamInfo, String> {
    if url.to_lowercase().contains(".m3u8") {
        return Err("HLS wordt niet ondersteund".into());
    }
    let c = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|e| e.to_string())?;
    let r = c.get(url).send().await.map_err(|e| e.to_string())?;
    let ct = r
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let br = r
        .headers()
        .get("icy-br")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok());
    if ct.contains("mpegurl") || url.ends_with(".pls") || url.ends_with(".m3u") {
        let body = r.text().await.map_err(|e| e.to_string())?;
        let u = playlist(&body).ok_or("Lege playlist")?;
        if u.to_lowercase().contains(".m3u8") {
            return Err("HLS wordt niet ondersteund".into());
        }
        return Box::pin(check(&u)).await;
    }
    if !ct.starts_with("audio/") {
        return Err(format!("Geen audio Content-Type: {ct}"));
    }
    Ok(StreamInfo {
        url: url.into(),
        content_type: ct,
        bitrate: br,
        codec: None,
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn m3u() {
        assert_eq!(
            playlist("#EXTM3U\nhttps://x/a.mp3"),
            Some("https://x/a.mp3".into())
        )
    }
}
