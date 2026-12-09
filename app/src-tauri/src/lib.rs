use serde::{Deserialize,Serialize};
use tauri::Emitter;
use std::sync::Mutex;
pub mod db; pub mod schedule; pub mod streamcheck; pub mod catalog; pub mod library; pub mod logo; pub mod sonos;
#[derive(Clone,Serialize,Deserialize,Debug,Default)] #[serde(rename_all="camelCase")] pub struct Speaker{pub ip:String,pub name:String,pub room:String,pub model_name:String,pub uuid:Option<String>}
#[derive(Default)] pub struct State{pub speakers:Mutex<Vec<Speaker>>,pub db:Mutex<Option<rusqlite::Connection>>}
#[tauri::command] fn speakers(s:tauri::State<State>)->Vec<Speaker>{s.speakers.lock().unwrap().clone()}
#[tauri::command] async fn discover(app:tauri::AppHandle,s:tauri::State<'_,State>)->Result<Vec<Speaker>,String>{let found=sonos::discovery::discover().await?;*s.speakers.lock().unwrap()=found.clone();let _=app.emit("speakers-updated",&found);Ok(found)}
#[tauri::command] fn catalog_status()->serde_json::Value{serde_json::json!({"ready":false,"count":0})}
#[tauri::command] fn catalog_refresh()->Result<(),String>{Ok(())}
#[tauri::command] fn search(query:String,country:Option<String>,tag:Option<String>,sort:Option<String>)->Vec<catalog::Station>{let _=(country,tag,sort);catalog::search(&query)}
#[tauri::command] fn countries()->Vec<String>{vec![]} #[tauri::command] fn tags()->Vec<String>{vec![]}
#[tauri::command] fn play_station(ip:String,url:String,title:String)->Result<(),String>{tauri::async_runtime::block_on(sonos::soap::play_radio(&ip,&url,&title))}
#[tauri::command] fn stop(ip:String)->Result<(),String>{tauri::async_runtime::block_on(sonos::soap::stop(&ip))}
#[tauri::command] fn now_playing(ip:String)->Result<sonos::soap::NowPlaying,String>{tauri::async_runtime::block_on(sonos::soap::now_playing(&ip))}
#[tauri::command] fn get_volume(ip:String)->Result<u8,String>{tauri::async_runtime::block_on(sonos::soap::get_volume(&ip))} #[tauri::command] fn set_volume(ip:String,volume:u8)->Result<(),String>{tauri::async_runtime::block_on(sonos::soap::set_volume(&ip,volume))}
#[tauri::command] fn get_group_volume(ip:String)->Result<u8,String>{tauri::async_runtime::block_on(sonos::soap::get_group_volume(&ip))} #[tauri::command] fn set_group_volume(ip:String,volume:u8)->Result<(),String>{tauri::async_runtime::block_on(sonos::soap::set_group_volume(&ip,volume))}
#[tauri::command] fn groups(ip:String)->Result<Vec<sonos::topology::ZoneGroup>,String>{tauri::async_runtime::block_on(sonos::topology::groups(&ip))} #[tauri::command] fn join(ip:String,coordinator_uuid:String)->Result<(),String>{tauri::async_runtime::block_on(sonos::topology::join(&ip,&coordinator_uuid))} #[tauri::command] fn leave(ip:String)->Result<(),String>{tauri::async_runtime::block_on(sonos::topology::leave(&ip))}
#[tauri::command] fn list_alarms(ip:String)->Result<Vec<sonos::alarms::Alarm>,String>{tauri::async_runtime::block_on(sonos::alarms::list(&ip))}
#[tauri::command] fn check_stream(url:String)->Result<streamcheck::StreamInfo,String>{tauri::async_runtime::block_on(streamcheck::check(&url))}
#[tauri::command] fn my_stations()->Vec<catalog::Station>{library::my_stations()} #[tauri::command] fn recent()->Vec<catalog::Station>{library::recent()}
#[tauri::command] fn add_favorite(station:catalog::Station)->Result<(),String>{library::add(station)} #[tauri::command] fn remove_favorite(id:String)->Result<(),String>{library::remove(&id)} #[tauri::command] fn reorder_my_stations(ids:Vec<String>)->Result<(),String>{library::reorder(ids)}
#[tauri::command] fn add_own_stream(station:catalog::Station)->Result<(),String>{library::add(station)} #[tauri::command] fn update_own_stream(station:catalog::Station)->Result<(),String>{library::add(station)}
#[tauri::command] fn create_alarm(ip:String,input:sonos::alarms::AlarmInput)->Result<String,String>{tauri::async_runtime::block_on(sonos::alarms::create(&ip,input))} #[tauri::command] fn update_alarm(ip:String,id:String,input:sonos::alarms::AlarmInput)->Result<(),String>{tauri::async_runtime::block_on(sonos::alarms::update(&ip,&id,input))} #[tauri::command] fn delete_alarm(ip:String,id:String)->Result<(),String>{tauri::async_runtime::block_on(sonos::alarms::delete(&ip,&id))}
#[tauri::command] fn get_schedule(_uuid:String)->schedule::Schedule{schedule::Schedule::default()} #[tauri::command] fn save_schedule(_uuid:String,_schedule:schedule::Schedule)->Result<(),String>{Ok(())} #[tauri::command] fn cleanup_schedule(ip:String,uuid:String)->Result<(),String>{let _=(ip,uuid);Ok(())}
#[tauri::command] fn logo(url:String)->Result<logo::Logo,String>{tauri::async_runtime::block_on(logo::fetch(&url))}
#[cfg_attr(mobile,tauri::mobile_entry_point)] pub fn run(){tauri::Builder::default().manage(State::default()).invoke_handler(tauri::generate_handler![discover,speakers,groups,play_station,stop,now_playing,get_volume,set_volume,get_group_volume,set_group_volume,join,leave,catalog_status,catalog_refresh,search,countries,tags,my_stations,add_favorite,remove_favorite,reorder_my_stations,add_own_stream,update_own_stream,recent,check_stream,list_alarms,create_alarm,update_alarm,delete_alarm,get_schedule,save_schedule,cleanup_schedule,logo]).run(tauri::generate_context!()).expect("tauri runtime error");}
