<script lang="ts">
  import Icon from "../components/Icon.svelte";
  import type { Station } from "../lib/types";
  import { sortPickerResults } from "../lib/logic";
  import StationLogo from "../components/StationLogo.svelte";
  import Sheet from "../components/Sheet.svelte";
  import Zender from "./Zender.svelte";
  let {
    mode,
    favorites,
    recent,
    catalog,
    value,
    onselect,
    onclose,
    onfavorite,
    favorited,
  }: {
    mode: "alarm" | "schedule";
    favorites: Station[];
    recent: Station[];
    catalog: Station[];
    value: Station | null;
    onselect: (s: Station | null) => void;
    onclose: () => void;
    onfavorite: (station: Station) => void;
    favorited: (station: Station) => boolean;
  } = $props();
  let query = $state("");
  let detailStation = $state<Station | null>(null);
  let pressTimer: number | undefined;
  let pressOrigin: { x: number; y: number } | undefined;
  let longPressed = false;
  function startPress(event: PointerEvent, station: Station) {
    if (event.button !== 0) return;
    pressOrigin = { x: event.clientX, y: event.clientY };
    longPressed = false;
    pressTimer = window.setTimeout(() => {
      longPressed = true;
      detailStation = station;
    }, 500);
  }
  function movePress(event: PointerEvent) {
    if (
      pressOrigin &&
      Math.hypot(event.clientX - pressOrigin.x, event.clientY - pressOrigin.y) >
        8 &&
      pressTimer !== undefined
    ) {
      window.clearTimeout(pressTimer);
      pressTimer = undefined;
    }
  }
  function endPress() {
    if (pressTimer !== undefined) window.clearTimeout(pressTimer);
    pressTimer = undefined;
  }
  function chooseStation(station: Station) {
    if (longPressed) {
      longPressed = false;
      return;
    }
    onselect(station);
    onclose();
  }
  let input: HTMLInputElement;
  $effect(() => {
    input?.focus();
  });
  let results = $derived(sortPickerResults(favorites, recent, catalog, query));
</script>

<label class="search">
  <span><Icon name="search" /></span><input
    bind:this={input}
    bind:value={query}
    placeholder="Zoek zender"
    type="search"
  />
</label>
{#if !query && mode === "schedule"}<button
    class="row"
    onclick={() => {
      onselect(null);
      onclose();
    }}
  >
    <span class="silence">◌</span><b>Stil</b>{#if value === null}<span
        class="check"
      >
        ✓
      </span>{/if}
  </button>{/if}
{#if !query}<h3>Mijn zenders</h3>{/if}
{#each results as station (station.id)}<div
    role="button"
    tabindex="0"
    class="row"
    onkeydown={(event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onselect(station);
        onclose();
      }
    }}
    onpointerdown={(event) => startPress(event, station)}
    onpointermove={movePress}
    onpointerup={endPress}
    onpointercancel={endPress}
    oncontextmenu={(event) => {
      event.preventDefault();
      detailStation = station;
    }}
    onclick={() => chooseStation(station)}
  >
    <StationLogo {station} size={36} /><span>
      <b>{station.name}</b>{#if station.isOwn}<small>Eigen stream</small>{/if}
    </span>{#if value?.id === station.id}<span class="check">✓</span>{/if}
    <button
      class="star"
      aria-label={favorited(station)
        ? "Verwijderen uit Mijn zenders"
        : "Toevoegen aan Mijn zenders"}
      aria-pressed={favorited(station)}
      onclick={(event) => {
        event.stopPropagation();
        onfavorite(station);
      }}
    >
      {favorited(station) ? "★" : "☆"}
    </button>
  </div>{/each}
{#if !query && recent.length}<h3>Recent</h3>
  {#each recent as station (station.id)}{#if !favorites.some((item) => item.id === station.id)}<button
        class="row"
        onclick={() => {
          onselect(station);
          onclose();
        }}
      >
        <StationLogo {station} size={42} /><b>
          {station.name}
        </b>{#if value?.id === station.id}<span class="check">✓</span>{/if}
      </button>{/if}{/each}{/if}

{#if detailStation}<Sheet title="Zender" onclose={() => (detailStation = null)}>
    <Zender
      station={detailStation}
      favorite={favorited(detailStation)}
      onplay={() => {
        onselect(detailStation!);
        onclose();
      }}
      onfavorite={() => onfavorite(detailStation!)}
    />
  </Sheet>{/if}

<style>
  .search {
    height: 50px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 14px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
  }
  .search input {
    flex: 1;
    min-width: 0;
    background: transparent;
    border: 0;
    outline: 0;
  }
  .row {
    cursor: pointer;
    width: 100%;
    min-height: 52px;
    display: flex;
    align-items: center;
    gap: 12px;
    text-align: left;
    background: transparent;
    border: 0;
    border-bottom: 1px solid #1d2030;
  }
  .row > span:nth-child(2) {
    flex: 1;
  }
  .row small {
    display: block;
    color: var(--muted);
    margin-top: 3px;
  }
  .silence {
    width: 42px;
    height: 42px;
    display: grid;
    place-items: center;
    border-radius: 11px;
    background: var(--raised);
    font-size: 22px;
    color: var(--muted);
  }
  h3 {
    font-size: 13px;
    color: var(--muted);
    margin: 18px 0 4px;
  }
  .star {
    border: 0;
    background: transparent;
    padding: 0;
    cursor: pointer;
    margin-left: auto;
    width: 36px;
    text-align: center;
    color: var(--amber);
    font-size: 22px;
    cursor: pointer;
  }
  .check {
    color: var(--amber);
    font-size: 20px;
  }
</style>
