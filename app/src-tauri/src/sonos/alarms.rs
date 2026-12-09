use crate::sonos::soap::{esc, radio_metadata, radio_uri, soap, unesc};
use serde::{Deserialize, Serialize};

const NAMESPACE: &str = "urn:schemas-upnp-org:service:AlarmClock:1";
const PATH: &str = "/AlarmClock/Control";

pub type Recurrence = String;

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Alarm {
    pub id: String,
    pub start_time: String,
    pub duration: String,
    pub recurrence: Recurrence,
    pub enabled: bool,
    pub room_uuid: String,
    pub program_uri: String,
    pub program_meta_data: String,
    pub play_mode: String,
    pub volume: u8,
    pub include_linked_zones: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CreateAlarmInput {
    pub start_time: String,
    pub duration: String,
    pub recurrence: Recurrence,
    pub enabled: bool,
    pub room_uuid: String,
    pub stream_url: String,
    pub station_name: String,
    pub volume: u8,
    #[serde(default)]
    pub include_linked_zones: bool,
}

fn attribute_value(attributes: &str, name: &str) -> Option<String> {
    let marker = format!("{name}=\"");
    attributes
        .split_once(&marker)?
        .1
        .split_once('"')
        .map(|pair| unesc(pair.0))
}

/// Parseert de XML-in-XML ListAlarms response, zonder metadata-escaping te verliezen.
pub fn parse_alarm_list(xml: &str) -> Vec<Alarm> {
    let encoded = xml
        .split_once("<CurrentAlarmList>")
        .and_then(|pair| pair.1.split_once("</CurrentAlarmList>"))
        .map(|pair| pair.0)
        .unwrap_or("");
    let list = unesc(encoded);
    let mut alarms = Vec::new();
    let mut remaining = list.as_str();
    while let Some(start) = remaining.find("<Alarm") {
        remaining = &remaining[start + "<Alarm".len()..];
        if !remaining.starts_with(char::is_whitespace) {
            continue;
        }
        let Some(end) = remaining.find('>') else {
            break;
        };
        let attributes = remaining[..end].trim().trim_end_matches('/').trim();
        let get = |key: &str| attribute_value(attributes, key).unwrap_or_default();
        alarms.push(Alarm {
            id: get("ID"),
            start_time: get("StartTime"),
            duration: get("Duration"),
            recurrence: {
                let value = get("Recurrence");
                if value.is_empty() {
                    "ONCE".into()
                } else {
                    value
                }
            },
            enabled: get("Enabled") == "1",
            room_uuid: get("RoomUUID"),
            program_uri: get("ProgramURI"),
            program_meta_data: get("ProgramMetaData"),
            play_mode: {
                let value = get("PlayMode");
                if value.is_empty() {
                    "NORMAL".into()
                } else {
                    value
                }
            },
            volume: get("Volume").parse().unwrap_or(0),
            include_linked_zones: get("IncludeLinkedZones") == "1",
        });
        remaining = &remaining[end + 1..];
    }
    alarms
}

pub async fn list_alarms(ip: &str) -> Result<Vec<Alarm>, String> {
    let xml = soap(ip, PATH, NAMESPACE, "ListAlarms", "").await?;
    Ok(parse_alarm_list(&xml))
}

fn build_alarm_body(
    input: &CreateAlarmInput,
    id: Option<&str>,
    include_linked_zones: bool,
) -> String {
    let metadata = radio_metadata(&input.station_name);
    let id = id
        .map(|value| format!("<ID>{}</ID>", esc(value)))
        .unwrap_or_default();
    format!("{id}<StartLocalTime>{}</StartLocalTime><Duration>{}</Duration><Recurrence>{}</Recurrence><Enabled>{}</Enabled><RoomUUID>{}</RoomUUID><ProgramURI>{}</ProgramURI><ProgramMetaData>{}</ProgramMetaData><PlayMode>NORMAL</PlayMode><Volume>{}</Volume><IncludeLinkedZones>{}</IncludeLinkedZones>", input.start_time, input.duration, input.recurrence, u8::from(input.enabled), esc(&input.room_uuid), esc(&radio_uri(&input.stream_url)), esc(&metadata), input.volume.min(100), u8::from(include_linked_zones))
}

pub async fn create_alarm(ip: &str, input: &CreateAlarmInput) -> Result<String, String> {
    let xml = soap(
        ip,
        PATH,
        NAMESPACE,
        "CreateAlarm",
        &build_alarm_body(input, None, input.include_linked_zones),
    )
    .await?;
    Ok(crate::sonos::soap::tag(&xml, "AssignedID")
        .unwrap_or("")
        .to_string())
}
pub async fn update_alarm(ip: &str, id: &str, input: &CreateAlarmInput) -> Result<(), String> {
    soap(
        ip,
        PATH,
        NAMESPACE,
        "UpdateAlarm",
        &build_alarm_body(input, Some(id), input.include_linked_zones),
    )
    .await
    .map(|_| ())
}
pub async fn delete_alarm(ip: &str, id: &str) -> Result<(), String> {
    soap(
        ip,
        PATH,
        NAMESPACE,
        "DestroyAlarm",
        &format!("<ID>{}</ID>", esc(id)),
    )
    .await
    .map(|_| ())
}
pub async fn set_alarm_enabled(ip: &str, alarm: &Alarm, enabled: bool) -> Result<(), String> {
    let input = CreateAlarmInput {
        start_time: alarm.start_time.clone(),
        duration: alarm.duration.clone(),
        recurrence: alarm.recurrence.clone(),
        enabled,
        room_uuid: alarm.room_uuid.clone(),
        stream_url: alarm.program_uri.clone(),
        station_name: String::new(),
        volume: alarm.volume,
        include_linked_zones: alarm.include_linked_zones,
    };
    let inner = format!("<ID>{}</ID><StartLocalTime>{}</StartLocalTime><Duration>{}</Duration><Recurrence>{}</Recurrence><Enabled>{}</Enabled><RoomUUID>{}</RoomUUID><ProgramURI>{}</ProgramURI><ProgramMetaData>{}</ProgramMetaData><PlayMode>{}</PlayMode><Volume>{}</Volume><IncludeLinkedZones>{}</IncludeLinkedZones>", esc(&alarm.id), alarm.start_time, alarm.duration, alarm.recurrence, u8::from(enabled), esc(&alarm.room_uuid), esc(&alarm.program_uri), esc(&alarm.program_meta_data), esc(&alarm.play_mode), alarm.volume, u8::from(alarm.include_linked_zones));
    let _ = input;
    soap(ip, PATH, NAMESPACE, "UpdateAlarm", &inner)
        .await
        .map(|_| ())
}

fn parse_time(value: &str) -> (i64, i64) {
    let mut parts = value.split(':').filter_map(|part| part.parse::<i64>().ok());
    (parts.next().unwrap_or(0), parts.next().unwrap_or(0))
}
fn format_duration(minutes: i64) -> String {
    format!("{:02}:{:02}:00", minutes / 60, minutes % 60)
}
pub fn times_to_duration(start: &str, stop: &str) -> String {
    let (start_hour, start_minute) = parse_time(start);
    let (stop_hour, stop_minute) = parse_time(stop);
    let mut minutes = stop_hour * 60 + stop_minute - start_hour * 60 - start_minute;
    if minutes <= 0 {
        minutes += 24 * 60;
    }
    format_duration(minutes)
}
pub fn duration_to_stop(start: &str, duration: &str) -> String {
    let (start_hour, start_minute) = parse_time(start);
    let (duration_hour, duration_minute) = parse_time(duration);
    let total =
        (start_hour * 60 + start_minute + duration_hour * 60 + duration_minute).rem_euclid(24 * 60);
    format!("{:02}:{:02}", total / 60, total % 60)
}

/// Backwards-compatible name used by the read-only integration test.
pub async fn list(ip: &str) -> Result<Vec<Alarm>, String> {
    list_alarms(ip).await
}

#[cfg(test)]
mod tests {
    use super::*;

    const REAL_RESPONSE: &str = "<?xml version=\"1.0\"?><s:Envelope><s:Body><u:ListAlarmsResponse><CurrentAlarmList>&lt;Alarms&gt;&lt;Alarm ID=\"7\" StartTime=\"07:05:00\" Duration=\"00:50:00\" Recurrence=\"DAILY\" Enabled=\"1\" RoomUUID=\"RINCON_AAAA01400\" ProgramURI=\"x-rincon-mp3radio://http://stream.test/accent\" ProgramMetaData=\"&amp;lt;DIDL-Lite&amp;gt;&amp;lt;item&amp;gt;&amp;lt;dc:title&amp;gt;Schema · AccentFM&amp;lt;/dc:title&amp;gt;&amp;lt;/item&amp;gt;&amp;lt;/DIDL-Lite&amp;gt;\" PlayMode=\"NORMAL\" Volume=\"18\" IncludeLinkedZones=\"0\"/&gt;&lt;/Alarms&gt;</CurrentAlarmList></u:ListAlarmsResponse></s:Body></s:Envelope>";

    #[test]
    fn reads_fields_before_metadata() {
        let alarm = &parse_alarm_list(REAL_RESPONSE)[0];
        assert_eq!(alarm.id, "7");
        assert_eq!(alarm.start_time, "07:05:00");
        assert_eq!(alarm.duration, "00:50:00");
    }
    #[test]
    fn reads_fields_after_metadata() {
        let alarm = &parse_alarm_list(REAL_RESPONSE)[0];
        assert_eq!(alarm.volume, 18);
        assert_eq!(alarm.play_mode, "NORMAL");
        assert!(!alarm.include_linked_zones);
    }
    #[test]
    fn exposes_decoded_station_metadata() {
        assert!(parse_alarm_list(REAL_RESPONSE)[0]
            .program_meta_data
            .contains("<dc:title>Schema · AccentFM</dc:title>"));
    }
    #[test]
    fn preserves_sonos_day_recurrence_codes_when_parsing_and_serializing() {
        let xml = "<CurrentAlarmList>&lt;Alarms&gt;&lt;Alarm ID=\"8\" StartTime=\"07:00:00\" Duration=\"01:00:00\" Recurrence=\"ON_135\" Enabled=\"1\"/&gt;&lt;/Alarms&gt;</CurrentAlarmList>";
        let alarm = &parse_alarm_list(xml)[0];
        assert_eq!(alarm.recurrence, "ON_135");
        let input = CreateAlarmInput {
            start_time: alarm.start_time.clone(),
            duration: alarm.duration.clone(),
            recurrence: alarm.recurrence.clone(),
            enabled: true,
            room_uuid: "RINCON_TEST".into(),
            stream_url: "https://stream.test/radio".into(),
            station_name: "Radio".into(),
            volume: 20,
            include_linked_zones: false,
        };
        assert!(build_alarm_body(&input, None, false).contains("<Recurrence>ON_135</Recurrence>"));
    }

    #[test]
    fn calculates_durations_across_midnight() {
        assert_eq!(times_to_duration("23:30", "01:15"), "01:45:00");
        assert_eq!(times_to_duration("07:00", "07:00"), "24:00:00");
        assert_eq!(duration_to_stop("23:30", "01:45:00"), "01:15");
    }
}
