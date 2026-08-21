/**
 * Dagschema: een lijst tijdblokken die de app vertaalt naar losse Sonos-wekkers.
 *
 * Pure module - geen netwerk, geen UI. De duur van een blok volgt uit het
 * volgende blok; een stil blok (stationUrl === null) levert geen wekker op maar
 * begrenst wel het blok ervoor. Het laatste blok loopt door over middernacht
 * naar het eerste.
 */

export type ScheduleBlock = {
  id: string;
  start: string;          // 'HH:MM'
  stationUrl: string | null; // null = stil
  stationName: string;
  volume: number;
};

export type Schedule = {
  enabled: boolean;
  blocks: ScheduleBlock[];
};

export type CompiledAlarm = {
  blockId: string;
  start: string;    // 'HH:MM:SS'
  duration: string; // 'HH:MM:SS'
  stationUrl: string;
  stationName: string;
  volume: number;
};

const DAY_MINUTES = 24 * 60;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  return h * 60 + m;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function minutesToDuration(mins: number): string {
  return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}:00`;
}

export function sortBlocks(blocks: ScheduleBlock[]): ScheduleBlock[] {
  return [...blocks].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
}

export function compileSchedule(blocks: ScheduleBlock[]): { alarms: CompiledAlarm[]; errors: string[] } {
  const errors: string[] = [];

  if (blocks.length === 0) {
    return { alarms: [], errors: ['Het schema is leeg.'] };
  }

  const sorted = sortBlocks(blocks);

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start === sorted[i - 1].start) {
      errors.push(`Twee blokken beginnen om ${sorted[i].start}.`);
    }
  }

  if (sorted.every((b) => b.stationUrl === null)) {
    return { alarms: [], errors: [...errors, 'Er staat geen zender in het schema.'] };
  }

  const alarms: CompiledAlarm[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i];
    if (b.stationUrl === null) continue;

    const next = sorted[(i + 1) % sorted.length];
    let mins = toMinutes(next.start) - toMinutes(b.start);
    if (mins <= 0) mins += DAY_MINUTES;
    // Sonos accepteert geen duur van 24:00:00; één blok dat de hele dag vult
    // wordt een minuut korter gemaakt.
    if (mins >= DAY_MINUTES) mins = DAY_MINUTES - 1;

    alarms.push({
      blockId: b.id,
      start: `${b.start}:00`,
      duration: minutesToDuration(mins),
      stationUrl: b.stationUrl,
      stationName: b.stationName,
      volume: b.volume
    });
  }

  return { alarms, errors };
}

export function currentBlock(blocks: ScheduleBlock[], nowHHMM: string): ScheduleBlock | null {
  if (blocks.length === 0) return null;

  const sorted = sortBlocks(blocks);
  const now = toMinutes(nowHHMM);

  let found = sorted[sorted.length - 1]; // vóór het eerste blok loopt het laatste blok nog door
  for (const b of sorted) {
    if (toMinutes(b.start) <= now) found = b;
  }
  return found;
}

export function humanDuration(duration: string): string {
  const [h, m] = duration.split(':').map((n) => parseInt(n, 10));
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} uur`;
  return `${h} uur ${m} min`;
}

/** Koppeling blok-id → Sonos-wekker-id, per speaker lokaal bewaard. */
export type AlarmLinks = Record<string, string>;

export type SyncPlan = {
  create: CompiledAlarm[];
  update: { alarmId: string; alarm: CompiledAlarm }[];
  remove: string[];
};

/**
 * Bepaalt wat er op de speaker moet gebeuren. `liveAlarmIds` zijn de wekkers die
 * de speaker nú heeft; een gekoppelde wekker die daar niet meer tussen staat
 * (handmatig weggegooid in de Sonos-app) wordt opnieuw aangemaakt.
 */
export function planSync(compiled: CompiledAlarm[], links: AlarmLinks, liveAlarmIds: string[]): SyncPlan {
  const live = new Set(liveAlarmIds);
  const plan: SyncPlan = { create: [], update: [], remove: [] };

  for (const alarm of compiled) {
    const alarmId = links[alarm.blockId];
    if (alarmId && live.has(alarmId)) plan.update.push({ alarmId, alarm });
    else plan.create.push(alarm);
  }

  const wanted = new Set(compiled.map((a) => a.blockId));
  for (const [blockId, alarmId] of Object.entries(links)) {
    if (!wanted.has(blockId) && live.has(alarmId)) plan.remove.push(alarmId);
  }

  return plan;
}

const TITLE_PREFIX = 'Schema · ';

/** Titel waarmee een schema-wekker herkenbaar is, ook in de officiële Sonos-app. */
export function scheduleTitle(stationName: string): string {
  return `${TITLE_PREFIX}${stationName}`;
}

export function isScheduleTitle(title: string): boolean {
  return title.startsWith(TITLE_PREFIX);
}

const TITLE_PREFIX_LEN = 'Schema · '.length;

/** Zendernaam zonder de schema-prefix. */
export function stripScheduleTitle(title: string): string {
  return isScheduleTitle(title) ? title.slice(TITLE_PREFIX_LEN) : title;
}

/**
 * Stream-URL's vergelijken zonder protocol: de Sonos bewaart een URL zonder
 * http(s)://, dus die van ons matcht anders nooit met de zenderlijst.
 */
export function streamKey(url: string): string {
  return url.replace(/^x-rincon-mp3radio:\/\//, '').replace(/^https?:\/\//, '');
}
