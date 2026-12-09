<script lang="ts">
  import type { Station } from "../lib/types";
  import StationLogo from "./StationLogo.svelte";
  let {
    station,
    onclick,
    action,
    favorited = false,
    playing = false,
  }: {
    station: Station;
    onclick: () => void;
    action?: () => void;
    favorited?: boolean;
    playing?: boolean;
  } = $props();
</script>

<div class:playing class="row">
  <button class="main" {onclick}>
    <StationLogo {station} size={42} /><span class="copy">
      <b>{station.name}</b><small>
        {station.place ?? station.country}{station.tags
          ? ` · ${station.tags.split(" ").slice(0, 2).join(" ")}`
          : ""}
      </small>
    </span>{#if playing}<span class="bars" aria-label="Speelt nu">
        ▮ ▮ ▮
      </span>{/if}
  </button>{#if action}<button
      class="action"
      onclick={action}
      aria-label={`${station.name} ${favorited ? "uit Mijn zenders verwijderen" : "aan Mijn zenders toevoegen"}`}
      aria-pressed={favorited}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill={favorited ? "currentColor" : "none"}
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path
          d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.75 1-5.8L3.5 9.7l5.9-.9z"
        />
      </svg>
    </button>{/if}
</div>

<style>
  .row.playing {
    box-shadow: inset 3px 0 var(--amber);
  }
  .bars {
    position: absolute;
    right: 10px;
    top: 8px;
    color: var(--amber);
    font-size: 10px;
    letter-spacing: 1px;
  }
  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 62px;
    border-bottom: 1px solid #1d2030;
  }
  .main {
    display: flex;
    align-items: center;
    gap: 12px;
    flex: 1;
    min-width: 0;
    min-height: 56px;
    text-align: left;
    background: none;
    border: 0;
  }
  .copy {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }
  .copy b,
  .copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .copy b {
    font-size: 15px;
    font-weight: 600;
  }
  .copy small {
    font-size: 12px;
    color: var(--muted);
  }
  .action {
    width: 44px;
    height: 44px;
    border: 0;
    background: none;
    color: var(--amber);
    display: grid;
    place-items: center;
  }
</style>
