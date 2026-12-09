<script lang="ts">
  let {
    checked,
    onchange,
    label = "",
    disabled = false,
  }: {
    checked: boolean;
    onchange: () => void;
    label?: string;
    disabled?: boolean;
  } = $props();
</script>

<label class="control" aria-label={label || undefined}>
  <input type="checkbox" {checked} {onchange} {disabled} />
  <span class="box" aria-hidden="true">
    {#if checked}<svg viewBox="0 0 16 16">
        <path d="m3 8 3.2 3.2L13 4.5" />
      </svg>{/if}
  </span>
</label>

<style>
  .control {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    flex: none;
    cursor: pointer;
  }
  input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  .box {
    width: 18px;
    height: 18px;
    display: grid;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--surface);
  }
  input:checked + .box {
    border-color: var(--amber);
    background: var(--amber);
    color: #1a1205;
  }
  svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  input:focus-visible + .box {
    outline: 2px solid var(--amber);
    outline-offset: 2px;
  }
</style>
