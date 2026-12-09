<script lang="ts">
  import type { Station } from "../lib/types";
  import StationLogo from "./StationLogo.svelte";
  let {
    station,
    onclick,
    action,
    favorited = false,
    playing = false,
    discoveryMeta = false,
  }: {
    station: Station;
    onclick: () => void;
    action?: () => void;
    favorited?: boolean;
    playing?: boolean;
    discoveryMeta?: boolean;
  } = $props();
  const countryName = (code: string, fallback: string) =>
    new Intl.DisplayNames(["nl"], { type: "region" }).of(code.toUpperCase()) ||
    fallback ||
    "";
  const metadata = $derived(
    discoveryMeta
      ? `${station.tags.split(" ")[0] ? station.tags.split(" ")[0][0].toUpperCase() + station.tags.split(" ")[0].slice(1) : "Radio"} · ${station.codec || "MP3"}${station.bitrate ? ` ${station.bitrate}` : " 128"} kbps`
      : `${station.tags ? `${station.tags.split(" ").slice(0, 2).join(" · ")} · ` : ""}${countryName(station.countrycode, station.country)}`,
  );
</script>

<div class="row">
  <button class="main" {onclick}>
    <StationLogo {station} size={36} />
    <span class="copy">
      <b class:active={playing}>{station.name}</b>
      <small>{metadata}</small>
    </span>
    {#if playing}<span class="bars" aria-label="Speelt nu">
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
  {#if action}<button
      class="action"
      class:favorited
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
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 56px;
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
    font-weight: 500;
  }
  .copy b.active {
    color: #ffb347;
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
    color: #9aa0b8;
    display: grid;
    place-items: center;
  }
  .action.favorited {
    color: #ffb347;
  }
  .bars {
    color: #ffb347;
  }
  .bars :global(rect) {
    fill: currentColor;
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
