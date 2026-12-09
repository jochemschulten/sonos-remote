<script lang="ts">
  let {
    label,
    value,
    onchange,
    oninteracting = () => {},
  }: {
    label: string;
    value: number;
    onchange: (n: number) => void;
    oninteracting?: (active: boolean) => void;
  } = $props();
  let localValue = $state(0);
  $effect(() => {
    if (!dragging) localValue = value;
  });
  let dragging = $state(false);
  function input(event: Event) {
    localValue = Number((event.currentTarget as HTMLInputElement).value);
    onchange(localValue);
  }
  function start() {
    dragging = true;
    oninteracting(true);
  }
  function end() {
    if (dragging) {
      dragging = false;
      oninteracting(false);
    }
  }
  function keydown(event: KeyboardEvent) {
    if (
      event.key.startsWith("Arrow") ||
      event.key === "Home" ||
      event.key === "End"
    )
      start();
  }
</script>

<label class="volume">
  <span>{label}</span><input
    type="range"
    min="0"
    max="100"
    value={localValue}
    style={`--range-fill:${localValue}%`}
    oninput={input}
    onpointerdown={start}
    onpointerup={end}
    onpointercancel={end}
    onkeydown={keydown}
    onblur={end}
  /><b>{localValue}</b>
</label>

<style>
  .volume {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--muted);
    font-size: 13px;
  }
  input[type="range"] {
    flex: 1;
    min-width: 0;
    height: 32px;
    margin: 0;
    background: transparent;
    -webkit-appearance: none;
    appearance: none;
    cursor: pointer;
  }
  input[type="range"]::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 4px;
    background: linear-gradient(
      to right,
      var(--amber) 0 var(--range-fill),
      var(--border) var(--range-fill) 100%
    );
  }
  input[type="range"]::-webkit-slider-thumb {
    width: 16px;
    height: 16px;
    margin-top: -6px;
    border: 0;
    border-radius: 50%;
    background: var(--amber);
    -webkit-appearance: none;
  }
  input[type="range"]::-moz-range-track {
    height: 4px;
    border-radius: 4px;
    background: var(--border);
  }
  input[type="range"]::-moz-range-progress {
    height: 4px;
    border-radius: 4px;
    background: var(--amber);
  }
  input[type="range"]::-moz-range-thumb {
    width: 16px;
    height: 16px;
    border: 0;
    border-radius: 50%;
    background: var(--amber);
  }
  .volume b {
    width: 24px;
    text-align: right;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }
</style>
