<script lang="ts">
  import type { Station } from "../lib/types";
  import { api } from "../lib/api";
  import StationLogo from "./StationLogo.svelte";
  import { mixColor, stationColor } from "../lib/logic";
  let {
    station,
    onclick,
    ondetails,
    playing = false,
  }: {
    station: Station;
    onclick: () => void;
    ondetails?: () => void;
    playing?: boolean;
  } = $props();
  let logoResult = $state<string | undefined>();
  let pressTimer: number | undefined;
  let pressOrigin: { x: number; y: number } | undefined;
  let longPressed = false;
  function clearPress() {
    if (pressTimer !== undefined) window.clearTimeout(pressTimer);
    pressTimer = undefined;
  }
  function startPress(event: PointerEvent) {
    if (!ondetails || event.button !== 0) return;
    pressOrigin = { x: event.clientX, y: event.clientY };
    longPressed = false;
    pressTimer = window.setTimeout(() => {
      longPressed = true;
      ondetails();
    }, 500);
  }
  function movePress(event: PointerEvent) {
    if (
      pressOrigin &&
      Math.hypot(event.clientX - pressOrigin.x, event.clientY - pressOrigin.y) >
        8
    )
      clearPress();
  }
  function activate() {
    if (longPressed) {
      longPressed = false;
      return;
    }
    onclick();
  }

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

<div
  role="button"
  tabindex="0"
  onkeydown={(event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onclick();
    }
  }}
  onpointerdown={startPress}
  onpointermove={movePress}
  onpointerup={clearPress}
  onpointercancel={clearPress}
  oncontextmenu={(event) => {
    if (ondetails) {
      event.preventDefault();
      ondetails();
    }
  }}
  class:playing
  class="tile"
  style={`--tile-bg:${tint};--tile-ring:${ring}`}
  onclick={activate}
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
  {#if ondetails}<button
      class="more"
      aria-label={`Details van ${station.name}`}
      onclick={(event) => {
        event.stopPropagation();
        ondetails();
      }}
    >
      …
    </button>{/if}
</div>

<style>
  .tile {
    position: relative;
    cursor: pointer;
    user-select: none;
    -webkit-touch-callout: none;
    touch-action: pan-y;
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
  .more {
    position: absolute;
    right: 6px;
    bottom: 6px;
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: 50%;
    background: #11131dcc;
    cursor: pointer;
    display: none;
  }
  .tile:hover .more,
  .more:focus-visible {
    display: block;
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
