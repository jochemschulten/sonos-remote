<script lang="ts">
  import Icon from "../components/Icon.svelte";
  import { daysToRecurrence } from "../lib/logic";
  import type { Alarm, Station, CreateAlarmInput, Speaker } from "../lib/types";
  import TimePicker from "../components/TimePicker.svelte";
  import VolumeSlider from "../components/VolumeSlider.svelte";
  let {
    alarm,
    speakers,
    favorites,
    chosenStation,
    onstation,
    onchoose,
    onchooseRoom,
    onsave,
    ondelete,
    onclose,
  }: {
    alarm: Alarm | null;
    speakers: Speaker[];
    favorites: Station[];
    chosenStation: Station | null;
    onstation: (station: Station) => void;
    onchoose: () => void;
    onchooseRoom: () => void;
    onsave: (input: CreateAlarmInput) => void;
    ondelete: () => void;
    onclose: () => void;
  } = $props();
  let time = $state("07:00"),
    volume = $state(24),
    duration = $state("01:00:00"),
    recurrence = $state("DAILY"),
    enabled = $state(true),
    days = $state<number[]>([]),
    station = $state<Station | null>(null),
    room = $state<Speaker | undefined>(undefined);
  $effect(() => {
    time = alarm?.startTime.slice(0, 5) ?? "07:00";
    volume = alarm?.volume ?? 24;
    duration = alarm?.duration ?? "01:00:00";
    recurrence = alarm?.recurrence ?? "DAILY";
    enabled = alarm?.enabled ?? true;
    days =
      alarm?.recurrence === "WEEKDAYS"
        ? [1, 2, 3, 4, 5]
        : alarm?.recurrence === "WEEKENDS"
          ? [0, 6]
          : alarm?.recurrence === "DAILY"
            ? [0, 1, 2, 3, 4, 5, 6]
            : alarm?.recurrence?.startsWith("ON_")
              ? [...alarm.recurrence.slice(3)].map(Number)
              : [];
    station = chosenStation ?? favorites[0] ?? null;
    room = speakers.find((s) => s.uuid === alarm?.roomUUID) ?? speakers[0];
  });
  function toggleDay(day: number) {
    days = days.includes(day) ? days.filter((d) => d !== day) : [...days, day];
    recurrence = daysToRecurrence(days);
  }
  function save() {
    if (!room || !station) return;
    onsave({
      startTime: `${time}:00`,
      duration,
      recurrence,
      enabled,
      roomUUID: room.uuid ?? "",
      streamUrl: (chosenStation ?? station).url,
      stationName: (chosenStation ?? station).name,
      volume,
    });
  }
</script>

<label class="field">
  Tijd <TimePicker value={time} onchange={(v) => (time = v)} />
</label>
<div class="field">
  <span>Zender</span><button class="select" onclick={onchoose}>
    {chosenStation?.name ?? station?.name ?? "Kies een zender"}　<Icon
      name="search"
    />
  </button>
</div>
<div class="field">
  <span>Dagen</span>
  <div class="days">
    {#each ["Zo", "Ma", "Di", "Wo", "Do", "Vr", "Za"] as day, i}<button
        class:active={days.includes(i)}
        onclick={() => toggleDay(i)}
      >
        {day}
      </button>{/each}
  </div>
</div>
<label class="field">
  Stopt na<select bind:value={duration}>
    <option value="00:30:00">30 min</option><option value="01:00:00">
      1 uur
    </option><option value="02:00:00">2 uur</option><option value="24:00:00">
      Nooit
    </option>
  </select>
</label><label class="field">
  Volume <VolumeSlider
    label="Volume"
    value={volume}
    onchange={(v) => (volume = v)}
  />
</label>
<div class="field">
  <span>Kamer</span><select
    value={room?.ip}
    onchange={(event) =>
      (room = speakers.find((s) => s.ip === event.currentTarget.value) ?? room)}
  >
    {#each speakers as speaker (speaker.ip)}<option value={speaker.ip}>
        {speaker.room}
      </option>{/each}
  </select>
</div>
<label class="enabled">
  <input type="checkbox" bind:checked={enabled} /> Ingeschakeld
</label>
<div class="actions">
  {#if alarm}<button class="delete" onclick={ondelete}>
      Verwijderen
    </button>{/if}<button class="save" onclick={save}>Opslaan</button>
</div>

<style>
  .field {
    display: grid;
    gap: 7px;
    color: var(--muted);
    font-size: 13px;
    font-weight: 600;
  }
  .field select,
  .select {
    min-height: 50px;
    padding: 0 14px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    color: var(--text);
    text-align: left;
  }
  .days {
    display: flex;
    justify-content: space-between;
    gap: 5px;
  }
  .days button {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--muted);
  }
  .days button.active {
    background: var(--amber);
    color: #1a1205;
  }
  .enabled {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 44px;
  }
  .enabled input {
    accent-color: var(--amber);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
  }
  .actions button {
    min-height: 48px;
    padding: 0 20px;
    border-radius: 999px;
  }
  .save {
    background: var(--amber);
    color: #1a1205;
    border: 0;
    font-weight: 700;
  }
  .delete {
    background: transparent;
    border: 1px solid #704238;
    color: #ffc5b8;
  }
</style>
