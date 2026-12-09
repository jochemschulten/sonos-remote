//! Validate direct audio streams and resolve common playlist formats.

use serde::Serialize;
use std::time::Duration;

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StreamInfo {
    pub url: String,
    pub content_type: String,
    pub bitrate: Option<u32>,
    pub codec: Option<String>,
}

/// Extract the first playable entry from PLS or M3U text.
pub fn playlist(body: &str) -> Option<String> {
    if body
        .trim_start()
        .to_ascii_lowercase()
        .starts_with("[playlist]")
    {
        return body
            .lines()
            .filter_map(|line| line.trim().split_once('='))
            .find(|(key, value)| key.eq_ignore_ascii_case("File1") && !value.trim().is_empty())
            .map(|(_, value)| value.trim().to_owned());
    }
    body.lines()
        .map(str::trim)
        .find(|line| {
            !line.is_empty()
                && !line.starts_with('#')
                && !line.starts_with('[')
                && line.contains("://")
        })
        .map(str::to_owned)
}

fn is_playlist(url: &str, content_type: &str) -> bool {
    let path = url.split('?').next().unwrap_or(url).to_ascii_lowercase();
    path.ends_with(".pls")
        || path.ends_with(".m3u")
        || content_type.contains("mpegurl")
        || content_type.contains("scpls")
}

fn is_hls(url: &str, content_type: &str) -> bool {
    let path = url.split('?').next().unwrap_or(url).to_ascii_lowercase();
    path.ends_with(".m3u8")
        || content_type.contains("application/vnd.apple.mpegurl")
        || content_type.contains("application/x-mpegurl")
}

async fn check_inner(client: &reqwest::Client, url: &str, depth: u8) -> Result<StreamInfo, String> {
    if depth > 5 {
        return Err("Te veel playlistverwijzingen".into());
    }
    let response = client
        .get(url)
        .header(reqwest::header::RANGE, "bytes=0-2047")
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;
    let final_url = response.url().to_string();
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    if is_hls(&final_url, &content_type) {
        return Err("HLS wordt niet ondersteund".into());
    }
    let bitrate = response
        .headers()
        .get("icy-br")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u32>().ok());
    if is_playlist(&final_url, &content_type) {
        let mut response = response;
        let mut body = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
            if body.len() + chunk.len() > 512 * 1024 {
                return Err("Playlist is groter dan 512 KB".into());
            }
            body.extend_from_slice(&chunk);
        }
        let text = String::from_utf8_lossy(&body);
        let target = playlist(&text).ok_or("Lege of ongeldige playlist")?;
        let target = reqwest::Url::parse(&target)
            .or_else(|_| reqwest::Url::parse(&final_url)?.join(&target))
            .map_err(|error| error.to_string())?;
        return Box::pin(check_inner(client, target.as_str(), depth + 1)).await;
    }
    if !content_type.starts_with("audio/") {
        return Err(format!("Geen audio Content-Type: {content_type}"));
    }
    let codec = if content_type.contains("mpeg") || content_type.contains("mp3") {
        Some("MP3".into())
    } else if content_type.contains("aac") || content_type.contains("mp4") {
        Some("AAC".into())
    } else {
        None
    };
    Ok(StreamInfo {
        url: final_url,
        content_type,
        bitrate,
        codec,
    })
}

pub async fn check(url: &str) -> Result<StreamInfo, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|error| error.to_string())?;
    check_inner(&client, url, 0).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_pls_and_m3u_entries() {
        assert_eq!(
            playlist("[playlist]\nNumberOfEntries=1\nFile1=https://x/a.mp3"),
            Some("https://x/a.mp3".into())
        );
        assert_eq!(
            playlist("#EXTM3U\n#EXTINF:1\nhttps://x/a.mp3"),
            Some("https://x/a.mp3".into())
        );
        assert_eq!(playlist("#EXTM3U\n"), None);
    }

    #[test]
    fn detects_hls_by_extension_and_mime() {
        assert!(is_hls("https://example.test/live.m3u8?token=x", ""));
        assert!(is_hls(
            "https://example.test/live",
            "application/vnd.apple.mpegurl"
        ));
        assert!(!is_hls("https://example.test/live.mp3", "audio/mpeg"));
    }
}
