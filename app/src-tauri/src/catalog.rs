use serde::{Deserialize, Serialize};
#[derive(Clone, Serialize, Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Station {
    pub id: String,
    pub name: String,
    pub url: String,
    pub country: String,
    pub countrycode: String,
    pub tags: String,
    pub favicon: Option<String>,
    pub codec: Option<String>,
    pub bitrate: Option<u32>,
}
pub fn acceptable(codec: &str, hls: u8, last: u8) -> bool {
    hls == 0 && last == 1 && ["MP3", "AAC", "AAC+"].contains(&codec.to_ascii_uppercase().as_str())
}
pub fn search(q: &str) -> Vec<Station> {
    let q = q.to_lowercase();
    crate::library::seed()
        .into_iter()
        .filter(|s| s.name.to_lowercase().contains(&q) || s.tags.to_lowercase().contains(&q))
        .collect()
}
pub async fn refresh() -> Result<(), String> {
    for host in ["all", "de1", "de2", "fi1"] {
        let u = format!("https://{}.api.radio-browser.info/json/stations", host);
        if let Ok(r) = reqwest::get(&u).await {
            if r.status().is_success() {
                return Ok(());
            }
        }
    }
    Err("Radio-browser mirrors unavailable".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn filter() {
        assert!(acceptable("MP3", 0, 1));
        assert!(!acceptable("AAC", 1, 1));
        assert!(!acceptable("OGG", 0, 1))
    }
}
