import { describe, expect, test } from 'vitest';
import { alarmInput, applyPlan, disableSchedule, type AlarmApi } from './scheduleSync';
import type { CompiledAlarm } from './schedule';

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
