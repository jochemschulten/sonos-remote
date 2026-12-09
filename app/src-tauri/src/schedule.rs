use serde::{Deserialize, Serialize};
use std::collections::HashMap;
#[derive(Clone, Serialize, Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleBlock {
    pub id: String,
    pub start: String,
    pub station_url: Option<String>,
    pub station_name: String,
    pub volume: u8,
}
#[derive(Clone, Serialize, Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub enabled: bool,
    pub blocks: Vec<ScheduleBlock>,
}
#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CompiledAlarm {
    pub block_id: String,
    pub start: String,
    pub duration: String,
    pub station_url: String,
    pub station_name: String,
    pub volume: u8,
}
fn mins(s: &str) -> i32 {
    let mut p = s.split(':');
    p.next().unwrap_or("0").parse::<i32>().unwrap_or(0) * 60
        + p.next().unwrap_or("0").parse::<i32>().unwrap_or(0)
}
fn dur(n: i32) -> String {
    format!("{:02}:{:02}:00", n / 60, n % 60)
}
pub fn compile(blocks: &[ScheduleBlock]) -> (Vec<CompiledAlarm>, Vec<String>) {
    if blocks.is_empty() {
        return (vec![], vec!["Het schema is leeg.".into()]);
    }
    let mut b = blocks.to_vec();
    b.sort_by_key(|x| mins(&x.start));
    let mut errors = vec![];
    for i in 1..b.len() {
        if b[i].start == b[i - 1].start {
            errors.push(format!("Twee blokken beginnen om {}.", b[i].start))
        }
    }
    if b.iter().all(|x| x.station_url.is_none()) {
        errors.push("Er staat geen zender in het schema.".into());
        return (vec![], errors);
    }
    let mut a = vec![];
    for i in 0..b.len() {
        let x = &b[i];
        if let Some(url) = &x.station_url {
            let mut d = mins(&b[(i + 1) % b.len()].start) - mins(&x.start);
            if d <= 0 {
                d += 1440
            }
            if d >= 1440 {
                d = 1439
            }
            a.push(CompiledAlarm {
                block_id: x.id.clone(),
                start: format!("{}:00", x.start),
                duration: dur(d),
                station_url: url.clone(),
                station_name: x.station_name.clone(),
                volume: x.volume,
            })
        }
    }
    (a, errors)
}
pub type AlarmLinks = HashMap<String, String>;
pub fn schedule_title(n: &str) -> String {
    format!("Schema · {n}")
}
pub fn is_schedule_title(n: &str) -> bool {
    n.starts_with("Schema · ")
}
pub fn stream_key(u: &str) -> String {
    u.trim_start_matches("x-rincon-mp3radio://")
        .trim_start_matches("http://")
        .trim_start_matches("https://")
        .into()
}
#[cfg(test)]
mod tests {
    use super::*;
    fn b(start: &str, url: Option<&str>) -> ScheduleBlock {
        ScheduleBlock {
            id: start.into(),
            start: start.into(),
            station_url: url.map(str::to_string),
            station_name: "A".into(),
            volume: 18,
        }
    }
    #[test]
    fn schedule_duration() {
        assert_eq!(
            compile(&[b("07:05", Some("url")), b("07:55", None)]).0[0].duration,
            "00:50:00"
        )
    }
    #[test]
    fn silence_no_alarm() {
        assert!(compile(&[b("7:00", None)]).0.is_empty())
    }
    #[test]
    fn title() {
        assert_eq!(schedule_title("A"), "Schema · A")
    }
}
