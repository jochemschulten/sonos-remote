<script lang="ts">
  import { stepTime } from "../lib/logic";
  let {
    value,
    onchange,
    label = "Tijd",
  }: {
    value: string;
    onchange: (value: string) => void;
    label?: string;
  } = $props();
  let hour = $derived(Number(value.slice(0, 2)) || 0),
    minute = $derived(Number(value.slice(3, 5)) || 0);
  function update(part: "hour" | "minute", direction: number) {
    const next = stepTime(hour, minute, part, direction);
    onchange(
      `${String(next.hour).padStart(2, "0")}:${String(next.minute).padStart(2, "0")}`,
    );
  }
  function key(event: KeyboardEvent, part: "hour" | "minute") {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      update(part, event.key === "ArrowUp" ? 1 : -1);
    }
  }
</script>

<div class="picker" aria-label={label}>
  <div class="part">
    <button
      aria-label="Uur eerder"
      onclick={() => update("hour", -1)}
      onkeydown={(e) => key(e, "hour")}
    >
      {String((hour + 23) % 24).padStart(2, "0")}
    </button><span>{String(hour).padStart(2, "0")}</span><button
      aria-label="Uur later"
      onclick={() => update("hour", 1)}
      onkeydown={(e) => key(e, "hour")}
    >
      {String((hour + 1) % 24).padStart(2, "0")}
    </button>
  </div>
  <b>:</b>
  <div class="part">
    <button
      aria-label="Minuten eerder"
      onclick={() => update("minute", -1)}
      onkeydown={(e) => key(e, "minute")}
    >
      {String((minute + 55) % 60).padStart(2, "0")}
    </button><span>{String(minute).padStart(2, "0")}</span><button
      aria-label="Minuten later"
      onclick={() => update("minute", 1)}
      onkeydown={(e) => key(e, "minute")}
    >
      {String((minute + 5) % 60).padStart(2, "0")}
    </button>
  </div>
</div>

<style>
  .picker {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 6px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
  }
  .part {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .part button {
    width: 72px;
    height: 36px;
    border: 0;
    background: transparent;
    color: var(--dim);
    font-variant-numeric: tabular-nums;
  }
  .part span {
    width: 72px;
    height: 48px;
    display: grid;
    place-items: center;
    background: var(--border);
    border-radius: 12px;
    font-size: 28px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .picker > b {
    font-size: 28px;
    color: var(--muted);
  }
</style>
