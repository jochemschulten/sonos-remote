import { useEffect, useMemo, useState } from 'react';
import { IonButton, IonIcon, IonRange, IonSelect, IonSelectOption, IonToggle } from '@ionic/react';
import { calendarOutline, trash } from 'ionicons/icons';
import { Preferences } from '@capacitor/preferences';

import {
  compileSchedule,
  currentBlock,
  humanDuration,
  sortBlocks,
  streamKey,
  type AlarmLinks,
  type ScheduleBlock
} from './schedule';
import { applyPlan, disableSchedule, removeSchedule, scheduleFromAlarms, sonosAlarmApi } from './scheduleSync';
import { listAlarms } from './sonos';

type Props = {
  ip: string;
  uuid?: string;
  room: string;
  stations: { url: string; name: string }[];
  onToast: (msg: string) => void;
  onAlarmsChanged: () => void;
};

const SILENT = '__stil__';

const scheduleKey = (uuid: string) => `schedule:${uuid}`;
const linksKey = (uuid: string) => `scheduleLinks:${uuid}`;

function newId(): string {
  return `b${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}

function starterBlocks(firstStation?: { url: string; name: string }): ScheduleBlock[] {
  return [
    {
      id: newId(),
      start: '07:00',
      stationUrl: firstStation?.url ?? null,
      stationName: firstStation?.name ?? '',
      volume: 18
    },
    { id: newId(), start: '22:00', stationUrl: null, stationName: '', volume: 18 }
  ];
}

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  return h * 60 + m;
}

/** Segmenten voor de 24-uursstrip: elk blok krijgt zijn eigen aandeel van de dag. */
function stripSegments(blocks: ScheduleBlock[]): { id: string; minutes: number; silent: boolean }[] {
  const sorted = sortBlocks(blocks);
  if (sorted.length === 0) return [];

  const segments: { id: string; minutes: number; silent: boolean }[] = [];
  const first = toMinutes(sorted[0].start);

  // De dag begint om 00:00 binnen het laatste blok van de vorige dag.
  if (first > 0) {
    const last = sorted[sorted.length - 1];
    segments.push({ id: `${last.id}-pre`, minutes: first, silent: last.stationUrl === null });
  }

  for (let i = 0; i < sorted.length; i++) {
    const start = toMinutes(sorted[i].start);
    const end = i + 1 < sorted.length ? toMinutes(sorted[i + 1].start) : 24 * 60;
    segments.push({ id: sorted[i].id, minutes: Math.max(1, end - start), silent: sorted[i].stationUrl === null });
  }

  return segments;
}

export default function ScheduleCard({ ip, uuid, room, stations, onToast, onAlarmsChanged }: Props) {
  const [blocks, setBlocks] = useState<ScheduleBlock[]>([]);
  const [links, setLinks] = useState<AlarmLinks>({});
  const [enabled, setEnabled] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(nowHHMM());

  // Schema van deze speaker laden zodra je van kamer wisselt.
  useEffect(() => {
    let cancelled = false;
    if (!uuid) {
      setBlocks([]);
      setLinks({});
      setEnabled(false);
      return;
    }
    (async () => {
      const s = await Preferences.get({ key: scheduleKey(uuid) });
      const l = await Preferences.get({ key: linksKey(uuid) });
      if (cancelled) return;
      const parsed = s.value ? JSON.parse(s.value) : { enabled: false, blocks: [] };
      setBlocks(parsed.blocks ?? []);
      setEnabled(!!parsed.enabled);
      setLinks(l.value ? JSON.parse(l.value) : {});
      setEditing(false);

      // Niets lokaal (nieuwe telefoon, app opnieuw geinstalleerd)? Dan is de
      // speaker de bron: schema terugbouwen uit de wekkers die erop staan.
      if ((parsed.blocks ?? []).length === 0) {
        try {
          const found = scheduleFromAlarms(await listAlarms(ip));
          if (cancelled || found.blocks.length === 0) return;
          setBlocks(found.blocks);
          setEnabled(found.enabled);
          setLinks(found.links);
          await Preferences.set({
            key: scheduleKey(uuid),
            value: JSON.stringify({ enabled: found.enabled, blocks: found.blocks })
          });
          await Preferences.set({ key: linksKey(uuid), value: JSON.stringify(found.links) });
        } catch {
          // speaker even niet bereikbaar: schema blijft leeg, geen melding nodig
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uuid, ip]);

  // "Nu speelt" bijhouden zonder de hele tab te verversen.
  useEffect(() => {
    const t = setInterval(() => setTick(nowHHMM()), 30_000);
    return () => clearInterval(t);
  }, []);

  const { alarms, errors } = useMemo(() => compileSchedule(blocks), [blocks]);
  const sorted = useMemo(() => sortBlocks(blocks), [blocks]);
  const active = useMemo(() => currentBlock(blocks, tick), [blocks, tick]);
  const activeAlarm = alarms.find((a) => a.blockId === active?.id);
  const segments = useMemo(() => stripSegments(blocks), [blocks]);

  const matchStation = (url: string) => stations.find((st) => streamKey(st.url) === streamKey(url));

  const durationOf = (blockId: string) => alarms.find((a) => a.blockId === blockId)?.duration;

  async function persist(next: ScheduleBlock[], nextEnabled: boolean, nextLinks: AlarmLinks) {
    if (!uuid) return;
    await Preferences.set({
      key: scheduleKey(uuid),
      value: JSON.stringify({ enabled: nextEnabled, blocks: next })
    });
    await Preferences.set({ key: linksKey(uuid), value: JSON.stringify(nextLinks) });
  }

  function updateBlock(id: string, patch: Partial<ScheduleBlock>) {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }

  function addBlock() {
    const ordered = sortBlocks(blocks);
    const last = ordered[ordered.length - 1];
    const start = last
      ? `${String((Math.floor(toMinutes(last.start) / 60) + 1) % 24).padStart(2, '0')}:00`
      : '07:00';
    setBlocks((prev) => [
      ...prev,
      { id: newId(), start, stationUrl: stations[0]?.url ?? null, stationName: stations[0]?.name ?? '', volume: 18 }
    ]);
  }

  async function saveAndSync() {
    if (!uuid) return;
    if (errors.length > 0) {
      onToast(errors[0]);
      return;
    }
    setBusy(true);
    try {
      const api = sonosAlarmApi(ip, uuid);
      const nextLinks = await applyPlan(api, alarms, links);
      setLinks(nextLinks);
      setEnabled(true);
      setEditing(false);
      await persist(blocks, true, nextLinks);
      onAlarmsChanged();
      onToast(`Schema actief · ${alarms.length} wekkers op ${room}`);
    } catch (e) {
      onToast(`Schema opslaan mislukt: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function toggleEnabled(next: boolean) {
    if (!uuid) return;
    setBusy(true);
    try {
      const api = sonosAlarmApi(ip, uuid);
      if (next) {
        const nextLinks = await applyPlan(api, alarms, links);
        setLinks(nextLinks);
        await persist(blocks, true, nextLinks);
      } else {
        await disableSchedule(api, links);
        await persist(blocks, false, links);
      }
      setEnabled(next);
      onAlarmsChanged();
    } catch (e) {
      onToast(`Schema ${next ? 'aanzetten' : 'uitzetten'} mislukt: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function cleanUp() {
    if (!uuid) return;
    setBusy(true);
    try {
      await removeSchedule(sonosAlarmApi(ip, uuid), links);
      setLinks({});
      setEnabled(false);
      await persist(blocks, false, {});
      onAlarmsChanged();
      onToast('Schema-wekkers verwijderd van de Sonos.');
    } catch (e) {
      onToast(`Opruimen mislukt: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  if (!uuid) return null;

  return (
    <section className={`sr-card sr-schedule${enabled && !editing ? ' on' : ''}`}>
      <div className="sr-card-head">
        <IonIcon icon={calendarOutline} color="primary" />
        <h2 className="sr-h2" style={{ flex: 1 }}>Dagschema · {room}</h2>
        {blocks.length > 0 && !editing && (
          <IonToggle
            checked={enabled}
            disabled={busy}
            onIonChange={(e) => toggleEnabled(e.detail.checked)}
          />
        )}
      </div>

      {blocks.length === 0 && (
        <>
          <div className="sr-empty" style={{ padding: '18px 8px 6px' }}>
            <IonIcon icon={calendarOutline} className="sr-empty-icon" />
            <p>Nog geen schema. Zet je dag in blokken: welke zender speelt wanneer.</p>
          </div>
          <IonButton
            fill="clear"
            size="small"
            onClick={() => {
              setBlocks(starterBlocks(stations[0]));
              setEditing(true);
            }}
          >
            + Schema maken
          </IonButton>
        </>
      )}

      {blocks.length > 0 && !editing && (
        <>
          {!enabled && (
            <p className="sr-sched-off">Schema staat uit. De wekkers blijven bewaard.</p>
          )}
          {enabled && activeAlarm && (
            <div className="sr-sched-now">
              <span className="sr-eq"><span /><span /><span /><span /></span>
              <span className="sr-sched-time">{tick}</span>
              <span className="sr-sched-nowtext">
                <b>{active?.stationName}</b>
                speelt tot {sorted[(sorted.findIndex((b) => b.id === active?.id) + 1) % sorted.length]?.start}
              </span>
            </div>
          )}
          {enabled && !activeAlarm && (
            <div className="sr-sched-now">
              <span className="sr-sched-time">{tick}</span>
              <span className="sr-sched-nowtext">
                <b>Stil</b>
                tot {sorted[(sorted.findIndex((b) => b.id === active?.id) + 1) % sorted.length]?.start}
              </span>
            </div>
          )}

          <div className="sr-strip">
            {segments.map((s) => (
              <span
                key={s.id}
                className={s.silent ? 'sr-strip-quiet' : 'sr-strip-play'}
                style={{ flex: s.minutes }}
              />
            ))}
          </div>
          <div className="sr-strip-legend">
            <span>00:00</span>
            <span>12:00</span>
            <span>24:00</span>
          </div>

          <div className="sr-sched-list">
            {sorted.map((b) => (
              <div
                key={b.id}
                className={`sr-sched-row${b.id === active?.id ? ' now' : ''}${b.stationUrl === null ? ' silent' : ''}`}
              >
                <span className="sr-sched-start">{b.start}</span>
                <span className="sr-sched-main">
                  <span className="sr-sched-name">{b.stationUrl === null ? 'Stil' : b.stationName}</span>
                  <span className="sr-sched-sub">
                    {humanDuration(durationOf(b.id) ?? computeSilentDuration(sorted, b))}
                    {b.stationUrl !== null && ` · vol ${b.volume}`}
                  </span>
                </span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <IonButton fill="outline" size="small" onClick={() => setEditing(true)} style={{ flex: 1 }}>
              Schema bewerken
            </IonButton>
            <IonButton fill="clear" size="small" color="medium" disabled={busy} onClick={cleanUp}>
              Opruimen
            </IonButton>
          </div>
        </>
      )}

      {editing && (
        <>
          <div className="sr-sched-list">
            {sorted.map((b) => (
              <div key={b.id} className={`sr-sched-edit${b.stationUrl === null ? ' silent' : ''}`}>
                <div className="sr-sched-edit-top">
                  <input
                    type="time"
                    className="sr-time"
                    value={b.start}
                    onChange={(e) => updateBlock(b.id, { start: e.target.value })}
                  />
                  <div className="sr-select-box" style={{ flex: 1 }}>
                    <IonSelect
                      value={b.stationUrl === null ? SILENT : (matchStation(b.stationUrl)?.url ?? b.stationUrl)}
                      interface="action-sheet"
                      onIonChange={(e) => {
                        const v = e.detail.value as string;
                        if (v === SILENT) updateBlock(b.id, { stationUrl: null, stationName: '' });
                        else {
                          const s = stations.find((st) => st.url === v);
                          updateBlock(b.id, { stationUrl: v, stationName: s?.name ?? '' });
                        }
                      }}
                    >
                      <IonSelectOption value={SILENT}>Stil (niets afspelen)</IonSelectOption>
                      {stations.map((s) => (
                        <IonSelectOption key={s.url} value={s.url}>
                          {s.name}
                        </IonSelectOption>
                      ))}
                    </IonSelect>
                  </div>
                  <IonButton
                    fill="clear"
                    size="small"
                    color="danger"
                    onClick={() => setBlocks((prev) => prev.filter((x) => x.id !== b.id))}
                  >
                    <IonIcon icon={trash} slot="icon-only" />
                  </IonButton>
                </div>
                {b.stationUrl !== null && (
                  <div className="sr-sched-edit-vol">
                    <span className="sr-field-label" style={{ marginBottom: 0 }}>Volume</span>
                    <IonRange
                      min={0}
                      max={100}
                      value={b.volume}
                      onIonChange={(e) => updateBlock(b.id, { volume: e.detail.value as number })}
                    />
                    <span className="sr-vol-val">{b.volume}</span>
                  </div>
                )}
              </div>
            ))}
          </div>

          {errors.length > 0 && <p className="sr-sched-error">{errors[0]}</p>}

          <IonButton fill="clear" size="small" onClick={addBlock}>
            + Blok toevoegen
          </IonButton>
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <IonButton onClick={saveAndSync} disabled={busy || errors.length > 0} style={{ flex: 1 }}>
              {enabled ? 'Opslaan' : 'Opslaan en activeren'}
            </IonButton>
            <IonButton fill="clear" color="medium" onClick={() => setEditing(false)}>
              Annuleer
            </IonButton>
          </div>
        </>
      )}
    </section>
  );
}

/** Een stil blok heeft geen alarm, dus de duur komt hier uit de buren. */
function computeSilentDuration(sorted: ScheduleBlock[], b: ScheduleBlock): string {
  const i = sorted.findIndex((x) => x.id === b.id);
  const next = sorted[(i + 1) % sorted.length];
  let mins = toMinutes(next.start) - toMinutes(b.start);
  if (mins <= 0) mins += 24 * 60;
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:00`;
}
