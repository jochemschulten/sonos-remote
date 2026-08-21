/**
 * Zet een gecompileerd dagschema om in wekkers op een Sonos.
 *
 * De speaker zit achter een smalle interface (`AlarmApi`) zodat deze laag zonder
 * netwerk te testen is; `sonosAlarmApi()` is de echte implementatie.
 */

import {
  isScheduleTitle,
  planSync,
  scheduleTitle,
  stripScheduleTitle,
  type AlarmLinks,
  type CompiledAlarm,
  type Schedule,
  type ScheduleBlock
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

/**
 * Bouwt het schema terug uit de wekkers op de speaker. Nodig omdat de blokken
 * (en vooral de stille blokken, die geen wekker hebben) alleen op de telefoon
 * staan: na een herinstallatie of op een tweede telefoon is de speaker de enige
 * bron. Gaten tussen twee wekkers worden weer stille blokken.
 */
export function scheduleFromAlarms(alarms: Alarm[]): Schedule & { links: AlarmLinks } {
  const titleOf = (a: Alarm) => a.programMetaData.match(/<dc:title>([^<]*)<\/dc:title>/)?.[1] ?? '';

  const mine = alarms
    .filter((a) => isScheduleTitle(titleOf(a)))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  if (mine.length === 0) return { enabled: false, blocks: [], links: {} };

  const toMin = (hhmmss: string) => {
    const [h, m] = hhmmss.split(':').map((n) => parseInt(n, 10));
    return h * 60 + m;
  };
  const toHHMM = (mins: number) => {
    const m = ((mins % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };

  const blocks: ScheduleBlock[] = [];
  const links: AlarmLinks = {};

  mine.forEach((a, i) => {
    const id = `a${a.id}`;
    blocks.push({
      id,
      start: a.startTime.slice(0, 5),
      stationUrl: a.programURI,
      stationName: stripScheduleTitle(titleOf(a)),
      volume: a.volume
    });
    links[id] = a.id;

    const end = toMin(a.startTime) + toMin(a.duration);
    const nextStart = i + 1 < mine.length ? toMin(mine[i + 1].startTime) : toMin(mine[0].startTime) + 1440;
    if (end < nextStart) blocks.push({ id: `${id}-stil`, start: toHHMM(end), stationUrl: null, stationName: '', volume: 0 });
  });

  return { enabled: mine.some((a) => a.enabled), blocks, links };
}
