//! Radio-browser catalogue ingestion, filtering and local search.

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

const MIRRORS: [&str; 3] = [
    "https://all.api.radio-browser.info",
    "https://de1.api.radio-browser.info",
    "https://de2.api.radio-browser.info",
];
static ACTIVE_MIRROR: OnceLock<Mutex<Option<&'static str>>> = OnceLock::new();

fn active_mirror() -> Option<&'static str> {
    ACTIVE_MIRROR
        .get_or_init(|| Mutex::new(None))
        .lock()
        .ok()
        .and_then(|mirror| *mirror)
}

fn remember_mirror(mirror: Option<&'static str>) {
    if let Ok(mut active) = ACTIVE_MIRROR.get_or_init(|| Mutex::new(None)).lock() {
        *active = mirror;
    }
}

async fn fetch_records(
    client: &reqwest::Client,
    mirror: &'static str,
) -> Result<Vec<Value>, String> {
    let response = client
        .get(format!("{mirror}/json/stations/search?hidebroken=true&order=clickcount&reverse=true&limit=10000"))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;
    response
        .json::<Vec<Value>>()
        .await
        .map_err(|error| error.to_string())
}

/// Probe a mirror with a lightweight request before starting the large download.
async fn probe_mirror(mirror: &'static str) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()
        .map_err(|error| error.to_string())?;
    client
        .get(format!("{mirror}/json/stats"))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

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
    pub place: Option<String>,
    pub homepage: Option<String>,
    pub votes: Option<u32>,
    pub clickcount: Option<u32>,
    pub is_own: Option<bool>,
}

#[derive(Clone, Debug, Default)]
pub struct SearchOptions {
    pub query: String,
    pub country: Option<String>,
    pub tag: Option<String>,
    pub sort: Option<String>,
    pub offset: usize,
    pub limit: usize,
}

/// A page of catalog results and whether another page may be available.
#[derive(Clone, Serialize, Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub stations: Vec<Station>,
    pub more: bool,
}

/// Match the set of directly playable Sonos formats supported by the app.
pub fn acceptable(codec: &str, hls: bool, last_check_ok: bool) -> bool {
    !hls && last_check_ok
        && ["MP3", "AAC", "AAC+", "AACP"].contains(&codec.to_ascii_uppercase().as_str())
}

fn map_station(raw: &Value) -> Option<Station> {
    let url = raw["url_resolved"]
        .as_str()
        .filter(|value| !value.is_empty())
        .or_else(|| raw["url"].as_str())
        .unwrap_or_default()
        .to_owned();
    let codec = raw["codec"]
        .as_str()
        .unwrap_or_default()
        .to_ascii_uppercase();
    if url.is_empty()
        || !acceptable(
            &codec,
            raw["hls"].as_i64().unwrap_or(0) == 1 || raw["hls"].as_str() == Some("1"),
            raw["lastcheckok"].as_i64().unwrap_or(0) == 1,
        )
        || url
            .to_ascii_lowercase()
            .split('?')
            .next()
            .unwrap_or(&url)
            .ends_with(".m3u8")
    {
        return None;
    }
    Some(Station {
        id: raw["stationuuid"].as_str().unwrap_or(&url).to_owned(),
        name: raw["name"].as_str().unwrap_or_default().trim().to_owned(),
        url,
        country: raw["country"].as_str().unwrap_or_default().to_owned(),
        countrycode: raw["countrycode"].as_str().unwrap_or_default().to_owned(),
        tags: raw["tags"].as_str().unwrap_or_default().to_owned(),
        favicon: raw["favicon"]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(str::to_owned),
        codec: (!codec.is_empty()).then_some(codec),
        bitrate: raw["bitrate"].as_u64().map(|n| n as u32),
        place: raw["state"].as_str().map(str::to_owned),
        homepage: raw["homepage"]
            .as_str()
            .filter(|value| !value.is_empty())
            .map(str::to_owned),
        votes: raw["votes"].as_u64().map(|n| n as u32),
        clickcount: raw["clickcount"].as_u64().map(|n| n as u32),
        is_own: None,
    })
}

/// Race all known API mirrors and return the first valid full station list.
pub async fn download() -> Result<Vec<Station>, String> {
    let mut probes = tokio::task::JoinSet::new();
    let preferred = active_mirror();
    let mirrors = MIRRORS.into_iter().collect::<Vec<_>>();
    let mirrors = if let Some(preferred) = preferred {
        std::iter::once(preferred)
            .chain(mirrors.into_iter().filter(|mirror| *mirror != preferred))
            .collect::<Vec<_>>()
    } else {
        mirrors
    };
    for mirror in mirrors {
        probes.spawn(async move { probe_mirror(mirror).await.map(|()| mirror) });
    }
    let winner = loop {
        match probes.join_next().await {
            Some(Ok(Ok(mirror))) => break mirror,
            Some(_) => continue,
            None => return Err("Radio-browser mirrors zijn onbereikbaar".to_owned()),
        }
    };
    probes.abort_all();
    let mut candidates = vec![winner];
    candidates.extend(MIRRORS.into_iter().filter(|mirror| *mirror != winner));
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .gzip(true)
        .build()
        .map_err(|e| e.to_string())?;
    for mirror in candidates {
        match fetch_records(&client, mirror).await {
            Ok(records) => {
                remember_mirror(Some(mirror));
                let mut seen = std::collections::HashSet::new();
                return Ok(records
                    .iter()
                    .filter_map(map_station)
                    .filter(|station| seen.insert(station.url.clone()))
                    .collect());
            }
            Err(_) => continue,
        }
    }
    remember_mirror(None);
    Err("Radio-browser spiegels reageerden op de probe maar de catalogusdownload mislukte".into())
}

/// Download the complete radio-browser country list from the active mirror set.
pub async fn download_countries() -> Result<Vec<Value>, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .gzip(true)
        .build()
        .map_err(|error| error.to_string())?;
    let mut probes = tokio::task::JoinSet::new();
    let preferred_probe = active_mirror();
    for mirror in MIRRORS {
        probes.spawn(async move { probe_mirror(mirror).await.map(|()| mirror) });
    }
    let winner = loop {
        match probes.join_next().await {
            Some(Ok(Ok(mirror))) => break Some(mirror),
            Some(_) => continue,
            None => break None,
        }
    };
    probes.abort_all();
    let preferred = winner.or(preferred_probe);
    let mirrors = preferred.into_iter().chain(
        MIRRORS
            .into_iter()
            .filter(|mirror| Some(*mirror) != preferred),
    );
    let mut last_error = None;
    for mirror in mirrors {
        let response = client
            .get(format!("{mirror}/json/countries?hidebroken=true"))
            .send()
            .await
            .and_then(reqwest::Response::error_for_status);
        match response {
            Ok(response) => match response.json::<Vec<Value>>().await {
                Ok(countries) => {
                    let mut countries = countries
                        .into_iter()
                        .filter_map(|mut country| {
                            let code = country["iso_3166_1"]
                                .as_str()
                                .or_else(|| country["countrycode"].as_str())
                                .unwrap_or_default()
                                .trim()
                                .to_ascii_uppercase();
                            let name = country["name"]
                                .as_str()
                                .or_else(|| country["country"].as_str())
                                .unwrap_or_default()
                                .trim()
                                .to_owned();
                            if code.is_empty() || name.is_empty() {
                                return None;
                            }
                            country["code"] = Value::String(code);
                            country["name"] = Value::String(name);
                            country["stationCount"] = country["stationcount"].clone();
                            Some(country)
                        })
                        .collect::<Vec<_>>();
                    countries
                        .sort_by(|left, right| left["code"].as_str().cmp(&right["code"].as_str()));
                    return Ok(countries);
                }
                Err(error) => last_error = Some(error.to_string()),
            },
            Err(error) => last_error = Some(error.to_string()),
        }
    }
    Err(format!(
        "Landenlijst ophalen mislukt: {}",
        last_error.unwrap_or_else(|| "geen mirror beschikbaar".to_owned())
    ))
}

/// Replace the catalogue atomically, including metadata used for freshness checks.
pub fn replace(connection: &Connection, stations: &[Station], now: i64) -> rusqlite::Result<()> {
    let transaction = connection.unchecked_transaction()?;
    transaction.execute("DELETE FROM stations", [])?;
    {
        let mut statement = transaction.prepare("INSERT INTO stations(id,name,url,country,countrycode,tags,place,favicon,codec,bitrate,clickcount,votes,homepage) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")?;
        for station in stations {
            statement.execute(params![
                station.id,
                station.name,
                station.url,
                station.country,
                station.countrycode,
                station.tags,
                station.place.as_deref().unwrap_or_default(),
                station.favicon,
                station.codec,
                station.bitrate,
                station.clickcount.unwrap_or_default(),
                station.votes.unwrap_or_default(),
                station.homepage
            ])?;
        }
    }
    transaction.execute("INSERT INTO kv(key,value) VALUES('catalog_updated',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [now.to_string()])?;
    transaction.commit()
}

fn row_station(row: &rusqlite::Row<'_>) -> rusqlite::Result<Station> {
    Ok(Station {
        id: row.get(0)?,
        name: row.get(1)?,
        url: row.get(2)?,
        country: row.get(3)?,
        countrycode: row.get(4)?,
        tags: row.get(5)?,
        favicon: row.get(6)?,
        codec: row.get(7)?,
        bitrate: row.get(8)?,
        place: row.get(9)?,
        homepage: row.get(12)?,
        votes: Some(row.get(10)?),
        clickcount: Some(row.get(11)?),
        is_own: None,
    })
}

/// Search the local FTS catalogue with token-prefix matching and stable ordering.
pub fn search_in(
    connection: &Connection,
    options: &SearchOptions,
) -> rusqlite::Result<Vec<Station>> {
    let limit = options.limit.clamp(1, 200) as i64;
    let offset = options.offset as i64;
    let country = options.country.as_deref().unwrap_or("");
    let tag = options.tag.as_deref().unwrap_or("");
    let expression = options
        .query
        .split_whitespace()
        .map(|word| format!("{}*", word.replace('"', "")))
        .collect::<Vec<_>>()
        .join(" ");
    let order = if options.sort.as_deref() == Some("name") {
        "s.name COLLATE NOCASE"
    } else {
        "s.clickcount DESC,s.votes DESC,s.name COLLATE NOCASE"
    };
    let sql = if options.query.trim().is_empty() {
        format!("SELECT s.id,s.name,s.url,s.country,s.countrycode,s.tags,s.favicon,s.codec,s.bitrate,s.place,s.votes,s.clickcount,s.homepage FROM stations s WHERE (?1='' OR s.countrycode=?1) AND (?2='' OR (' '||lower(s.tags)||' ') LIKE (' %'||lower(?2)||'%')) ORDER BY {order} LIMIT ?3 OFFSET ?4")
    } else {
        format!("SELECT s.id,s.name,s.url,s.country,s.countrycode,s.tags,s.favicon,s.codec,s.bitrate,s.place,s.votes,s.clickcount,s.homepage FROM stations_fts JOIN stations s ON s.rowid=stations_fts.rowid WHERE stations_fts MATCH ?1 AND (?2='' OR s.countrycode=?2) AND (?3='' OR (' '||lower(s.tags)||' ') LIKE (' %'||lower(?3)||'%')) ORDER BY {order} LIMIT ?4 OFFSET ?5")
    };
    let mut statement = connection.prepare(&sql)?;
    let rows = if options.query.trim().is_empty() {
        statement.query_map(params![country, tag, limit, offset], row_station)?
    } else {
        statement.query_map(
            params![expression, country, tag, limit, offset],
            row_station,
        )?
    };
    rows.collect()
}

pub fn search(options: &SearchOptions) -> Result<Vec<Station>, String> {
    crate::db::with(|connection| search_in(connection, options)).map_err(|error| error.to_string())
}

pub async fn refresh() -> Result<Vec<Station>, String> {
    download().await
}

/// Use bundled stations while the local index is empty, with live search for typed queries.
pub async fn search_with_fallback(options: SearchOptions) -> Result<SearchResult, String> {
    let count = crate::db::with(|connection| {
        connection.query_row("SELECT count(*) FROM stations", [], |row| {
            row.get::<_, i64>(0)
        })
    })
    .map_err(|error| error.to_string())?;
    if count > 0 {
        if options.country.is_some() {
            let mut local_options = options.clone();
            local_options.offset = 0;
            local_options.limit = 200;
            let local = search(&local_options)?;
            let end = options.offset.saturating_add(options.limit.clamp(1, 200));
            if local.len() < end {
                let mut live_options = options.clone();
                live_options.offset = 0;
                live_options.limit = end.saturating_add(1).min(200);
                let live = live_search(&live_options).await?;
                return Ok(country_page(local, live, options.offset, options.limit));
            }
            return Ok(country_page(
                local,
                Vec::new(),
                options.offset,
                options.limit,
            ));
        }
        let local = search(&options)?;
        if options.query.trim().is_empty() {
            return Ok(SearchResult {
                more: local.len() == options.limit.clamp(1, 200),
                stations: local,
            });
        }
        let live = live_search(&options).await?;
        return Ok(merge_search(local, live, options.limit));
    }
    if !options.query.trim().is_empty() {
        let live = live_search(&options).await?;
        let more = live.len() > options.limit.clamp(1, 200);
        return Ok(SearchResult {
            stations: live.into_iter().take(options.limit.clamp(1, 200)).collect(),
            more,
        });
    }
    let query = options.query.to_lowercase();
    let mut stations = crate::curated::stations()
        .into_iter()
        .filter(|station| {
            options
                .country
                .as_deref()
                .is_none_or(|country| station.countrycode.eq_ignore_ascii_case(country))
                && options
                    .tag
                    .as_deref()
                    .is_none_or(|tag| station.tags.to_lowercase().contains(&tag.to_lowercase()))
                && (station.name.to_lowercase().contains(&query)
                    || station.tags.to_lowercase().contains(&query))
        })
        .collect::<Vec<_>>();
    stations.sort_by(|left, right| left.name.to_lowercase().cmp(&right.name.to_lowercase()));
    let start = options.offset.min(stations.len());
    let end = (start + options.limit.clamp(1, 200)).min(stations.len());
    let more = end < stations.len();
    Ok(SearchResult {
        stations: stations[start..end].to_vec(),
        more,
    })
}

fn country_page(
    local: Vec<Station>,
    live: Vec<Station>,
    offset: usize,
    limit: usize,
) -> SearchResult {
    let page_size = limit.clamp(1, 200);
    let merged = merge_search(
        local,
        live,
        offset.saturating_add(page_size).saturating_add(1),
    );
    let end = offset.saturating_add(page_size).min(merged.stations.len());
    SearchResult {
        more: end < merged.stations.len() || merged.more,
        stations: merged
            .stations
            .into_iter()
            .skip(offset)
            .take(page_size)
            .collect(),
    }
}

fn merge_search(local: Vec<Station>, live: Vec<Station>, limit: usize) -> SearchResult {
    let page_size = limit.clamp(1, 200);
    let mut seen_ids = std::collections::HashSet::new();
    let mut seen_urls = std::collections::HashSet::new();
    let mut stations = Vec::new();
    for station in local {
        if seen_ids.insert(station.id.clone()) && seen_urls.insert(station.url.clone()) {
            stations.push(station);
        }
    }
    let mut live_added = 0;
    let mut more = false;
    for station in live {
        if !seen_ids.insert(station.id.clone()) || !seen_urls.insert(station.url.clone()) {
            continue;
        }
        live_added += 1;
        if live_added > page_size {
            more = true;
            break;
        }
        stations.push(station);
    }
    SearchResult { stations, more }
}

async fn live_search(options: &SearchOptions) -> Result<Vec<Station>, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .gzip(true)
        .build()
        .map_err(|error| error.to_string())?;
    let limit = options.limit.clamp(1, 200).saturating_add(1);
    let order = if options.sort.as_deref() == Some("name") {
        "name"
    } else {
        "votes"
    };
    let mut tasks = tokio::task::JoinSet::new();
    for mirror in MIRRORS {
        let client = client.clone();
        let query = options.query.clone();
        let country = options.country.clone();
        let tag = options.tag.clone();
        let offset = options.offset;
        tasks.spawn(async move {
            let mut url = reqwest::Url::parse(&format!("{mirror}/json/stations/search"))
                .map_err(|error| error.to_string())?;
            {
                let mut pairs = url.query_pairs_mut();
                pairs
                    .append_pair("hidebroken", "true")
                    .append_pair("order", order)
                    .append_pair("reverse", if order == "votes" { "true" } else { "false" })
                    .append_pair("limit", &limit.to_string())
                    .append_pair("offset", &offset.to_string())
                    .append_pair("name", &query)
                    .append_pair("codec", "MP3,AAC,AAC+,AACP")
                    .append_pair("hls", "false");
                if let Some(country) = country {
                    pairs.append_pair("countrycode", &country);
                }
                if let Some(tag) = tag {
                    pairs.append_pair("tagList", &tag);
                }
            }
            let response = client
                .get(url)
                .send()
                .await
                .map_err(|error| error.to_string())?
                .error_for_status()
                .map_err(|error| error.to_string())?;
            response
                .json::<Vec<Value>>()
                .await
                .map_err(|error| error.to_string())
        });
    }
    while let Some(result) = tasks.join_next().await {
        if let Ok(Ok(records)) = result {
            tasks.abort_all();
            let mut seen = std::collections::HashSet::new();
            return Ok(records
                .iter()
                .filter_map(map_station)
                .filter(|station| seen.insert(station.url.clone()))
                .collect());
        }
    }
    Err("Radio-browser mirrors zijn onbereikbaar".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codec_health_and_hls_filters() {
        assert!(acceptable("mp3", false, true));
        assert!(acceptable("AAC+", false, true));
        assert!(!acceptable("OGG", false, true));
        assert!(!acceptable("MP3", true, true));
        assert!(!acceptable("MP3", false, false));
    }

    #[test]
    fn merged_search_keeps_local_first_and_deduplicates_by_id_and_url() {
        let station = |id: &str, url: &str| Station {
            id: id.into(),
            url: url.into(),
            ..Default::default()
        };
        let result = merge_search(
            vec![station("local", "https://radio.test/local")],
            vec![
                station("local", "https://radio.test/local"),
                station("duplicate-url", "https://radio.test/local"),
                station("live", "https://radio.test/live"),
            ],
            2,
        );
        assert_eq!(
            result
                .stations
                .iter()
                .map(|item| item.id.as_str())
                .collect::<Vec<_>>(),
            vec!["local", "live"]
        );
        assert!(!result.more);
    }

    #[test]
    fn country_pages_fill_short_local_results_with_deduplicated_live_results() {
        let station = |id: &str, url: &str| Station {
            id: id.into(),
            url: url.into(),
            ..Default::default()
        };
        let page = country_page(
            vec![station("local", "local-url")],
            vec![
                station("local", "local-url"),
                station("live-1", "live-url-1"),
                station("live-2", "live-url-2"),
            ],
            1,
            1,
        );
        assert_eq!(
            page.stations
                .iter()
                .map(|item| item.id.as_str())
                .collect::<Vec<_>>(),
            ["live-1"]
        );
        assert!(page.more);
    }

    #[test]
    fn fts_prefix_filters_and_popularity_sorting_work() {
        let connection = Connection::open_in_memory().unwrap();
        crate::db::migrate(&connection).unwrap();
        let stations = (0..20)
            .map(|index| Station {
                id: format!("{index}"),
                name: format!("Jazz Radio {index}"),
                url: format!("https://example.test/{index}"),
                country: "Netherlands".into(),
                countrycode: if index % 2 == 0 { "NL" } else { "BE" }.into(),
                tags: "jazz news".into(),
                clickcount: Some(index),
                ..Default::default()
            })
            .collect::<Vec<_>>();
        replace(&connection, &stations, 100).unwrap();
        let result = search_in(
            &connection,
            &SearchOptions {
                query: "jaz rad".into(),
                country: Some("NL".into()),
                tag: Some("jazz".into()),
                sort: Some("popular".into()),
                limit: 20,
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(result.len(), 10);
        assert_eq!(result[0].id, "18");
        let alphabetical = search_in(
            &connection,
            &SearchOptions {
                query: "jazz".into(),
                sort: Some("name".into()),
                limit: 20,
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(alphabetical.len(), 20);
    }
}
