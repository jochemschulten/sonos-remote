<script lang="ts">
  import Icon from "../components/Icon.svelte";
  import type { Station } from "../lib/types";
  import { sortPickerResults } from "../lib/logic";
  import StationLogo from "../components/StationLogo.svelte";
  let {
    mode,
    favorites,
    recent,
    catalog,
    value,
    onselect,
    onclose,
  }: {
    mode: "alarm" | "schedule";
    favorites: Station[];
    recent: Station[];
    catalog: Station[];
    value: Station | null;
    onselect: (s: Station | null) => void;
    onclose: () => void;
  } = $props();
  let query = $state("");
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
{#each results as station (station.id)}<button
    class="row"
    onclick={() => {
      onselect(station);
      onclose();
    }}
  >
    <StationLogo {station} size={42} /><span>
      <b>{station.name}</b>{#if station.isOwn}<small>Eigen stream</small>{/if}
    </span>{#if value?.id === station.id}<span class="check">✓</span>{/if}
  </button>{/each}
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
    width: 100%;
    min-height: 60px;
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
  .check {
    color: var(--amber);
    font-size: 20px;
  }
</style>
