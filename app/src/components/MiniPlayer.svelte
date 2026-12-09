<script lang="ts">
  import type { NowPlaying, Station } from "../lib/types";
  import StationLogo from "./StationLogo.svelte";
  import VolumeSlider from "./VolumeSlider.svelte";
  import Icon from "./Icon.svelte";
  let {
    playing,
    station,
    onRooms,
    onStop,
    onPlay,
    roomName,
    volume,
    onvolume,
    oninteracting = () => {},
  }: {
    playing: NowPlaying | null;
    station: Station | null;
    onRooms: () => void;
    onStop: () => void;
    onPlay: () => void;
    roomName: string;
    volume: number;
    onvolume: (value: number) => void;
    oninteracting?: (active: boolean) => void;
  } = $props();
</script>

<div class="player">
  <div class="top">
    {#if station}<StationLogo {station} size={44} />{:else}<span class="blank">
        <Icon name="music" size={24} />
      </span>{/if}
    <div class="info">
      <strong>
        {playing?.stationName ||
          playing?.title ||
          station?.name ||
          "Niets speelt"}
      </strong><span>
        {playing?.artist && playing?.title
          ? `${playing.artist} · ${playing.title}`
          : playing?.title || "Kies een zender om te beginnen"}
      </span>
    </div>
    <button
      class="play"
      onclick={playing?.state === "PLAYING" ? onStop : onPlay}
      aria-label={playing?.state === "PLAYING" ? "Stop" : "Afspelen"}
    >
      <Icon name={playing?.state === "PLAYING" ? "stop" : "play"} />
    </button>
  </div>
  <div class="bottom">
    <button onclick={onRooms}>
      <i></i><span>{roomName}</span><Icon name="chevron" size={16} />
    </button><VolumeSlider
      label="Groepsvolume"
      value={volume}
      onchange={onvolume}
      {oninteracting}
    />
  </div>
</div>

<style>
  .player {
    display: grid;
    gap: 12px;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .blank {
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    border-radius: 12px;
    background: var(--surface);
    color: var(--amber);
  }
  .info {
    min-width: 0;
    flex: 1;
    display: grid;
    gap: 4px;
  }
  .info strong,
  .info span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .info span {
    color: var(--muted);
    font-size: 13px;
  }
  .play {
    width: 42px;
    height: 42px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 50%;
    background: var(--amber);
    color: #1a1205;
  }
  .bottom {
    display: grid;
    grid-template-columns: 1fr minmax(180px, 42%);
    align-items: center;
    gap: 20px;
  }
  .bottom > button {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    background: none;
    border: 0;
    text-align: left;
  }
  .bottom > button span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bottom i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--amber);
  }
  @media (max-width: 899px) {
    .bottom {
      grid-template-columns: 1fr;
    }
    .bottom :global(.volume) {
      max-width: 100%;
    }
  }
</style>
