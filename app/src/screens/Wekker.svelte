<script lang="ts">
  import { onMount } from "svelte";
  import { api } from "../lib/api";
  import type {
    Alarm,
    Schedule,
    ScheduleBlock,
    Station,
    CreateAlarmInput,
  } from "../lib/types";
  import { appState } from "../lib/stores.svelte";
  import Sheet from "../components/Sheet.svelte";
  import StationLogo from "../components/StationLogo.svelte";
  import WekkerSheet from "../sheets/WekkerSheet.svelte";
  import BlokSheet from "../sheets/BlokSheet.svelte";
  import Kiezer from "../sheets/Kiezer.svelte";
  import { daysToRecurrence, scheduleSegmentAt } from "../lib/logic";
  import Icon from "../components/Icon.svelte";
  import { stationColor } from "../lib/logic";
  let tab = $state<"alarms" | "schedule">("alarms"),
    alarms = $state<Alarm[]>([]),
    schedule = $state<Schedule>({ enabled: true, blocks: [] }),
    sheet = $state(""),
    editing = $state<Alarm | null>(null),
    block = $state<ScheduleBlock | null>(null),
    selectedStation = $state<Station | null>(null),
    catalog = $state<Station[]>([]),
    pickerMode = $state<"alarm" | "schedule">("alarm"),
    error = $state(""),
    now = $state(new Date());
  const speaker = $derived(
    appState.speakers.find((s) => s.ip === appState.selectedIp) ??
      appState.speakers[0],
  );
  async function refresh() {
    if (!speaker) return;
    [alarms, schedule] = await Promise.all([
      api.listAlarms(speaker.ip),
      api.getSchedule(speaker.uuid ?? "", speaker.ip),
    ]);
  }
  onMount(() => {
    void refresh();
    void api
      .search("", undefined, undefined, undefined, 0, 50)
      .then((r) => (catalog = r.stations));
    const timer = setInterval(() => (now = new Date()), 60000);
    return () => clearInterval(timer);
  });
  async function saveAlarm(input: CreateAlarmInput) {
    if (!speaker) return;
    try {
      if (editing) await api.updateAlarm(speaker.ip, editing.id, input);
      else await api.createAlarm(speaker.ip, input);
      sheet = "";
      await refresh();
    } catch (e) {
      error = String(e);
    }
  }
  async function toggleAlarm(alarm: Alarm) {
    if (!speaker) return;
    await api.setAlarmEnabled(speaker.ip, alarm, !alarm.enabled);
    await refresh();
  }
  async function removeAlarm() {
    if (!speaker || !editing) return;
    await api.deleteAlarm(speaker.ip, editing.id);
    sheet = "";
    await refresh();
  }
  async function saveSchedule() {
    if (!speaker) return;
    try {
      await api.saveSchedule(speaker.uuid ?? "", speaker.ip, schedule);
      sheet = "";
      await refresh();
      error = "";
    } catch (e) {
      error = String(e);
    }
  }
  function saveBlock(value: ScheduleBlock) {
    schedule = {
      ...schedule,
      blocks: [...schedule.blocks.filter((b) => b.id !== value.id), value].sort(
        (a, b) => a.start.localeCompare(b.start),
      ),
    };
    void saveSchedule();
  }
  function removeBlock() {
    if (!block) return;
    schedule = {
      ...schedule,
      blocks: schedule.blocks.filter((b) => b.id !== block?.id),
    };
    void saveSchedule();
  }
  const startEdit = (alarm: Alarm | null) => {
    editing = alarm;
    sheet = "alarm";
  };
  const addBlock = () => {
    block = null;
    sheet = "block";
  };
  const pick = (mode: "alarm" | "schedule") => {
    pickerMode = mode;
    sheet = "picker";
  };
  let durations = $derived(
    schedule.blocks.map((b, i) => ({
      start: toMinutes(b.start),
      end: toMinutes(
        schedule.blocks[(i + 1) % schedule.blocks.length]?.start ?? "24:00",
      ),
    })),
  );
  function toMinutes(value: string) {
    const [h, m] = value.split(":").map(Number);
    return h * 60 + m;
  }
</script>

<h1>Wekker</h1>
<div class="room">Schema voor {speaker?.room ?? "kamer"}</div>
<div class="tabs" role="tablist">
  <button
    class:active={tab === "alarms"}
    onclick={() => (tab = "alarms")}
    role="tab"
    aria-selected={tab === "alarms"}
  >
    Wekkers
  </button><button
    class:active={tab === "schedule"}
    onclick={() => (tab = "schedule")}
    role="tab"
    aria-selected={tab === "schedule"}
  >
    Dagschema
  </button>
</div>
{#if tab === "alarms"}<div class="heading">
    <h2>Wekkers</h2>
    <button class="add" onclick={() => startEdit(null)}>＋ Wekker</button>
  </div>
  {#each alarms.filter((a) => !(a.stationName ?? "").startsWith("Schema · ")) as alarm (alarm.id)}<button
      class="alarm"
      onclick={() => startEdit(alarm)}
    >
      <span class="clock">{alarm.startTime.slice(0, 5)}</span><span
        class="meta"
      >
        <b>{alarm.stationName || "Radio"}</b><small>
          {alarm.recurrence === "DAILY"
            ? "Elke dag"
            : alarm.recurrence === "WEEKDAYS"
              ? "Ma–Vr"
              : alarm.recurrence === "WEEKENDS"
                ? "Za–Zo"
                : recurrence.startsWith("ON_")
                  ? `Dagen ${recurrence.slice(3).split("").join(", ")}`
                  : "Eenmalig"} · {alarm.duration.slice(0, 5)}
        </small>
      </span><input
        aria-label="Wekker aan"
        type="checkbox"
        checked={alarm.enabled}
        onclick={(e) => e.stopPropagation()}
        onchange={() => void toggleAlarm(alarm)}
      />
    </button>{/each}{#if alarms.length === 0}<p class="muted">
      Nog geen wekkers.
    </p>{/if}
{:else}<button
    class="enable"
    aria-pressed={schedule.enabled}
    onclick={() => {
      schedule = { ...schedule, enabled: !schedule.enabled };
      void saveSchedule();
    }}
  >
    <span>
      <b>Elke dag aan</b><small>Een blok speelt tot het volgende begint</small>
    </span><i class:off={!schedule.enabled}></i>
  </button>
  <div class="timeline">
    <div class="bar">
      {#each schedule.blocks as item, i (item.id)}{@const next =
          schedule.blocks[(i + 1) % schedule.blocks.length]?.start ??
          "24:00"}{@const width = Math.max(
          1,
          (toMinutes(next) - toMinutes(item.start) + 1440) % 1440 || 1440,
        )}<button
          aria-label={`${item.start} ${item.stationName}`}
          class:silent={!item.stationUrl}
          style={`flex:${width};background:${item.stationUrl ? stationColor(item.stationName) : ""}`}
          onclick={() => {
            block = item;
            sheet = "block";
          }}
        ></button>{/each}<span
        class="now"
        style={`left:${((now.getHours() * 60 + now.getMinutes()) / 1440) * 100}%`}
      ></span>
    </div>
    <div class="ticks">
      <span>00</span><span>06</span><span>12</span><span>18</span><span>
        24
      </span>
    </div>
  </div>
  <div class="heading">
    <h2>Blokken</h2>
    <button class="add" onclick={addBlock}>＋ Blok</button>
  </div>
  {#each schedule.blocks as item, i (item.id)}{@const next =
      schedule.blocks[(i + 1) % schedule.blocks.length]?.start ??
      "24:00"}<button
      class="block"
      onclick={() => {
        block = item;
        sheet = "block";
      }}
    >
      <span class="clock">
        {item.start}<small>tot {next}</small>
      </span>{#if item.stationUrl}<StationLogo
          station={{
            id: item.id,
            name: item.stationName,
            url: item.stationUrl,
            country: "",
            countrycode: "",
            tags: "",
          }}
          size={36}
        />{:else}<span class="silentIcon" aria-label="Stilte">
          <Icon name="moon" size={17} />
        </span>{/if}<span class="meta">
        <b>{item.stationName}</b><small>
          {item.stationUrl
            ? `Volume ${item.volume}${item.stationName === "NAS-stream" ? " · eigen stream" : ""}`
            : "Er start niets"}
        </small>
      </span><span class="chevron">›</span>
    </button>{/each}{/if}
{#if error}<p role="alert" class="error">
    Schema kon niet worden opgeslagen: {error}
  </p>{/if}
{#if sheet === "alarm"}<Sheet
    title={editing ? "Wekker bewerken" : "Nieuwe wekker"}
    onclose={() => (sheet = "")}
  >
    {#key editing?.id ?? "new"}<WekkerSheet
        alarm={editing}
        speakers={appState.speakers}
        favorites={appState.myStations}
        chosenStation={selectedStation}
        onstation={(s) => (selectedStation = s)}
        onchoose={() => pick("alarm")}
        onchooseRoom={() => {}}
        onsave={saveAlarm}
        ondelete={removeAlarm}
        onclose={() => (sheet = "")}
      />{/key}
  </Sheet>{/if}
{#if sheet === "block"}<Sheet
    title={block ? `Blok ${block.start}` : "Nieuw blok"}
    onclose={() => (sheet = "")}
  >
    {#key block?.id ?? "new"}<BlokSheet
        {block}
        stations={appState.myStations}
        onchoose={() => pick("schedule")}
        onsave={saveBlock}
        ondelete={block ? removeBlock : undefined}
      />{/key}
  </Sheet>{/if}
{#if sheet === "picker"}<Sheet
    title={pickerMode === "alarm" ? "Zender voor wekker" : "Zender voor schema"}
    onclose={() => (sheet = "")}
  >
    <Kiezer
      mode={pickerMode}
      favorites={appState.myStations}
      recent={appState.recent}
      {catalog}
      value={selectedStation}
      onselect={(s) => {
        selectedStation = s;
        if (pickerMode === "schedule" && block) {
          block = {
            ...block,
            stationUrl: s?.url ?? null,
            stationName: s?.name ?? "Stil",
          };
        } else if (pickerMode === "alarm" && s) {
          editing = editing
            ? { ...editing, stationName: s.name }
            : {
                id: "",
                startTime: "07:00:00",
                duration: "01:00:00",
                recurrence: "DAILY",
                enabled: true,
                roomUUID: speaker?.uuid ?? "",
                programURI: s.url,
                programMetaData: "",
                playMode: "NORMAL",
                volume: 24,
                includeLinkedZones: false,
                stationName: s.name,
              };
        }
      }}
      onclose={() => (sheet = pickerMode === "alarm" ? "alarm" : "block")}
      onfavorite={async (station) => {
        if (appState.myStations.some((item) => item.id === station.id))
          await api.removeFavorite(station.id);
        else await api.addFavorite(station);
        appState.myStations = await api.myStations();
      }}
      favorited={(station) =>
        appState.myStations.some((item) => item.id === station.id)}
    />
  </Sheet>{/if}

<style>
  h1 {
    font-size: 24px;
    margin: 0 0 8px;
  }
  .room {
    color: var(--muted);
    font-size: 13px;
    margin-bottom: 12px;
  }
  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
  }
  .tabs button {
    min-height: 42px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--muted);
    font-weight: 600;
  }
  .tabs button.active {
    background: var(--border);
    color: var(--text);
  }
  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 16px 0 6px;
  }
  .heading h2 {
    font-size: 14px;
    color: var(--muted);
  }
  .add {
    min-height: 44px;
    background: transparent;
    color: var(--amber);
    border: 0;
    font-weight: 600;
  }
  .alarm,
  .block {
    width: 100%;
    min-height: 62px;
    display: flex;
    align-items: center;
    gap: 12px;
    background: transparent;
    border: 0;
    border-bottom: 1px solid #1d2030;
    text-align: left;
  }
  .clock {
    width: 58px;
    flex: none;
    font-size: 17px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .clock small {
    display: block;
    color: var(--dim);
    font-size: 11px;
    font-weight: 400;
  }
  .meta {
    flex: 1;
    min-width: 0;
  }
  .meta b,
  .meta small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta small {
    color: var(--muted);
    font-size: 12px;
    margin-top: 3px;
  }
  .alarm input {
    width: 22px;
    height: 22px;
    accent-color: var(--amber);
  }
  .enable {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 60px;
    background: transparent;
    border: 0;
    text-align: left;
  }
  .enable span {
    flex: 1;
  }
  .enable small {
    display: block;
    color: var(--muted);
    margin-top: 4px;
  }
  .enable i {
    width: 52px;
    height: 32px;
    border-radius: 999px;
    background: var(--amber);
    position: relative;
  }
  .enable i:after {
    content: "";
    position: absolute;
    right: 3px;
    top: 3px;
    width: 26px;
    height: 26px;
    background: #1a1205;
    border-radius: 50%;
  }
  .enable i.off {
    background: var(--border);
  }
  .enable i.off:after {
    right: auto;
    left: 3px;
    background: var(--muted);
  }
  .timeline {
    margin: 8px 0;
  }
  .bar {
    height: 28px;
    display: flex;
    gap: 2px;
    position: relative;
    border-radius: 8px;
    overflow: visible;
  }
  .bar button {
    height: 28px;
    min-width: 2px;
    background: #71452b;
    border: 0;
    padding: 0;
  }
  .bar button.silent {
    background: repeating-linear-gradient(
      135deg,
      #292d40,
      #292d40 4px,
      #171a27 4px,
      #171a27 8px
    );
  }
  .now {
    position: absolute;
    top: -4px;
    bottom: -4px;
    width: 2px;
    background: var(--text);
    pointer-events: none;
  }
  .ticks {
    display: flex;
    justify-content: space-between;
    color: var(--dim);
    font-size: 11px;
    margin-top: 6px;
  }
  .silentIcon {
    width: 36px;
    height: 36px;
    border-radius: 9px;
    background: var(--raised);
    display: grid;
    place-items: center;
  }
  .chevron {
    color: var(--dim);
    font-size: 24px;
  }
  .error {
    color: #ffd2c9;
    background: #3a201d;
    padding: 12px;
    border-radius: 12px;
  }
</style>
