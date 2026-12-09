<script lang="ts">
  import type { Station } from "../lib/types";
  import StationLogo from "../components/StationLogo.svelte";
  import { countryName } from "../lib/country";
  import { stationGenres } from "../lib/logic";
  let {
    station,
    favorite,
    onplay,
    onfavorite,
    onedit,
  }: {
    station: Station;
    favorite: boolean;
    onplay: () => void;
    onfavorite: () => void;
    onedit?: () => void;
  } = $props();
  const genres = $derived(stationGenres(station));
</script>

<div class="detail">
  <StationLogo {station} size={64} />
  <h2>{station.name}</h2>
  <p class="muted">{countryName(station.countrycode, station.country)}</p>
  {#if genres.length}<div class="chips">
      {#each genres as genre}<span>{genre}</span>{/each}
    </div>{/if}
  {#if station.codec || station.bitrate}<p class="muted">
      {station.codec || "Audio"}{station.bitrate
        ? ` · ${station.bitrate} kbps`
        : ""}
    </p>{/if}
  {#if station.place}<p class="muted">{station.place}</p>{/if}
  {#if station.homepage}<button
      class="website"
      onclick={() =>
        window.open(station.homepage, "_blank", "noopener,noreferrer")}
    >
      Website <span>↗</span>
    </button>{/if}
  <div class="actions">
    <button class="primary" onclick={onplay}>Afspelen</button><button
      class="secondary"
      onclick={onfavorite}
    >
      {favorite ? "Verwijderen uit Mijn zenders" : "Toevoegen aan Mijn zenders"}
    </button>
  </div>
  {#if station.isOwn}<button class="edit" onclick={onedit}>
      Bewerken
    </button>{/if}
</div>

<style>
  .detail {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    text-align: center;
  }
  h2 {
    margin: 8px 0 0;
    font-size: 22px;
  }
  p {
    margin: 0;
  }
  .muted {
    color: var(--muted);
    font-size: 14px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin: 4px 0;
  }
  .chips span {
    padding: 6px 10px;
    border-radius: 999px;
    background: var(--raised);
    color: #c9cde0;
    font-size: 12px;
  }
  .website {
    border: 0;
    padding: 8px;
    background: transparent;
    color: var(--amber);
    cursor: pointer;
  }
  .actions {
    width: 100%;
    display: grid;
    gap: 8px;
    margin-top: 8px;
  }
  .actions button,
  .edit {
    min-height: 48px;
    border-radius: 13px;
    cursor: pointer;
  }
  .primary {
    border: 0;
    background: var(--amber);
    color: #1a1205;
    font-weight: 700;
  }
  .secondary {
    border: 1px solid var(--border);
    background: var(--raised);
  }
  .edit {
    border: 0;
    background: none;
    color: var(--amber);
  }
</style>
