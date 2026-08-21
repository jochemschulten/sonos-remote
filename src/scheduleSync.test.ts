import { describe, expect, test } from 'vitest';
import {
  alarmInput,
  applyPlan,
  disableSchedule,
  scheduleFromAlarms,
  type AlarmApi
} from './scheduleSync';
import type { CompiledAlarm } from './schedule';
import type { Alarm } from './sonos';

/** Nep-Sonos: houdt wekkers in een Map bij, precies zoals de speaker dat doet. */
function fakeSpeaker(initial: { id: string; enabled: boolean }[] = []) {
  const alarms = new Map(initial.map((a) => [a.id, { ...a, title: '', duration: '' }]));
  let nextId = 100;

  const api: AlarmApi = {
    async list() {
      return [...alarms.values()].map((a) => ({ id: a.id, enabled: a.enabled, title: a.title }));
    },
    async create(alarm) {
      const id = String(nextId++);
      alarms.set(id, { id, enabled: true, title: alarm.stationName, duration: alarm.duration });
      return id;
    },
    async update(id, alarm) {
      alarms.set(id, { id, enabled: true, title: alarm.stationName, duration: alarm.duration });
    },
    async remove(id) {
      alarms.delete(id);
    },
    async setEnabled(id, enabled) {
      const a = alarms.get(id);
      if (a) alarms.set(id, { ...a, enabled });
    }
  };

  return { api, alarms };
}

const alarm = (blockId: string, duration = '00:50:00'): CompiledAlarm => ({
  blockId,
  start: '07:05:00',
  duration,
  stationUrl: 'http://stream.test/AccentFM',
  stationName: 'AccentFM',
  volume: 18
});

describe('applyPlan', () => {
  test('maakt ontbrekende wekkers aan en geeft de nieuwe koppeling terug', async () => {
    const { api, alarms } = fakeSpeaker();

    const links = await applyPlan(api, [alarm('b1')], {});

    expect(alarms.size).toBe(1);
    expect(Object.keys(links)).toEqual(['b1']);
  });

  test('werkt een bestaande wekker bij in plaats van een tweede aan te maken', async () => {
    const { api, alarms } = fakeSpeaker([{ id: '42', enabled: true }]);

    await applyPlan(api, [alarm('b1', '00:10:00')], { b1: '42' });

    expect(alarms.size).toBe(1);
    expect(alarms.get('42')?.duration).toBe('00:10:00');
  });

  test('verwijdert de wekker van een blok dat weg is en haalt hem uit de koppeling', async () => {
    const { api, alarms } = fakeSpeaker([{ id: '42', enabled: true }]);

    const links = await applyPlan(api, [], { b1: '42' });

    expect(alarms.size).toBe(0);
    expect(links).toEqual({});
  });

});

describe('alarmInput', () => {
  test('zet de titel met schema-prefix zodat de wekker herkenbaar is in de Sonos-app', () => {
    expect(alarmInput(alarm('b1'), 'RINCON_TEST', true).stationName).toBe('Schema · AccentFM');
  });

  test('herhaalt dagelijks en neemt tijd, duur en volume over', () => {
    expect(alarmInput(alarm('b1'), 'RINCON_TEST', true)).toMatchObject({
      recurrence: 'DAILY',
      startTime: '07:05:00',
      duration: '00:50:00',
      volume: 18,
      roomUUID: 'RINCON_TEST',
      enabled: true
    });
  });
});

describe('disableSchedule', () => {
  test('zet gekoppelde wekkers uit zonder ze te verwijderen', async () => {
    const { api, alarms } = fakeSpeaker([{ id: '42', enabled: true }]);

    await disableSchedule(api, { b1: '42' });

    expect(alarms.size).toBe(1);
    expect(alarms.get('42')?.enabled).toBe(false);
  });
});

describe('scheduleFromAlarms', () => {
  const sonosAlarm = (over: Partial<Alarm> & { title?: string }): Alarm => ({
    id: over.id ?? '1',
    startTime: over.startTime ?? '07:05:00',
    duration: over.duration ?? '00:50:00',
    recurrence: 'DAILY',
    enabled: over.enabled ?? true,
    roomUUID: 'RINCON_TEST',
    programURI: over.programURI ?? 'x-rincon-mp3radio://stream.test/accent',
    programMetaData: `<DIDL-Lite><item><dc:title>${over.title ?? 'Schema · AccentFM'}</dc:title></item></DIDL-Lite>`,
    playMode: 'NORMAL',
    volume: over.volume ?? 18,
    includeLinkedZones: false
  });

  test('bouwt een blok uit een schema-wekker, met tijd, zender en volume', () => {
    const { blocks } = scheduleFromAlarms([sonosAlarm({ volume: 14 })]);

    expect(blocks[0]).toMatchObject({ start: '07:05', stationName: 'AccentFM', volume: 14 });
    // de wekker duurt 50 min, dus de rest van de dag is stil
    expect(blocks[1]).toMatchObject({ start: '07:55', stationUrl: null });
  });

  test('negeert wekkers die de gebruiker zelf heeft gezet', () => {
    const { blocks } = scheduleFromAlarms([sonosAlarm({ title: 'NPO Radio 1' })]);

    expect(blocks).toEqual([]);
  });

  test('zet een stil blok in het gat tussen twee wekkers', () => {
    const { blocks } = scheduleFromAlarms([
      sonosAlarm({ id: '1', startTime: '07:05:00', duration: '00:50:00' }),
      sonosAlarm({ id: '2', startTime: '18:00:00', duration: '01:00:00' })
    ]);

    expect(blocks.map((b) => [b.start, b.stationUrl === null])).toEqual([
      ['07:05', false],
      ['07:55', true],
      ['18:00', false],
      ['19:00', true]
    ]);
  });

  test('zet geen stil blok als de wekkers op elkaar aansluiten', () => {
    const { blocks } = scheduleFromAlarms([
      sonosAlarm({ id: '1', startTime: '07:05:00', duration: '00:50:00' }),
      sonosAlarm({ id: '2', startTime: '07:55:00', duration: '23:10:00' })
    ]);

    expect(blocks.map((b) => b.start)).toEqual(['07:05', '07:55']);
  });

  test('koppelt elk blok aan het wekker-id zodat bewerken bestaande wekkers bijwerkt', () => {
    const { blocks, links } = scheduleFromAlarms([sonosAlarm({ id: '77' })]);

    expect(links[blocks[0].id]).toBe('77');
  });

  test('schema staat uit als alle wekkers uit staan', () => {
    expect(scheduleFromAlarms([sonosAlarm({ enabled: false })]).enabled).toBe(false);
    expect(scheduleFromAlarms([sonosAlarm({ enabled: true })]).enabled).toBe(true);
  });
});
