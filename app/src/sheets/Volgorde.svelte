<script lang="ts">
  import type { Station } from "../lib/types";
  let {
    stations,
    onmove,
    onremove,
  }: {
    stations: Station[];
    onmove: (index: number, direction: number) => void;
    onremove: (station: Station) => void;
  } = $props();
</script>

<p class="muted">Pas de volgorde van Mijn zenders aan.</p>
{#each stations as station, index (station.id)}<div class="row">
    <b>{station.name}</b>
    <div>
      <button
        disabled={index === 0}
        onclick={() => onmove(index, -1)}
        aria-label={`${station.name} omhoog`}
      >
        ↑
      </button><button
        disabled={index === stations.length - 1}
        onclick={() => onmove(index, 1)}
        aria-label={`${station.name} omlaag`}
      >
        ↓
      </button><button class="remove" onclick={() => onremove(station)}>
        Verwijderen
      </button>
    </div>
  </div>{/each}

<style>
  .row {
    min-height: 58px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-bottom: 1px solid #1d2030;
  }
  .row > div {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .row button {
    min-width: 40px;
    min-height: 40px;
    border: 0;
    border-radius: 8px;
    background: var(--raised);
  }
  .row button:disabled {
    opacity: 0.4;
  }
  .row .remove {
    width: auto;
    padding: 0 10px;
    color: #ff9a8a;
  }
</style>
