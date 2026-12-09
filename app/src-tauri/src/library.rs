use crate::catalog::Station;
pub fn seed() -> Vec<Station> {
    vec![
        Station {
            id: "bnr".into(),
            name: "BNR Nieuwsradio".into(),
            url: "https://stream.bnr.nl/bnr_mp3_128_03".into(),
            country: "Netherlands".into(),
            countrycode: "NL".into(),
            tags: "news".into(),
            ..Default::default()
        },
        Station {
            id: "fip".into(),
            name: "FIP".into(),
            url: "https://icecast.radiofrance.fr/fip-midfi.mp3".into(),
            country: "France".into(),
            countrycode: "FR".into(),
            tags: "jazz".into(),
            ..Default::default()
        },
    ]
}
pub fn my_stations() -> Vec<Station> {
    vec![]
}
pub fn recent() -> Vec<Station> {
    vec![]
}
pub fn add(_: Station) -> Result<(), String> {
    Ok(())
}
pub fn remove(_: &str) -> Result<(), String> {
    Ok(())
}
pub fn reorder(_: Vec<String>) -> Result<(), String> {
    Ok(())
}
