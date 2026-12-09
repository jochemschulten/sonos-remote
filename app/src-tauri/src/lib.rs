use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{Emitter, Manager};

pub mod catalog;
pub mod curated;
pub mod db;
pub mod library;
pub mod logo;
pub mod schedule;
pub mod sonos;
pub mod streamcheck;

#[derive(Clone, Serialize, Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Speaker {
    pub ip: String,
    pub name: String,
    pub room: String,
    pub model_name: String,
    pub uuid: Option<String>,
}

#[derive(Default)]
pub struct State {
    pub speakers: Mutex<Vec<Speaker>>,
}

fn save_speakers(app: &tauri::AppHandle, speakers: &[Speaker]) -> Result<(), String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let path = directory.join("speakers.json");
    let contents = serde_json::to_vec_pretty(speakers).map_err(|error| error.to_string())?;
    std::fs::write(path, contents).map_err(|error| error.to_string())
}

fn load_speakers(app: &tauri::AppHandle) -> Vec<Speaker> {
    let Ok(directory) = app.path().app_data_dir() else {
        return Vec::new();
    };
    let Ok(contents) = std::fs::read(directory.join("speakers.json")) else {
        return Vec::new();
    };
    serde_json::from_slice(&contents).unwrap_or_default()
}

#[tauri::command]
fn speakers(state: tauri::State<State>) -> Vec<Speaker> {
    state
        .speakers
        .lock()
        .map(|speakers| speakers.clone())
        .unwrap_or_default()
}

#[tauri::command]
async fn discover(
    app: tauri::AppHandle,
    state: tauri::State<'_, State>,
) -> Result<Vec<Speaker>, String> {
    let cached = load_speakers(&app);
    let state_handle = app.clone();
    let result = sonos::discovery::discover(cached, move |speakers| {
        let snapshot = speakers.to_vec();
        let _ = state_handle.emit("speakers-updated", &snapshot);
    })
    .await?;
    *state.speakers.lock().map_err(|error| error.to_string())? = result.clone();
    save_speakers(&app, &result)?;
    Ok(result)
}

#[tauri::command]
fn catalog_status() -> Result<serde_json::Value, String> {
    db::with(|connection| {
        let count: i64 =
            connection.query_row("SELECT count(*) FROM stations", [], |row| row.get(0))?;
        let updated: Option<String> = connection
            .query_row(
                "SELECT value FROM kv WHERE key='catalog_updated'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(serde_json::json!({"ready":count>0,"count":count,"updatedAt":updated}))
    })
    .map_err(|error| error.to_string())
}
#[tauri::command]
async fn catalog_refresh(app: tauri::AppHandle) -> Result<(), String> {
    app.emit(
        "catalog-updated",
        serde_json::json!({"phase":"downloading"}),
    )
    .map_err(|error| error.to_string())?;
    let stations = catalog::download().await?;
    let countries = catalog::download_countries().await?;
    app.emit(
        "catalog-updated",
        serde_json::json!({"phase":"saving","count":stations.len()}),
    )
    .map_err(|error| error.to_string())?;
    let count = stations.len();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    db::with(|connection| {
        catalog::replace(connection, &stations, now)?;
        connection.execute(
            "INSERT INTO kv(key,value) VALUES('catalog_countries',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            [serde_json::to_string(&countries).map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))?],
        )?;
        Ok(())
    })
        .map_err(|error| error.to_string())?;
    app.emit(
        "catalog-updated",
        serde_json::json!({"phase":"complete","count":count}),
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}
#[tauri::command]
async fn search(
    query: String,
    country: Option<String>,
    tag: Option<String>,
    sort: Option<String>,
    offset: Option<usize>,
    limit: Option<usize>,
) -> Result<catalog::SearchResult, String> {
    catalog::search_with_fallback(catalog::SearchOptions {
        query,
        country,
        tag,
        sort,
        offset: offset.unwrap_or(0),
        limit: limit.unwrap_or(60),
    })
    .await
}
#[tauri::command]
fn countries() -> Result<Vec<serde_json::Value>, String> {
    db::with(|connection| {
        let cached: Option<String> = connection.query_row("SELECT value FROM kv WHERE key='catalog_countries'", [], |row| row.get(0)).optional()?;
        if let Some(cached) = cached {
            let countries: Vec<serde_json::Value> = serde_json::from_str(&cached).map_err(|error| rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error)))?;
            return Ok(countries);
        }
        let mut statement = connection.prepare("SELECT countrycode,country,count(*) FROM stations WHERE countrycode<>'' GROUP BY countrycode,country ORDER BY count(*) DESC,country")?;
        let rows = statement.query_map([], |row| Ok(serde_json::json!({"code":row.get::<_,String>(0)?.to_uppercase(),"name":row.get::<_,String>(1)?,"stationCount":row.get::<_,i64>(2)?})))?;
        rows.collect()
    }).map_err(|error| error.to_string())
}
#[tauri::command]
fn tags() -> Result<Vec<serde_json::Value>, String> {
    db::with(|connection| {
        let mut statement = connection.prepare("WITH RECURSIVE split(station_id,tag,remaining) AS (SELECT id,'',tags||',' FROM stations UNION ALL SELECT station_id,substr(remaining,1,instr(remaining,',')-1),substr(remaining,instr(remaining,',')+1) FROM split WHERE remaining<>'' ) SELECT lower(trim(tag)),count(DISTINCT station_id) FROM split WHERE trim(tag)<>'' GROUP BY lower(trim(tag)) ORDER BY count(DISTINCT station_id) DESC,lower(trim(tag)) LIMIT 200")?;
        let rows = statement.query_map([], |row| Ok(serde_json::json!({"name":row.get::<_,String>(0)?,"stationCount":row.get::<_,i64>(1)?})))?;
        rows.collect()
    }).map_err(|error| error.to_string())
}
#[tauri::command]
async fn play_station(
    ip: String,
    url: String,
    title: String,
    station_id: Option<String>,
) -> Result<(), String> {
    if let Some(id) = station_id {
        library::push_recent(&id)?;
    }
    sonos::soap::play_radio(&ip, &url, &title).await
}
#[tauri::command]
async fn stop(ip: String) -> Result<(), String> {
    sonos::soap::stop(&ip).await
}
#[tauri::command]
async fn pause(ip: String) -> Result<(), String> {
    sonos::soap::pause(&ip).await
}
#[tauri::command]
async fn now_playing(ip: String) -> Result<sonos::soap::NowPlaying, String> {
    sonos::soap::now_playing(&ip).await
}
#[tauri::command]
async fn get_transport_state(ip: String) -> Result<String, String> {
    sonos::soap::get_transport_state(&ip).await
}
#[tauri::command]
async fn get_volume(ip: String) -> Result<u8, String> {
    sonos::soap::get_volume(&ip).await
}
#[tauri::command]
async fn set_volume(ip: String, volume: u8) -> Result<(), String> {
    sonos::soap::set_volume(&ip, volume).await
}
#[tauri::command]
async fn get_group_volume(ip: String) -> Result<u8, String> {
    sonos::soap::get_group_volume(&ip).await
}
#[tauri::command]
async fn set_group_volume(ip: String, volume: u8) -> Result<(), String> {
    sonos::soap::set_group_volume(&ip, volume).await
}
#[tauri::command]
async fn groups(ip: String) -> Result<Vec<sonos::topology::ZoneGroup>, String> {
    sonos::topology::get_zone_group_state(&ip).await
}
#[tauri::command]
async fn join(ip: String, coordinator_uuid: String) -> Result<(), String> {
    sonos::topology::join_group(&ip, &coordinator_uuid).await
}
#[tauri::command]
async fn leave(ip: String) -> Result<(), String> {
    sonos::topology::leave_group(&ip).await
}
#[tauri::command]
async fn list_alarms(ip: String) -> Result<Vec<sonos::alarms::Alarm>, String> {
    sonos::alarms::list_alarms(&ip).await
}
#[tauri::command]
async fn create_alarm(
    ip: String,
    input: sonos::alarms::CreateAlarmInput,
) -> Result<String, String> {
    sonos::alarms::create_alarm(&ip, &input).await
}
#[tauri::command]
async fn update_alarm(
    ip: String,
    id: String,
    input: sonos::alarms::CreateAlarmInput,
) -> Result<(), String> {
    sonos::alarms::update_alarm(&ip, &id, &input).await
}
#[tauri::command]
async fn delete_alarm(ip: String, id: String) -> Result<(), String> {
    sonos::alarms::delete_alarm(&ip, &id).await
}
#[tauri::command]
async fn set_alarm_enabled(
    ip: String,
    alarm: sonos::alarms::Alarm,
    enabled: bool,
) -> Result<(), String> {
    sonos::alarms::set_alarm_enabled(&ip, &alarm, enabled).await
}
#[tauri::command]
fn check_stream(url: String) -> Result<streamcheck::StreamInfo, String> {
    tauri::async_runtime::block_on(streamcheck::check(&url))
}
#[tauri::command]
fn my_stations() -> Result<Vec<catalog::Station>, String> {
    library::seed_if_needed()?;
    library::my_stations()
}
#[tauri::command]
fn recent() -> Result<Vec<catalog::Station>, String> {
    library::recent()
}
#[tauri::command]
fn add_favorite(station: catalog::Station) -> Result<(), String> {
    library::add(station, false)
}
#[tauri::command]
fn remove_favorite(id: String) -> Result<(), String> {
    library::remove(&id)
}
#[tauri::command]
fn reorder_my_stations(ids: Vec<String>) -> Result<(), String> {
    library::reorder(&ids)
}
#[tauri::command]
fn add_own_stream(station: catalog::Station) -> Result<(), String> {
    library::add(station, true)
}
#[tauri::command]
fn update_own_stream(station: catalog::Station) -> Result<(), String> {
    library::add(station, true)
}
#[tauri::command]
async fn get_schedule(room_uuid: String, ip: String) -> Result<serde_json::Value, String> {
    let stored: Option<String> = db::with(|connection| {
        connection
            .query_row(
                "SELECT json FROM schedules WHERE room_uuid=?1",
                [&room_uuid],
                |row| row.get(0),
            )
            .optional()
    })
    .map_err(|error| error.to_string())?;
    if let Some(json) = stored {
        let value: serde_json::Value =
            serde_json::from_str(&json).map_err(|error| error.to_string())?;
        return Ok(value);
    }
    let alarms = sonos::alarms::list_alarms(&ip).await?;
    let (schedule, links) = schedule::schedule_from_alarms(&alarms);
    Ok(serde_json::json!({"enabled":schedule.enabled,"blocks":schedule.blocks,"links":links}))
}
#[tauri::command]
async fn save_schedule(
    room_uuid: String,
    ip: String,
    schedule: schedule::Schedule,
) -> Result<(), String> {
    let (compiled, errors) = schedule::compile_schedule(&schedule.blocks);
    if !errors.is_empty() {
        return Err(errors.join(" "));
    }
    let stored: Option<String> = db::with(|connection| {
        connection
            .query_row(
                "SELECT json FROM schedules WHERE room_uuid=?1",
                [&room_uuid],
                |row| row.get(0),
            )
            .optional()
    })
    .map_err(|error| error.to_string())?;
    let previous: serde_json::Value = stored
        .as_deref()
        .map(serde_json::from_str)
        .transpose()
        .map_err(|error| error.to_string())?
        .unwrap_or_default();
    let links: schedule::AlarmLinks =
        serde_json::from_value(previous.get("links").cloned().unwrap_or_default())
            .map_err(|error| error.to_string())?;
    let mut api = schedule::SonosAlarmApi::new(ip);
    let next_links = if schedule.enabled {
        schedule::apply_plan(&mut api, &compiled, &links, &room_uuid).await?
    } else {
        schedule::disable_schedule(&mut api, &links).await?;
        links
    };
    let json =
        serde_json::json!({"enabled":schedule.enabled,"blocks":schedule.blocks,"links":next_links})
            .to_string();
    db::with(|connection| connection.execute("INSERT INTO schedules(room_uuid,json) VALUES(?1,?2) ON CONFLICT(room_uuid) DO UPDATE SET json=excluded.json", rusqlite::params![room_uuid,json]).map(|_| ())).map_err(|error| error.to_string())
}
#[tauri::command]
async fn cleanup_schedule(ip: String, room_uuid: String) -> Result<(), String> {
    let stored: Option<String> = db::with(|connection| {
        connection
            .query_row(
                "SELECT json FROM schedules WHERE room_uuid=?1",
                [&room_uuid],
                |row| row.get(0),
            )
            .optional()
    })
    .map_err(|error| error.to_string())?;
    if let Some(json) = stored {
        let value: serde_json::Value =
            serde_json::from_str(&json).map_err(|error| error.to_string())?;
        let links: schedule::AlarmLinks =
            serde_json::from_value(value.get("links").cloned().unwrap_or_default())
                .map_err(|error| error.to_string())?;
        let mut api = schedule::SonosAlarmApi::new(ip);
        schedule::remove_schedule(&mut api, &links).await?;
    }
    db::with(|connection| {
        connection
            .execute("DELETE FROM schedules WHERE room_uuid=?1", [&room_uuid])
            .map(|_| ())
    })
    .map_err(|error| error.to_string())
}
#[tauri::command]
async fn logo(app: tauri::AppHandle, url: String) -> Option<logo::Logo> {
    let directory = app.path().app_cache_dir().ok()?;
    let cache_key = format!("logo:{url}");
    if let Ok(Some(cached)) = db::with(|connection| {
        connection
            .query_row("SELECT value FROM kv WHERE key=?1", [&cache_key], |row| {
                row.get::<_, String>(0)
            })
            .optional()
    }) {
        if let Ok(result) = serde_json::from_str::<logo::Logo>(&cached) {
            if std::path::Path::new(&result.path).is_file() {
                return Some(result);
            }
        }
    }
    let result = logo::fetch(&url, &directory).await?;
    let serialized = serde_json::to_string(&result).ok()?;
    let _ = db::with(|connection| {
        connection.execute("INSERT INTO kv(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", rusqlite::params![cache_key, serialized])
    });
    Some(result)
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(State::default())
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            db::initialize(&directory.join("sonoradio.sqlite3"))?;
            let cached = load_speakers(app.handle());
            if let Some(state) = Some(app.state::<State>()) {
                if let Ok(mut speakers) = state.speakers.lock() {
                    *speakers = cached;
                }
            }
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let stale = db::with(|connection| {
                    let count: i64 =
                        connection
                            .query_row("SELECT count(*) FROM stations", [], |row| row.get(0))?;
                    let updated: Option<String> = connection
                        .query_row(
                            "SELECT value FROM kv WHERE key='catalog_updated'",
                            [],
                            |row| row.get(0),
                        )
                        .optional()?;
                    let timestamp = updated
                        .and_then(|value| value.parse::<i64>().ok())
                        .unwrap_or(0);
                    let now = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_secs() as i64;
                    Ok(count == 0 || timestamp < now - 7 * 24 * 60 * 60)
                })
                .unwrap_or(true);
                if stale {
                    let _ = handle.emit(
                        "catalog-updated",
                        serde_json::json!({"phase":"downloading"}),
                    );
                    if let Ok(stations) = catalog::download().await {
                        let count = stations.len();
                        let now = std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .unwrap_or_default()
                            .as_secs() as i64;
                        let _ = db::with(|connection| catalog::replace(connection, &stations, now));
                        let _ = handle.emit(
                            "catalog-updated",
                            serde_json::json!({"phase":"complete","count":count}),
                        );
                    }
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            discover,
            speakers,
            groups,
            play_station,
            stop,
            pause,
            now_playing,
            get_transport_state,
            get_volume,
            set_volume,
            get_group_volume,
            set_group_volume,
            join,
            leave,
            catalog_status,
            catalog_refresh,
            search,
            countries,
            tags,
            my_stations,
            add_favorite,
            remove_favorite,
            reorder_my_stations,
            add_own_stream,
            update_own_stream,
            recent,
            check_stream,
            list_alarms,
            create_alarm,
            update_alarm,
            delete_alarm,
            set_alarm_enabled,
            get_schedule,
            save_schedule,
            cleanup_schedule,
            logo
        ])
        .run(tauri::generate_context!())
        .expect("tauri runtime error");
}
