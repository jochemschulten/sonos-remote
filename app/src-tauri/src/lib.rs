use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{Emitter, Manager};

pub mod catalog;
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
    pub db: Mutex<Option<rusqlite::Connection>>,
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
fn catalog_status() -> serde_json::Value {
    serde_json::json!({"ready":false,"count":0})
}
#[tauri::command]
fn catalog_refresh() -> Result<(), String> {
    Ok(())
}
#[tauri::command]
fn search(
    query: String,
    country: Option<String>,
    tag: Option<String>,
    sort: Option<String>,
) -> Vec<catalog::Station> {
    let _ = (country, tag, sort);
    catalog::search(&query)
}
#[tauri::command]
fn countries() -> Vec<String> {
    vec![]
}
#[tauri::command]
fn tags() -> Vec<String> {
    vec![]
}
#[tauri::command]
async fn play_station(ip: String, url: String, title: String) -> Result<(), String> {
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
fn my_stations() -> Vec<catalog::Station> {
    library::my_stations()
}
#[tauri::command]
fn recent() -> Vec<catalog::Station> {
    library::recent()
}
#[tauri::command]
fn add_favorite(station: catalog::Station) -> Result<(), String> {
    library::add(station)
}
#[tauri::command]
fn remove_favorite(id: String) -> Result<(), String> {
    library::remove(&id)
}
#[tauri::command]
fn reorder_my_stations(ids: Vec<String>) -> Result<(), String> {
    library::reorder(ids)
}
#[tauri::command]
fn add_own_stream(station: catalog::Station) -> Result<(), String> {
    library::add(station)
}
#[tauri::command]
fn update_own_stream(station: catalog::Station) -> Result<(), String> {
    library::add(station)
}
#[tauri::command]
fn get_schedule(_uuid: String) -> schedule::Schedule {
    schedule::Schedule::default()
}
#[tauri::command]
fn save_schedule(_uuid: String, _schedule: schedule::Schedule) -> Result<(), String> {
    Ok(())
}
#[tauri::command]
fn cleanup_schedule(ip: String, uuid: String) -> Result<(), String> {
    let _ = (ip, uuid);
    Ok(())
}
#[tauri::command]
fn logo(url: String) -> Result<logo::Logo, String> {
    tauri::async_runtime::block_on(logo::fetch(&url))
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(State::default())
        .setup(|app| {
            let cached = load_speakers(app.handle());
            if let Some(state) = Some(app.state::<State>()) {
                if let Ok(mut speakers) = state.speakers.lock() {
                    *speakers = cached;
                }
            }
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
