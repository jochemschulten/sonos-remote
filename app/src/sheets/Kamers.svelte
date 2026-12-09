<script lang="ts">
  import type { Speaker } from "../lib/types";
  import Checkbox from "../components/Checkbox.svelte";
  import VolumeSlider from "../components/VolumeSlider.svelte";
  let {
    speakers,
    checked,
    volume,
    onvolume,
    ontoggle,
    onstop,
    oninteracting = () => {},
  }: {
    speakers: Speaker[];
    checked: Set<string>;
    volume: number;
    onvolume: (value: number) => void;
    ontoggle: (speaker: Speaker) => void;
    onstop: () => void;
    oninteracting?: (active: boolean) => void;
  } = $props();
</script>

<p class="muted">Vink aan waar de radio speelt</p>
<VolumeSlider
  label="Alle kamers"
  value={volume}
  onchange={onvolume}
  {oninteracting}
/>
{#each speakers as speaker (speaker.ip)}<div class="room">
    <div class="heading">
      <Checkbox
        checked={checked.has(speaker.ip)}
        label={speaker.room}
        onchange={() => ontoggle(speaker)}
      /><span><b>{speaker.room}</b><small>{speaker.modelName}</small></span>
    </div>
    {#if checked.has(speaker.ip)}<VolumeSlider
        label="Volume"
        value={volume}
        onchange={onvolume}
        {oninteracting}
      />{/if}
  </div>{/each}
<button class="secondary" onclick={onstop}>Alles stoppen</button>

<style>
  .room {
    padding: 8px 14px;
    background: #161925;
    border: 1px solid #232738;
    border-radius: 16px;
  }
  .heading {
    min-height: 50px;
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .heading span {
    display: grid;
    gap: 4px;
  }
  small {
    color: var(--muted);
  }
  .secondary {
    min-height: 48px;
    padding: 0 16px;
    border: 1px solid var(--border);
    background: var(--raised);
    border-radius: 14px;
  }
</style>
