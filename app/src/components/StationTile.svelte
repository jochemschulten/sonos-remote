<script lang="ts">
  import type { Station } from "../lib/types";
  import { api } from "../lib/api";
  import StationLogo from "./StationLogo.svelte";
  import { mixColor, stationColor } from "../lib/logic";
  let {
    station,
    onclick,
    playing = false,
  }: { station: Station; onclick: () => void; playing?: boolean } = $props();
  let logoResult = $state<string | undefined>();
  $effect(() => {
    let active = true;
    api.logo(station.url).then((result) => {
      if (active && result?.color) logoResult = result.color;
    });
    return () => {
      active = false;
    };
  });
  let logoColor = $derived(logoResult || stationColor(station.name));
  let tint = $derived(mixColor(logoColor, "#161925", 0.16));
  let ring = $derived(mixColor(logoColor, "#161925", 0.3));
</script>

<button
  class:playing
  class="tile"
  style={`--tile-bg:${tint};--tile-ring:${ring}`}
  {onclick}
>
  <StationLogo {station} /><span class="title">
    {station.name}
  </span>{#if station.isOwn}<small>Eigen stream</small>{/if}{#if playing}<span
      class="bars"
      aria-label="Speelt nu"
    >
      <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">
        <rect x="0" y="6" width="3" height="8" rx="1" /><rect
          x="6.5"
          y="1"
          width="3"
          height="13"
          rx="1"
        /><rect x="13" y="4" width="3" height="10" rx="1" />
      </svg>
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
    border: 1.5px solid var(--tile-ring);
    border-radius: 16px;
  }
  .tile.playing {
    border-color: #ffb347;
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
  }
  .bars :global(rect) {
    fill: #ffb347;
  }
  @media (prefers-reduced-motion: no-preference) {
    .bars {
      animation: equalize 700ms ease-in-out infinite alternate;
    }
    @keyframes equalize {
      to {
        transform: scaleY(0.65);
      }
    }
  }
</style>
