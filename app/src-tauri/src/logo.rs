use serde::Serialize;
#[derive(Serialize)]
pub struct Logo {
    pub path: String,
    pub color: String,
}
pub async fn fetch(url: &str) -> Result<Logo, String> {
    let u = reqwest::Url::parse(url).map_err(|e| e.to_string())?;
    let host = u.host_str().ok_or("URL mist host")?;
    Ok(Logo {
        path: format!("https://{host}/favicon.ico"),
        color: "#333333".into(),
    })
}
