<script lang="ts">
  import Icon from "../components/Icon.svelte";
  import { countryName } from "../lib/country";
  import type { Station, CatalogCountry, CatalogTag } from "../lib/types";
  import { api } from "../lib/api";
  import StationRow from "../components/StationRow.svelte";
  let {
    stations,
    query,
    onquery,
    onplay,
    ondetails,
    onadd,
    onremove,
    favorites = [],
    playingUrl,
  }: {
    stations: Station[];
    query: string;
    onquery: (q: string) => void;
    onplay: (s: Station) => void;
    ondetails: (s: Station) => void;
    onadd: (s: Station) => void;
    onremove: (id: string) => void;
    favorites?: Station[];
    playingUrl?: string;
  } = $props();
  let openFilter = $state("");
  let filterQuery = $state("");
  let countries = $state<CatalogCountry[]>([]),
    tags = $state<CatalogTag[]>([]),
    country = $state(
      typeof localStorage === "undefined"
        ? ""
        : localStorage.getItem("sonoradio-country") || "",
    ),
    tag = $state(""),
    sort = $state("clickcount"),
    offset = $state(0),
    more = $state(false),
    loading = $state(false),
    catalogReady = $state(false),
    timer = 0;
  $effect(() => {
    api.countries().then(
      (v) =>
        (countries = v
          .map((item) => ({ ...item, code: item.code.toUpperCase() }))
          .filter((item) => item.code)
          .map((item) => ({
            ...item,
            name: countryName(item.code, item.name),
          }))
          .sort((a, b) => a.name.localeCompare(b.name, "nl"))),
    );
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
  function chooseCountry(value: string) {
    country = value;
    localStorage.setItem("sonoradio-country", value);
    void search();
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
  <button
    class="pill"
    class:chosen={!!country}
    onclick={() => {
      openFilter = openFilter === "country" ? "" : "country";
      filterQuery = "";
    }}
  >
    {country
      ? countries.find((item) => item.code === country)?.name || "Land"
      : "Alle landen"}<Icon name="chevron" size={14} />
  </button>
  <button
    class="pill"
    class:chosen={!!tag}
    onclick={() => {
      openFilter = openFilter === "tag" ? "" : "tag";
      filterQuery = "";
    }}
  >
    {tag || "Alle genres"}<Icon name="chevron" size={14} />
  </button>
  <button
    class="pill"
    onclick={() => {
      openFilter = openFilter === "sort" ? "" : "sort";
      filterQuery = "";
    }}
  >
    {sort === "clickcount"
      ? "Populair"
      : sort === "name"
        ? "A-Z"
        : "Meest gestemd"}<Icon name="chevron" size={14} />
  </button>
</div>
{#if openFilter}<div class="filter-menu">
    {#if openFilter !== "sort"}<input
        class="filter-search"
        type="search"
        bind:value={filterQuery}
        placeholder="Zoeken…"
      />{/if}
    {#if openFilter === "country"}
      <button
        onclick={() => {
          chooseCountry("");
          openFilter = "";
        }}
      >
        Alle landen {#if !country}<span>✓</span>{/if}
      </button>
      {#each countries.filter((item) => item.name
          .toLocaleLowerCase("nl")
          .includes(filterQuery.toLocaleLowerCase("nl"))) as item (item.code)}<button
          onclick={() => {
            chooseCountry(item.code);
            openFilter = "";
          }}
        >
          {item.name}{#if country === item.code}<span>✓</span>{/if}
        </button>{/each}
    {:else if openFilter === "tag"}
      <button
        onclick={() => {
          tag = "";
          void search();
          openFilter = "";
        }}
      >
        Alle genres {#if !tag}<span>✓</span>{/if}
      </button>
      {#each tags.filter((item) => item.name
          .toLocaleLowerCase("nl")
          .includes(filterQuery.toLocaleLowerCase("nl"))) as item (item.name)}<button
          onclick={() => {
            tag = item.name;
            void search();
            openFilter = "";
          }}
        >
          {item.name}{#if tag === item.name}<span>✓</span>{/if}
        </button>{/each}
    {:else}
      {#each [{ value: "clickcount", label: "Populair" }, { value: "votes", label: "Meest gestemd" }, { value: "name", label: "A-Z" }] as item}<button
          onclick={() => {
            sort = item.value;
            void search();
            openFilter = "";
          }}
        >
          {item.label}{#if sort === item.value}<span>✓</span>{/if}
        </button>{/each}
    {/if}
  </div>{/if}
<h2 class="results-title">
  {country
    ? `Populair in ${countries.find((item) => item.code === country)?.name || "dit land"}`
    : "Populair wereldwijd"}
</h2>
{#if !catalogReady}<p class="notice">
    Catalogus wordt geladen · zoeken werkt alvast
  </p>{/if}
<div class="results" onscroll={nearEnd}>
  {#each stations as station (station.id)}<StationRow
      {station}
      playing={station.url === playingUrl}
      discoveryMeta={true}
      favorited={favorites.some((s) => s.id === station.id)}
      onclick={() => onplay(station)}
      ondetails={() => ondetails(station)}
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
  .filters .pill {
    cursor: pointer;
  }
  .pill :global(svg) {
    margin-left: 6px;
    flex: none;
  }
  .pill.chosen {
    border-color: var(--amber);
    background: #2a2114;
    color: #ffc978;
  }
  .filter-menu {
    position: relative;
    z-index: 4;
    max-height: 310px;
    overflow: auto;
    margin-top: -6px;
    padding: 8px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 14px;
    box-shadow: 0 12px 32px #0008;
  }
  .filter-menu button {
    width: 100%;
    min-height: 40px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0 10px;
    text-align: left;
    border: 0;
    border-radius: 8px;
    background: transparent;
    cursor: pointer;
  }
  .filter-menu button:hover {
    background: var(--raised);
  }
  .filter-menu button span {
    color: var(--amber);
  }
  .filter-search {
    width: 100%;
    height: 40px;
    box-sizing: border-box;
    margin-bottom: 6px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--surface);
    color: var(--text);
  }
  .pill {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    padding: 0 13px;
    border: 1px solid #2a2e40;
    border-radius: 999px;
    background: #171a27;
    font-size: 13px;
    white-space: nowrap;
  }
  .results-title {
    margin: 18px 0 4px;
    font-size: 13px;
    color: #9aa0b8;
    font-weight: 600;
  }
  .notice {
    color: var(--muted);
    font-size: 13px;
  }
  @media (min-width: 900px) {
    .search {
      display: none;
    }
  }
  .filters {
    position: relative;
  }
  .filter-menu {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    width: 300px;
    max-height: 360px;
    box-sizing: border-box;
    margin: 0;
  }
  .results {
    overflow: visible;
  }
</style>
