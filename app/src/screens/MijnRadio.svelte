<script lang="ts">
  import type { Station } from "../lib/types";
  import StationTile from "../components/StationTile.svelte";
  import StationRow from "../components/StationRow.svelte";
  import Icon from "../components/Icon.svelte";
  let {
    stations,
    recent,
    onplay,
    ondetails,
    onadd,
    onreorder,
    playingUrl,
    favorites,
    onaddfavorite,
    onremovefavorite,
  }: {
    stations: Station[];
    recent: Station[];
    onplay: (s: Station) => void;
    ondetails: (s: Station) => void;
    onadd: () => void;
    onreorder: () => void;
    playingUrl?: string;
    favorites: Station[];
    onaddfavorite: (station: Station) => void;
    onremovefavorite: (id: string) => void;
  } = $props();
</script>

<header class="mobile-head">
  <img src="/icon.svg" alt="" /><strong>SonoRadio</strong><button
    aria-label="Instellingen"
    onclick={onreorder}
  >
    <Icon name="settings" size={22} />
  </button>
</header>
<div class="head">
  <h1>Mijn zenders</h1>
  <button onclick={onreorder}>Volgorde</button>
</div>
<div class="grid">
  {#each stations as station (station.id)}<StationTile
      {station}
      playing={station.url === playingUrl}
      onclick={() => onplay(station)}
      ondetails={() => ondetails(station)}
    />{/each}<button class="add" onclick={onadd}>
    <span>＋</span>Toevoegen
  </button>
</div>
<h2 class="recent-title">Recent</h2>
<div class="recent">
  {#each [...new Map(recent.map( (station) => [station.id, station] )).values()] as station (`recent-${station.id}`)}<StationRow
      {station}
      playing={station.url === playingUrl}
      onclick={() => onplay(station)}
      ondetails={() => ondetails(station)}
      action={() =>
        favorites.some((item) => item.id === station.id)
          ? onremovefavorite(station.id)
          : onaddfavorite(station)}
      favorited={favorites.some((item) => item.id === station.id)}
    />{/each}
</div>

<style>
  .mobile-head {
    display: none;
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  .head h1 {
    font-size: 24px;
  }
  .head button {
    border: 0;
    background: none;
    color: var(--amber);
  }
  h2 {
    font-size: 13px;
    font-weight: 600;
    color: #9aa0b8;
    margin: 8px 0 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  .add {
    min-height: 112px;
    border-radius: 16px;
    background: none;
    border: 1.5px dashed #343950;
    color: var(--muted);
    display: grid;
    place-content: center;
    gap: 6px;
  }
  .add span {
    font-size: 24px;
  }
  .recent-title {
    margin-top: 30px;
  }
  .recent {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0;
  }
  @media (min-width: 900px) {
    .recent-title {
      margin-top: 30px;
    }
    .recent {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0 24px;
    }
    .grid {
      grid-template-columns: repeat(auto-fill, 140px);
      gap: 12px;
    }
  }
  @media (max-width: 500px) {
    .mobile-head {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 44px;
      margin-bottom: 12px;
    }
    .mobile-head img {
      width: 34px;
      height: 34px;
    }
    .mobile-head strong {
      flex: 1;
      font-size: 18px;
    }
    .mobile-head button {
      width: 40px;
      height: 40px;
      border: 0;
      background: transparent;
      color: var(--muted);
      font-size: 20px;
    }
    .grid {
      gap: 8px;
    }
    .grid :global(.tile) {
      padding: 10px;
      min-height: 108px;
    }
  }
</style>
