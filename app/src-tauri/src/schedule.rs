//! Dagschema-compilatie en synchronisatie met de wekkerlijst van Sonos.

use crate::sonos::{alarms, soap};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

const DAY_MINUTES: i32 = 24 * 60;
const TITLE_PREFIX: &str = "Schema · ";

#[derive(Clone, Serialize, Deserialize, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleBlock {
    pub id: String,
    pub start: String,
    pub station_url: Option<String>,
    pub station_name: String,
    pub volume: u8,
}

#[derive(Clone, Serialize, Deserialize, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub enabled: bool,
    pub blocks: Vec<ScheduleBlock>,
}

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CompiledAlarm {
    pub block_id: String,
    pub start: String,
    pub duration: String,
    pub station_url: String,
    pub station_name: String,
    pub volume: u8,
}

pub type AlarmLinks = HashMap<String, String>;

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct SyncPlan {
    pub create: Vec<CompiledAlarm>,
    pub update: Vec<(String, CompiledAlarm)>,
    pub remove: Vec<String>,
}

fn to_minutes(value: &str) -> i32 {
    let mut fields = value.split(':');
    let hours = fields
        .next()
        .and_then(|part| part.parse().ok())
        .unwrap_or(0);
    let minutes = fields
        .next()
        .and_then(|part| part.parse().ok())
        .unwrap_or(0);
    hours * 60 + minutes
}

fn duration(minutes: i32) -> String {
    format!("{:02}:{:02}:00", minutes / 60, minutes % 60)
}

/// Sorteert blokken chronologisch, zonder de invoervector te wijzigen.
pub fn sort_blocks(blocks: &[ScheduleBlock]) -> Vec<ScheduleBlock> {
    let mut sorted = blocks.to_vec();
    sorted.sort_by_key(|block| to_minutes(&block.start));
    sorted
}

/// Compileert alle niet-stille blokken naar wekkerinputs en behoudt validatiefouten.
pub fn compile_schedule(blocks: &[ScheduleBlock]) -> (Vec<CompiledAlarm>, Vec<String>) {
    if blocks.is_empty() {
        return (Vec::new(), vec!["Het schema is leeg.".into()]);
    }

    let sorted = sort_blocks(blocks);
    let mut errors = Vec::new();
    for pair in sorted.windows(2) {
        if pair[0].start == pair[1].start {
            errors.push(format!("Twee blokken beginnen om {}.", pair[1].start));
        }
    }
    if sorted.iter().all(|block| block.station_url.is_none()) {
        errors.push("Er staat geen zender in het schema.".into());
        return (Vec::new(), errors);
    }

    let mut compiled = Vec::new();
    for (index, block) in sorted.iter().enumerate() {
        let Some(url) = &block.station_url else {
            continue;
        };
        let next = &sorted[(index + 1) % sorted.len()];
        let mut minutes = to_minutes(&next.start) - to_minutes(&block.start);
        if minutes <= 0 {
            minutes += DAY_MINUTES;
        }
        if minutes >= DAY_MINUTES {
            minutes = DAY_MINUTES - 1;
        }
        compiled.push(CompiledAlarm {
            block_id: block.id.clone(),
            start: format!("{}:00", block.start),
            duration: duration(minutes),
            station_url: url.clone(),
            station_name: block.station_name.clone(),
            volume: block.volume,
        });
    }
    (compiled, errors)
}

/// Geeft het actieve tijdblok terug; vóór het eerste blok geldt het laatste blok.
pub fn current_block(blocks: &[ScheduleBlock], now: &str) -> Option<ScheduleBlock> {
    let sorted = sort_blocks(blocks);
    let minute = to_minutes(now);
    sorted
        .iter()
        .rev()
        .find(|block| to_minutes(&block.start) <= minute)
        .or_else(|| sorted.last())
        .cloned()
}

/// Zet een `HH:MM:SS`-duur om in korte Nederlandse tekst.
pub fn human_duration(value: &str) -> String {
    let mut fields = value.split(':');
    let hours: u32 = fields
        .next()
        .and_then(|part| part.parse().ok())
        .unwrap_or(0);
    let minutes: u32 = fields
        .next()
        .and_then(|part| part.parse().ok())
        .unwrap_or(0);
    match (hours, minutes) {
        (0, minutes) => format!("{minutes} min"),
        (hours, 0) => format!("{hours} uur"),
        (hours, minutes) => format!("{hours} uur {minutes} min"),
    }
}

/// Bepaalt aanmaak, update en verwijdering op basis van bekende alarmkoppelingen.
pub fn plan_sync(compiled: &[CompiledAlarm], links: &AlarmLinks, live_ids: &[String]) -> SyncPlan {
    let live: HashSet<&str> = live_ids.iter().map(String::as_str).collect();
    let mut plan = SyncPlan::default();
    for alarm in compiled {
        match links
            .get(&alarm.block_id)
            .filter(|id| live.contains(id.as_str()))
        {
            Some(id) => plan.update.push((id.clone(), alarm.clone())),
            None => plan.create.push(alarm.clone()),
        }
    }
    let wanted: HashSet<&str> = compiled
        .iter()
        .map(|alarm| alarm.block_id.as_str())
        .collect();
    for (block_id, alarm_id) in links {
        if !wanted.contains(block_id.as_str()) && live.contains(alarm_id.as_str()) {
            plan.remove.push(alarm_id.clone());
        }
    }
    plan
}

pub fn schedule_title(name: &str) -> String {
    format!("{TITLE_PREFIX}{name}")
}

pub fn is_schedule_title(title: &str) -> bool {
    title.starts_with(TITLE_PREFIX)
}

pub fn strip_schedule_title(title: &str) -> &str {
    title.strip_prefix(TITLE_PREFIX).unwrap_or(title)
}

/// Normaliseert de protocolprefixen die Sonos soms aan radio-URL's toevoegt.
pub fn stream_key(url: &str) -> String {
    let without_radio = url.strip_prefix("x-rincon-mp3radio://").unwrap_or(url);
    without_radio
        .strip_prefix("http://")
        .or_else(|| without_radio.strip_prefix("https://"))
        .unwrap_or(without_radio)
        .to_string()
}

/// Sonos-wekerbewerkingen achter een testbare interface.
#[allow(async_fn_in_trait)]
pub trait AlarmApi {
    async fn list(&mut self) -> Result<Vec<alarms::Alarm>, String>;
    async fn create(&mut self, alarm: &CompiledAlarm, room_uuid: &str) -> Result<String, String>;
    async fn update(
        &mut self,
        id: &str,
        alarm: &CompiledAlarm,
        room_uuid: &str,
    ) -> Result<(), String>;
    async fn remove(&mut self, id: &str) -> Result<(), String>;
    async fn set_enabled(&mut self, id: &str, enabled: bool) -> Result<(), String>;
}

/// Netwerkadapter voor de Sonos AlarmClock-service.
pub struct SonosAlarmApi {
    ip: String,
    cache: Vec<alarms::Alarm>,
}

impl SonosAlarmApi {
    pub fn new(ip: impl Into<String>) -> Self {
        Self {
            ip: ip.into(),
            cache: Vec::new(),
        }
    }
}

pub fn alarm_input(
    alarm: &CompiledAlarm,
    room_uuid: &str,
    enabled: bool,
) -> alarms::CreateAlarmInput {
    alarms::CreateAlarmInput {
        start_time: alarm.start.clone(),
        duration: alarm.duration.clone(),
        recurrence: "DAILY".into(),
        enabled,
        room_uuid: room_uuid.into(),
        stream_url: alarm.station_url.clone(),
        station_name: schedule_title(&alarm.station_name),
        volume: alarm.volume,
        include_linked_zones: false,
    }
}

impl AlarmApi for SonosAlarmApi {
    async fn list(&mut self) -> Result<Vec<alarms::Alarm>, String> {
        self.cache = alarms::list_alarms(&self.ip).await?;
        Ok(self.cache.clone())
    }

    async fn create(&mut self, alarm: &CompiledAlarm, room_uuid: &str) -> Result<String, String> {
        alarms::create_alarm(&self.ip, &alarm_input(alarm, room_uuid, true)).await
    }

    async fn update(
        &mut self,
        id: &str,
        alarm: &CompiledAlarm,
        room_uuid: &str,
    ) -> Result<(), String> {
        alarms::update_alarm(&self.ip, id, &alarm_input(alarm, room_uuid, true)).await
    }

    async fn remove(&mut self, id: &str) -> Result<(), String> {
        alarms::delete_alarm(&self.ip, id).await
    }

    async fn set_enabled(&mut self, id: &str, enabled: bool) -> Result<(), String> {
        if let Some(alarm) = self.cache.iter().find(|alarm| alarm.id == id) {
            alarms::set_alarm_enabled(&self.ip, alarm, enabled).await?;
        }
        Ok(())
    }
}

/// Voert het synchronisatieplan uit en retourneert alleen actuele koppelingen.
pub async fn apply_plan<A: AlarmApi>(
    api: &mut A,
    compiled: &[CompiledAlarm],
    links: &AlarmLinks,
    room_uuid: &str,
) -> Result<AlarmLinks, String> {
    let live = api.list().await?;
    let live_ids: Vec<String> = live.iter().map(|alarm| alarm.id.clone()).collect();
    let plan = plan_sync(compiled, links, &live_ids);
    let mut next = AlarmLinks::new();
    for (id, alarm) in &plan.update {
        api.update(id, alarm, room_uuid).await?;
        next.insert(alarm.block_id.clone(), id.clone());
    }
    for alarm in &plan.create {
        let id = api.create(alarm, room_uuid).await?;
        next.insert(alarm.block_id.clone(), id);
    }
    for id in &plan.remove {
        api.remove(id).await?;
    }
    Ok(next)
}

/// Schakelt bekende schemawekkers uit; onbekende speakerwekkers blijven onaangeroerd.
pub async fn disable_schedule<A: AlarmApi>(api: &mut A, links: &AlarmLinks) -> Result<(), String> {
    let live = api.list().await?;
    let ids: HashSet<&str> = live.iter().map(|alarm| alarm.id.as_str()).collect();
    for id in links.values().filter(|id| ids.contains(id.as_str())) {
        api.set_enabled(id, false).await?;
    }
    Ok(())
}

/// Verwijdert bekende schemawekkers die nog op de speaker bestaan.
pub async fn remove_schedule<A: AlarmApi>(api: &mut A, links: &AlarmLinks) -> Result<(), String> {
    let live = api.list().await?;
    let ids: HashSet<&str> = live.iter().map(|alarm| alarm.id.as_str()).collect();
    for id in links.values().filter(|id| ids.contains(id.as_str())) {
        api.remove(id).await?;
    }
    Ok(())
}

/// Reconstructie van lokaal schema en links uit de speakerwekkerlijst.
pub fn schedule_from_alarms(alarms: &[alarms::Alarm]) -> (Schedule, AlarmLinks) {
    let mut mine: Vec<&alarms::Alarm> = alarms
        .iter()
        .filter(|alarm| is_schedule_title(&alarm_title(alarm)))
        .collect();
    mine.sort_by(|left, right| left.start_time.cmp(&right.start_time));
    if mine.is_empty() {
        return (Schedule::default(), AlarmLinks::new());
    }

    let mut blocks = Vec::new();
    let mut links = AlarmLinks::new();
    for (index, alarm) in mine.iter().enumerate() {
        let id = format!("a{}", alarm.id);
        blocks.push(ScheduleBlock {
            id: id.clone(),
            start: alarm.start_time.chars().take(5).collect(),
            station_url: Some(alarm.program_uri.clone()),
            station_name: strip_schedule_title(&alarm_title(alarm)).to_string(),
            volume: alarm.volume,
        });
        links.insert(id.clone(), alarm.id.clone());

        let end = to_minutes(&alarm.start_time) + to_minutes(&alarm.duration);
        let next_start = mine
            .get(index + 1)
            .map(|next| to_minutes(&next.start_time))
            .unwrap_or_else(|| to_minutes(&mine[0].start_time) + DAY_MINUTES);
        if end < next_start {
            let minute = end.rem_euclid(DAY_MINUTES);
            blocks.push(ScheduleBlock {
                id: format!("{id}-stil"),
                start: format!("{:02}:{:02}", minute / 60, minute % 60),
                station_url: None,
                station_name: String::new(),
                volume: 0,
            });
        }
    }
    let schedule = Schedule {
        enabled: mine.iter().any(|alarm| alarm.enabled),
        blocks,
    };
    (schedule, links)
}

fn alarm_title(alarm: &alarms::Alarm) -> String {
    let metadata = soap::unesc(&alarm.program_meta_data);
    metadata
        .split_once("<dc:title>")
        .and_then(|pair| pair.1.split_once("</dc:title>"))
        .map(|pair| pair.0.to_string())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    #[derive(Default)]
    struct FakeAlarmApi {
        alarms: BTreeMap<String, alarms::Alarm>,
        next_id: u32,
    }

    impl AlarmApi for FakeAlarmApi {
        async fn list(&mut self) -> Result<Vec<alarms::Alarm>, String> {
            Ok(self.alarms.values().cloned().collect())
        }

        async fn create(
            &mut self,
            alarm: &CompiledAlarm,
            room_uuid: &str,
        ) -> Result<String, String> {
            let id = (100 + self.next_id).to_string();
            self.next_id += 1;
            self.alarms
                .insert(id.clone(), fake_alarm(&id, alarm, room_uuid, true));
            Ok(id)
        }

        async fn update(
            &mut self,
            id: &str,
            alarm: &CompiledAlarm,
            room_uuid: &str,
        ) -> Result<(), String> {
            self.alarms
                .insert(id.into(), fake_alarm(id, alarm, room_uuid, true));
            Ok(())
        }

        async fn remove(&mut self, id: &str) -> Result<(), String> {
            self.alarms.remove(id);
            Ok(())
        }

        async fn set_enabled(&mut self, id: &str, enabled: bool) -> Result<(), String> {
            if let Some(alarm) = self.alarms.get_mut(id) {
                alarm.enabled = enabled;
            }
            Ok(())
        }
    }

    fn fake_alarm(
        id: &str,
        compiled: &CompiledAlarm,
        room_uuid: &str,
        enabled: bool,
    ) -> alarms::Alarm {
        alarms::Alarm {
            id: id.into(),
            start_time: compiled.start.clone(),
            duration: compiled.duration.clone(),
            recurrence: "DAILY".into(),
            enabled,
            room_uuid: room_uuid.into(),
            program_uri: compiled.station_url.clone(),
            program_meta_data: format!(
                "<dc:title>{}</dc:title>",
                schedule_title(&compiled.station_name)
            ),
            play_mode: "NORMAL".into(),
            volume: compiled.volume,
            include_linked_zones: false,
        }
    }

    fn block(start: &str, name: Option<&str>) -> ScheduleBlock {
        ScheduleBlock {
            id: format!("{start}-{}", name.unwrap_or("stil")),
            start: start.into(),
            station_url: name.map(|value| format!("http://stream.test/{value}")),
            station_name: name.unwrap_or("").into(),
            volume: 18,
        }
    }

    fn compiled(id: &str) -> CompiledAlarm {
        CompiledAlarm {
            block_id: id.into(),
            start: "07:05:00".into(),
            duration: "00:50:00".into(),
            station_url: "http://stream.test/AccentFM".into(),
            station_name: "AccentFM".into(),
            volume: 18,
        }
    }

    #[test]
    fn compile_schedule_preserves_reference_cases() {
        let (alarms, errors) = compile_schedule(&[
            block("07:05", Some("AccentFM")),
            block("07:55", Some("GreatestHits")),
        ]);
        assert!(errors.is_empty());
        assert_eq!(
            (alarms[0].start.as_str(), alarms[0].duration.as_str()),
            ("07:05:00", "00:50:00")
        );

        let (alarms, _) = compile_schedule(&[
            block("22:00", Some("Nacht")),
            block("07:05", Some("Ochtend")),
        ]);
        assert_eq!(
            alarms
                .iter()
                .find(|alarm| alarm.start == "22:00:00")
                .unwrap()
                .duration,
            "09:05:00"
        );

        let (alarms, _) =
            compile_schedule(&[block("08:05", Some("AccentFM")), block("18:00", None)]);
        assert_eq!(alarms.len(), 1);
        assert_eq!(alarms[0].duration, "09:55:00");

        let (alarms, _) = compile_schedule(&[
            block("18:00", Some("Avond")),
            block("07:05", Some("Ochtend")),
        ]);
        assert_eq!(
            alarms
                .iter()
                .map(|alarm| alarm.start.as_str())
                .collect::<Vec<_>>(),
            ["07:05:00", "18:00:00"]
        );

        let (alarms, _) = compile_schedule(&[block("07:05", Some("AccentFM"))]);
        assert_eq!(alarms[0].duration, "23:59:00");

        let (_, errors) = compile_schedule(&[block("07:05", Some("A")), block("07:05", Some("B"))]);
        assert!(errors.contains(&"Twee blokken beginnen om 07:05.".into()));

        let (alarms, errors) = compile_schedule(&[]);
        assert!(alarms.is_empty());
        assert_eq!(errors, ["Het schema is leeg."]);

        let (alarms, errors) = compile_schedule(&[block("18:00", None), block("07:05", None)]);
        assert!(alarms.is_empty());
        assert!(errors.contains(&"Er staat geen zender in het schema.".into()));

        let (alarms, _) = compile_schedule(&[
            ScheduleBlock {
                volume: 14,
                ..block("07:05", Some("AccentFM"))
            },
            block("07:55", None),
        ]);
        assert_eq!(
            (
                &alarms[0].station_url,
                alarms[0].station_name.as_str(),
                alarms[0].volume
            ),
            (&"http://stream.test/AccentFM".into(), "AccentFM", 14)
        );
    }

    #[test]
    fn current_block_and_duration_match_reference_cases() {
        let day = [
            block("07:05", Some("A")),
            block("07:55", Some("B")),
            block("18:00", None),
        ];
        assert_eq!(current_block(&day, "08:30").unwrap().start, "07:55");
        assert_eq!(current_block(&day, "03:00").unwrap().start, "18:00");
        assert!(current_block(&[], "08:30").is_none());
        assert_eq!(human_duration("00:50:00"), "50 min");
        assert_eq!(human_duration("09:55:00"), "9 uur 55 min");
        assert_eq!(human_duration("02:00:00"), "2 uur");
    }

    #[test]
    fn plan_sync_handles_create_update_restore_and_remove_cases() {
        let plan = plan_sync(&[compiled("b1")], &AlarmLinks::new(), &[]);
        assert_eq!(
            plan.create
                .iter()
                .map(|alarm| alarm.block_id.as_str())
                .collect::<Vec<_>>(),
            ["b1"]
        );
        assert!(plan.update.is_empty() && plan.remove.is_empty());

        let links = HashMap::from([("b1".into(), "42".into())]);
        let plan = plan_sync(&[compiled("b1")], &links, &["42".into()]);
        assert_eq!(plan.update[0].0, "42");
        assert!(plan.create.is_empty());

        let plan = plan_sync(&[], &links, &["42".into()]);
        assert_eq!(plan.remove, ["42"]);
        let plan = plan_sync(&[compiled("b1")], &links, &[]);
        assert_eq!(plan.create.len(), 1);
        assert!(plan.update.is_empty() && plan.remove.is_empty());
        assert!(plan_sync(&[], &links, &[]).remove.is_empty());
    }

    #[test]
    fn title_and_stream_helpers_match_reference_cases() {
        assert_eq!(schedule_title("AccentFM"), "Schema · AccentFM");
        assert!(is_schedule_title("Schema · AccentFM"));
        assert!(!is_schedule_title("AccentFM"));
        assert_eq!(strip_schedule_title("Schema · AccentFM"), "AccentFM");
        assert_eq!(strip_schedule_title("AccentFM"), "AccentFM");
        assert_eq!(
            stream_key("x-rincon-mp3radio://http://stream.test/a"),
            "stream.test/a"
        );
    }

    #[test]
    fn schedule_persistence_round_trips_in_memory() {
        let connection = rusqlite::Connection::open_in_memory().unwrap();
        crate::db::migrate(&connection).unwrap();
        let schedule = Schedule {
            enabled: true,
            blocks: vec![block("07:05", Some("AccentFM"))],
        };
        let json = serde_json::json!({"enabled":schedule.enabled,"blocks":schedule.blocks,"links":{"b1":"77"}}).to_string();
        connection
            .execute(
                "INSERT INTO schedules(room_uuid,json) VALUES(?1,?2)",
                ["ROOM", &json],
            )
            .unwrap();
        let loaded: String = connection
            .query_row(
                "SELECT json FROM schedules WHERE room_uuid='ROOM'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let value: serde_json::Value = serde_json::from_str(&loaded).unwrap();
        assert_eq!(value["blocks"][0]["stationName"], "AccentFM");
        assert_eq!(value["links"]["b1"], "77");
    }

    #[tokio::test]
    async fn fake_sonos_runs_apply_disable_and_remove_cases() {
        let mut api = FakeAlarmApi::default();
        let links = apply_plan(&mut api, &[compiled("b1")], &AlarmLinks::new(), "ROOM")
            .await
            .unwrap();
        assert_eq!(api.alarms.len(), 1);
        assert!(links.contains_key("b1"));

        let changed = CompiledAlarm {
            duration: "00:10:00".into(),
            ..compiled("b1")
        };
        let links = apply_plan(&mut api, &[changed], &links, "ROOM")
            .await
            .unwrap();
        assert_eq!(api.alarms.len(), 1);
        assert_eq!(api.alarms["100"].duration, "00:10:00");

        disable_schedule(&mut api, &links).await.unwrap();
        assert!(!api.alarms["100"].enabled);
        remove_schedule(&mut api, &links).await.unwrap();
        assert!(api.alarms.is_empty());
    }

    #[test]
    fn reconstructs_only_schedule_alarms_and_infers_silent_gaps() {
        let first = fake_alarm("1", &compiled("x"), "ROOM", true);
        let second = alarms::Alarm {
            id: "2".into(),
            start_time: "18:00:00".into(),
            duration: "01:00:00".into(),
            ..first.clone()
        };
        let user_alarm = alarms::Alarm {
            program_meta_data: "<dc:title>NPO Radio 1</dc:title>".into(),
            ..first.clone()
        };
        let (schedule, links) = schedule_from_alarms(&[first.clone(), second.clone(), user_alarm]);
        assert_eq!(
            schedule
                .blocks
                .iter()
                .map(|block| (block.start.as_str(), block.station_url.is_none()))
                .collect::<Vec<_>>(),
            [
                ("07:05", false),
                ("07:55", true),
                ("18:00", false),
                ("19:00", true)
            ]
        );
        assert_eq!(schedule.blocks[0].station_name, "AccentFM");
        assert_eq!(links[&schedule.blocks[0].id], "1");
        assert!(schedule.enabled);

        let disabled = alarms::Alarm {
            enabled: false,
            ..first.clone()
        };
        assert!(!schedule_from_alarms(&[disabled]).0.enabled);
        let (empty, _) = schedule_from_alarms(&[user_alarm_from(&first)]);
        assert!(empty.blocks.is_empty());

        let adjacent_second = alarms::Alarm {
            start_time: "07:55:00".into(),
            duration: "23:10:00".into(),
            ..first
        };
        let (adjacent, _) = schedule_from_alarms(&[
            fake_alarm("1", &compiled("x"), "ROOM", true),
            adjacent_second,
        ]);
        assert_eq!(adjacent.blocks.len(), 2);
    }

    fn user_alarm_from(alarm: &alarms::Alarm) -> alarms::Alarm {
        alarms::Alarm {
            program_meta_data: "<dc:title>NPO Radio 1</dc:title>".into(),
            ..alarm.clone()
        }
    }

    #[test]
    fn alarm_input_carries_schedule_metadata_and_daily_recurrence() {
        let input = alarm_input(&compiled("b1"), "RINCON_TEST", true);
        assert_eq!(input.station_name, "Schema · AccentFM");
        assert_eq!(input.recurrence, "DAILY");
        assert_eq!(input.start_time, "07:05:00");
        assert_eq!(input.duration, "00:50:00");
        assert_eq!(input.volume, 18);
        assert_eq!(input.room_uuid, "RINCON_TEST");
        assert!(input.enabled);
    }
}
