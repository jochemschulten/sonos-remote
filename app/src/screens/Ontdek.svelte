<script lang="ts">
  import Icon from "../components/Icon.svelte";
  import type { Station, CatalogCountry, CatalogTag } from "../lib/types";
  import { api } from "../lib/api";
  import StationRow from "../components/StationRow.svelte";
  let {
    stations,
    query,
    onquery,
    onplay,
    onadd,
    onremove,
    favorites = [],
    playingUrl,
  }: {
    stations: Station[];
    query: string;
    onquery: (q: string) => void;
    onplay: (s: Station) => void;
    onadd: (s: Station) => void;
    onremove: (id: string) => void;
    favorites?: Station[];
    playingUrl?: string;
  } = $props();
  let countries = $state<CatalogCountry[]>([]),
    tags = $state<CatalogTag[]>([]),
    country = $state("NL"),
    tag = $state(""),
    sort = $state("clickcount"),
    offset = $state(0),
    more = $state(false),
    loading = $state(false),
    catalogReady = $state(false),
    timer = 0;
  $effect(() => {
    api.countries().then((v) => (countries = v));
    api.tags().then((v) => (tags = v));
    api.catalogStatus().then((v) => (catalogReady = v.ready));
  });
  async function search(reset = true) {
    if (loading) return;
    loading = true;
    if (reset) offset = 0;
    try {
      const result = await api.search(
        query,
        country || undefined,
        tag || undefined,
        sort,
        offset,
        50,
      );
      stations = reset
        ? result.stations
        : [
            ...new Map(
              [...stations, ...result.stations].map((station) => [
                station.id,
                station,
              ]),
            ).values(),
          ];
      offset += result.stations.length;
      more = result.more;
    } catch {
    } finally {
      loading = false;
    }
  }
  function debounce() {
    clearTimeout(timer);
    timer = window.setTimeout(() => void search(), 150);
  }
  function nearEnd(event: Event) {
    const el = event.currentTarget as HTMLElement;
    if (
      el.scrollTop + el.clientHeight >= el.scrollHeight - 240 &&
      more &&
      !loading
    )
      void search(false);
  }
</script>

<h1>Ontdek</h1>
<label class="search">
  <span><Icon name="search" /></span><input
    type="search"
    value={query}
    oninput={(e) => {
      onquery(e.currentTarget.value);
      debounce();
    }}
    placeholder="Zoek zender, genre of plaats"
  />
</label>
<div class="filters">
  <select aria-label="Land" bind:value={country} onchange={() => void search()}>
    {#each countries as item (item.code)}<option value={item.code}>
        {item.name}
      </option>{/each}
  </select><select
    aria-label="Genre"
    bind:value={tag}
    onchange={() => void search()}
  >
    <option value="">Alle genres</option>{#each tags as item (item.name)}<option
        value={item.name}
      >
        {item.name}
      </option>{/each}
  </select><select
    aria-label="Sortering"
    bind:value={sort}
    onchange={() => void search()}
  >
    <option value="clickcount">Populair</option><option value="name">
      Naam
    </option><option value="votes">Stemmen</option>
  </select>
</div>
{#if !catalogReady}<p class="notice">
    Catalogus wordt geladen · zoeken werkt alvast
  </p>{/if}
<div class="results" onscroll={nearEnd}>
  {#each stations as station (station.id)}<StationRow
      {station}
      playing={station.url === playingUrl}
      favorited={favorites.some((s) => s.id === station.id)}
      onclick={() => onplay(station)}
      action={() => {
        if (favorites.some((s) => s.id === station.id)) onremove(station.id);
        else onadd(station);
      }}
    />{/each}{#if loading}<p class="muted">
      Laden…
    </p>{:else if !stations.length}<p class="muted">
      Geen zenders gevonden.
    </p>{/if}
</div>

<style>
  h1 {
    font-size: 24px;
  }
  .search {
    max-width: 620px;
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
  .filters {
    display: flex;
    gap: 8px;
    overflow: auto;
    margin: 12px 0;
  }
  .filters select {
    min-height: 44px;
    padding: 0 14px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 999px;
  }
  .notice {
    color: var(--muted);
    font-size: 13px;
  }
  .results {
    max-height: calc(100dvh - 300px);
    overflow: auto;
  }
</style>
