import { describe, expect, test } from 'vitest';
import { parseAlarmList } from './sonos';

/**
 * Zoals een echte Sonos ListAlarms teruggeeft: de hele lijst is één keer
 * ge-escaped, en ProgramMetaData zit daar zelf nóg een keer ge-escaped in.
 */
const REAL_RESPONSE =
  '<?xml version="1.0"?><s:Envelope><s:Body><u:ListAlarmsResponse>' +
  '<CurrentAlarmList>&lt;Alarms&gt;' +
  '&lt;Alarm ID="7" StartTime="07:05:00" Duration="00:50:00" Recurrence="DAILY" Enabled="1" ' +
  'RoomUUID="RINCON_AAAA01400" ProgramURI="x-rincon-mp3radio://http://stream.test/accent" ' +
  'ProgramMetaData="&amp;lt;DIDL-Lite&amp;gt;&amp;lt;item&amp;gt;&amp;lt;dc:title&amp;gt;Schema · AccentFM&amp;lt;/dc:title&amp;gt;&amp;lt;/item&amp;gt;&amp;lt;/DIDL-Lite&amp;gt;" ' +
  'PlayMode="NORMAL" Volume="18" IncludeLinkedZones="0"/&gt;' +
  '&lt;/Alarms&gt;</CurrentAlarmList>' +
  '</u:ListAlarmsResponse></s:Body></s:Envelope>';

describe('parseAlarmList', () => {
  test('leest de velden vóór ProgramMetaData', () => {
    const [alarm] = parseAlarmList(REAL_RESPONSE);

    expect(alarm.id).toBe('7');
    expect(alarm.startTime).toBe('07:05:00');
    expect(alarm.duration).toBe('00:50:00');
  });

  test('leest de velden ná ProgramMetaData, die anders wegvallen door de escaping', () => {
    const [alarm] = parseAlarmList(REAL_RESPONSE);

    expect(alarm.volume).toBe(18);
    expect(alarm.playMode).toBe('NORMAL');
    expect(alarm.includeLinkedZones).toBe(false);
  });

  test('levert bruikbare metadata op waar de zendernaam uit te halen is', () => {
    const [alarm] = parseAlarmList(REAL_RESPONSE);

    expect(alarm.programMetaData).toContain('<dc:title>Schema · AccentFM</dc:title>');
  });
});
