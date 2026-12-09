<script lang="ts">
  import Icon from "../components/Icon.svelte";
  import type { ScheduleBlock, Station } from "../lib/types";
  import TimePicker from "../components/TimePicker.svelte";
  import VolumeSlider from "../components/VolumeSlider.svelte";
  let {
    block,
    stations,
    onchoose,
    onsave,
    ondelete,
  }: {
    block: ScheduleBlock | null;
    stations: Station[];
    onchoose: () => void;
    onsave: (b: ScheduleBlock) => void;
    ondelete?: () => void;
  } = $props();
  let start = $state("07:00"),
    station = $state<Station | null>(null),
    volume = $state(24);
  $effect(() => {
    start = block?.start ?? "07:00";
    station = stations.find((s) => s.url === block?.stationUrl) ?? null;
    volume = block?.volume ?? 24;
  });
  function save() {
    onsave({
      id: block?.id ?? `block-${Date.now()}`,
      start,
      stationUrl: station?.url ?? null,
      stationName: station?.name ?? "Stil",
      volume,
    });
  }
</script>

<label class="field">
  Begintijd <TimePicker value={start} onchange={(v) => (start = v)} />
</label>
<div class="field">
  Zender<button class="select" onclick={onchoose}>
    {station?.name ?? "Stil"}　<Icon name="search" />
  </button>
</div>
<label class="field">
  Volume <VolumeSlider
    label="Volume"
    value={volume}
    onchange={(v) => (volume = v)}
  />
</label>
<div class="actions">
  {#if ondelete}<button class="delete" onclick={ondelete}>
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
  .select {
    min-height: 54px;
    padding: 0 14px;
    text-align: left;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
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
