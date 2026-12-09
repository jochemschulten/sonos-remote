<script lang="ts">
  import type { Station } from "../lib/types";
  import { api } from "../lib/api";
  import StationLogo from "./StationLogo.svelte";
  import { tintColor } from "../lib/logic";
  let {
    station,
    onclick,
    playing = false,
  }: { station: Station; onclick: () => void; playing?: boolean } = $props();
  let logoColor = $state("#7654a8");
  $effect(() => {
    let active = true;
    api.logo(station.url).then((result) => {
      if (active && result?.color) logoColor = result.color;
    });
    return () => {
      active = false;
    };
  });
  let tint = $derived(tintColor(logoColor));
</script>

<button class:playing class="tile" style={`--tile-bg:${tint}`} {onclick}>
  <StationLogo {station} /><span class="title">
    {station.name}
  </span>{#if station.isOwn}<small>Eigen stream</small>{/if}{#if playing}<span
      class="bars"
      aria-label="Speelt nu"
    >
      ▮ ▮ ▮
    </span>{/if}
</button>

<style>
  .tile {
    position: relative;
    min-height: 112px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: space-between;
    text-align: left;
    background: var(--tile-bg);
    border: 1px solid var(--border);
    border-radius: 16px;
  }
  .tile.playing {
    border-color: var(--amber);
    box-shadow: 0 0 0 1px var(--amber);
  }
  .title {
    font-size: 14px;
    font-weight: 600;
    line-height: 1.25;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .tile small {
    color: var(--muted);
    font-size: 11px;
  }
  .bars {
    position: absolute;
    right: 14px;
    top: 17px;
    color: var(--amber);
    font-size: 11px;
    letter-spacing: 2px;
  }
</style>
