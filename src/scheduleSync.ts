/**
 * Zet een gecompileerd dagschema om in wekkers op een Sonos.
 *
 * De speaker zit achter een smalle interface (`AlarmApi`) zodat deze laag zonder
 * netwerk te testen is; `sonosAlarmApi()` is de echte implementatie.
 */

import {
  planSync,
  scheduleTitle,
  type AlarmLinks,
  type CompiledAlarm
} from './schedule';
import {
  createAlarm,
  deleteAlarm,
  listAlarms,
  setAlarmEnabled,
  updateAlarm,
  type Alarm,
  type CreateAlarmInput
} from './sonos';

export type AlarmApi = {
  list(): Promise<{ id: string; enabled: boolean; title: string }[]>;
  create(alarm: CompiledAlarm): Promise<string>;
  update(alarmId: string, alarm: CompiledAlarm): Promise<void>;
  remove(alarmId: string): Promise<void>;
  setEnabled(alarmId: string, enabled: boolean): Promise<void>;
};

/**
 * Voert het verschil tussen schema en speaker uit en geeft de bijgewerkte
 * koppeling blok-id → wekker-id terug.
 */
export async function applyPlan(
  api: AlarmApi,
  compiled: CompiledAlarm[],
  links: AlarmLinks
): Promise<AlarmLinks> {
  const live = await api.list();
  const plan = planSync(compiled, links, live.map((a) => a.id));

  const next: AlarmLinks = {};
  for (const alarm of compiled) {
    const existing = plan.update.find((u) => u.alarm.blockId === alarm.blockId);
    if (existing) {
      await api.update(existing.alarmId, alarm);
      next[alarm.blockId] = existing.alarmId;
    }
  }
  for (const alarm of plan.create) {
    next[alarm.blockId] = await api.create(alarm);
  }
  for (const alarmId of plan.remove) {
    await api.remove(alarmId);
  }

  return next;
}

/** Schema uitzetten: wekkers blijven staan, maar spelen niet meer. */
export async function disableSchedule(api: AlarmApi, links: AlarmLinks): Promise<void> {
  const live = new Set((await api.list()).map((a) => a.id));
  for (const alarmId of Object.values(links)) {
    if (live.has(alarmId)) await api.setEnabled(alarmId, false);
  }
}

/** Verwijdert alle wekkers die bij het schema horen (opruimknop). */
export async function removeSchedule(api: AlarmApi, links: AlarmLinks): Promise<void> {
  const live = new Set((await api.list()).map((a) => a.id));
  for (const alarmId of Object.values(links)) {
    if (live.has(alarmId)) await api.remove(alarmId);
  }
}

/** Vertaalt een gecompileerd blok naar de velden die de Sonos-wekker verwacht. */
export function alarmInput(alarm: CompiledAlarm, roomUUID: string, enabled: boolean): CreateAlarmInput {
  return {
    startTime: alarm.start,
    duration: alarm.duration,
    recurrence: 'DAILY',
    enabled,
    roomUUID,
    streamUrl: alarm.stationUrl,
    stationName: scheduleTitle(alarm.stationName),
    volume: alarm.volume
  };
}

/** De echte Sonos achter dezelfde interface. */
export function sonosAlarmApi(ip: string, roomUUID: string): AlarmApi {
  let cache: Alarm[] = [];

  const input = (alarm: CompiledAlarm, enabled: boolean) => alarmInput(alarm, roomUUID, enabled);

  return {
    async list() {
      cache = await listAlarms(ip);
      return cache.map((a) => ({
        id: a.id,
        enabled: a.enabled,
        title: a.programMetaData.match(/<dc:title>([^<]*)<\/dc:title>/)?.[1] ?? ''
      }));
    },
    async create(alarm) {
      return createAlarm(ip, input(alarm, true));
    },
    async update(alarmId, alarm) {
      await updateAlarm(ip, alarmId, input(alarm, true));
    },
    async remove(alarmId) {
      await deleteAlarm(ip, alarmId);
    },
    async setEnabled(alarmId, enabled) {
      const existing = cache.find((a) => a.id === alarmId);
      if (existing) await setAlarmEnabled(ip, existing, enabled);
    }
  };
}
