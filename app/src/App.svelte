<script lang="ts">
  import { onMount } from "svelte";
  import { api, onEvent } from "./lib/api";
  import type { Speaker, Station } from "./lib/types";
  import { appState } from "./lib/stores.svelte";
  import { isMobileWidth } from "./lib/logic";
  import { groupForSpeaker, startPlayerPolling } from "./lib/player.svelte";
  import MijnRadio from "./screens/MijnRadio.svelte";
  import Ontdek from "./screens/Ontdek.svelte";
  import Wekker from "./screens/Wekker.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import TabBar from "./components/TabBar.svelte";
  import MiniPlayer from "./components/MiniPlayer.svelte";
  import Sheet from "./components/Sheet.svelte";
  import Icon from "./components/Icon.svelte";
  import Kamers from "./sheets/Kamers.svelte";
  import Toevoegen from "./sheets/Toevoegen.svelte";
  import Volgorde from "./sheets/Volgorde.svelte";
  import Zender from "./sheets/Zender.svelte";

  let active = $state("radio");
  let mobile = $state(
    typeof window !== "undefined" && isMobileWidth(window.innerWidth),
  );
  let sheet = $state("");
  let detailStation = $state<Station | null>(null);
  function showStation(station: Station) {
    detailStation = station;
    sheet = "station";
  }
  let query = $state("");
  let catalog = $state<Station[]>([]);
  let playError = $state("");
  let editStreamId = $state<string | null>(null);
  let streamUrl = $state("");
  let streamName = $state("");
  let streamMessage = $state("");
  let streamCodec = $state("");
  let streamBitrate = $state<number | undefined>();
  let volume = $state(0);
  let volumeInteracting = $state(false);
  let volumeTimer: number | undefined;
  let searchTimer: number | undefined;
  let desktopSearch = $state<HTMLInputElement>();
  const selected = $derived(
    appState.speakers.find((speaker) => speaker.ip === appState.selectedIp) ??
      appState.speakers[0],
  );
  const matchedStation = $derived(
    appState.myStations.find(
      (station) => station.url === appState.nowPlaying?.uri,
    ) ??
      appState.recent.find(
        (station) => station.url === appState.nowPlaying?.uri,
      ) ??
      appState.myStations.find(
        (station) => station.name === appState.nowPlaying?.stationName,
      ) ??
      appState.recent.find(
        (station) => station.name === appState.nowPlaying?.stationName,
      ) ??
      null,
  );
  const current = $derived(
    matchedStation ??
      (appState.nowPlaying?.stationName || appState.nowPlaying?.title
        ? {
            id: "now-playing",
            name:
              appState.nowPlaying.stationName ||
              appState.nowPlaying.title ||
              "Radio",
            url: appState.nowPlaying.uri || "",
            country: "",
            countrycode: "",
            tags: "",
          }
        : null),
  );
  const playing = $derived(appState.nowPlaying?.state === "PLAYING");
  const roomName = $derived(
    [
      ...appState.speakers.filter((speaker) =>
        appState.checkedIps.has(speaker.ip),
      ),
    ]
      .map((speaker) => speaker.room)
      .join(" + ") ||
      selected?.room ||
      "Kamers",
  );

  async function loadLibrary() {
    [appState.myStations, appState.recent, appState.catalog] =
      await Promise.all([api.myStations(), api.recent(), api.catalogStatus()]);
  }
  async function discover() {
    appState.discovering = true;
    try {
      appState.speakers = await api.discover();
      if (!appState.selectedIp)
        appState.selectedIp = appState.speakers[0]?.ip || "";
      appState.groups = await api.groups(appState.selectedIp);
      updateSelectedGroup();
    } finally {
      appState.discovering = false;
    }
  }
  function updateSelectedGroup() {
    if (!selected) return;
    const group = groupForSpeaker(appState.groups, selected.ip);
    appState.checkedIps = new Set(
      group?.members.map((member) => member.ip) ?? [selected.ip],
    );
  }
  async function loadStations(value = query) {
    const result = await api.search(
      value,
      undefined,
      undefined,
      undefined,
      0,
      60,
    );
    catalog = result.stations;
  }
  async function play(station: Station) {
    if (!selected) return;
    playError = "";
    try {
      await api.playStation(selected.ip, station.url, station.name, station.id);
      appState.nowPlaying = {
        state: "PLAYING",
        stationName: station.name,
        uri: station.url,
      };
      appState.recent = await api.recent();
    } catch (error) {
      playError = String(error);
      appState.nowPlaying = { state: "ERROR", stationName: station.name };
    }
  }
  async function toggleRoom(speaker: Speaker) {
    if (!selected) return;
    const joining = !appState.checkedIps.has(speaker.ip);
    if (joining && speaker.uuid)
      await api.join(speaker.ip, selected.uuid || "");
    else if (!joining) await api.leave(speaker.ip);
    const next = new Set(appState.checkedIps);
    joining ? next.add(speaker.ip) : next.delete(speaker.ip);
    appState.checkedIps = next;
  }
  async function saveStream() {
    if (!streamUrl || !streamName) return;
    const station: Station = {
      id: editStreamId || `own-${Date.now()}`,
      name: streamName,
      url: streamUrl,
      country: "",
      countrycode: "",
      tags: "",
      codec: streamCodec || undefined,
      bitrate: streamBitrate,
      ...(detailStation?.id === editStreamId
        ? {
            codec: detailStation.codec,
            bitrate: detailStation.bitrate,
            homepage: detailStation.homepage,
          }
        : {}),
      isOwn: true,
    };
    if (editStreamId) await api.updateOwnStream(station);
    else await api.addOwnStream(station);
    editStreamId = null;
    appState.myStations = await api.myStations();
    sheet = "";
  }
  async function testStream() {
    try {
      const info = await api.checkStream(streamUrl);
      streamCodec = info.codec || "";
      streamBitrate = info.bitrate;
      streamMessage = `Stream herkend: ${info.codec || info.contentType}${info.bitrate ? `, ${info.bitrate} kbps` : ""}`;
      if (selected) {
        await api.playStation(
          selected.ip,
          streamUrl,
          streamName || "Eigen stream",
        );
        streamMessage += ` · speelt op ${selected.room}`;
      }
    } catch (error) {
      streamMessage = `Test mislukt: ${String(error)}`;
    }
  }
  function moveStation(index: number, direction: number) {
    void reorder(index, direction);
  }
  async function removeStation(station: Station) {
    await api.removeFavorite(station.id);
    appState.myStations = await api.myStations();
  }
  async function reorder(index: number, direction: number) {
    const next = [...appState.myStations];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    await api.reorderMyStations(next.map((station) => station.id));
    appState.myStations = next;
  }
  function changeVolume(value: number) {
    volume = value;
    if (volumeTimer !== undefined) window.clearTimeout(volumeTimer);
    volumeTimer = window.setTimeout(() => {
      if (selected) void api.setGroupVolume(selected.ip, value);
    }, 150);
  }

  $effect(() => {
    const ip = selected?.ip;
    if (!ip) return;
    return startPlayerPolling(ip, (nowPlaying, groupVolume) => {
      appState.nowPlaying = nowPlaying;
      if (!volumeInteracting) volume = groupVolume;
    });
  });
  $effect(() => {
    const ip = selected?.ip;
    if (ip && appState.groups.length) updateSelectedGroup();
  });

  onMount(() => {
    void loadLibrary();
    void loadStations("");
    void api.speakers().then((cached) => {
      appState.speakers = cached;
      if (!appState.selectedIp) appState.selectedIp = cached[0]?.ip || "";
    });
    void discover();
    const stop = onEvent<Speaker[]>("speakers-updated", (payload) => {
      appState.speakers = payload;
      if (!appState.selectedIp) appState.selectedIp = payload[0]?.ip || "";
    });
    const resize = () => (mobile = isMobileWidth(window.innerWidth));
    window.addEventListener("resize", resize);
    window.addEventListener("keydown", keyboardSearch);
    return () => {
      stop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", keyboardSearch);
      if (volumeTimer !== undefined) window.clearTimeout(volumeTimer);
      if (searchTimer !== undefined) window.clearTimeout(searchTimer);
    };
  });
  function queryChanged(value: string) {
    query = value;
    if (searchTimer !== undefined) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void loadStations(value), 180);
  }
  function keyboardSearch(event: KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      desktopSearch?.focus();
    }
  }
</script>

<svelte:head>
  <title>SonoRadio</title><meta
    name="viewport"
    content="width=device-width, initial-scale=1, viewport-fit=cover"
  />
</svelte:head>
{#if appState.speakers.length === 0 && !appState.discovering}
  <main class="empty">
    <div class="radio-icon"><Icon name="radio" size={44} /></div>
    <h1>Geen Sonos gevonden</h1>
    <p>
      Controleer of je telefoon en Sonos op hetzelfde wifi-netwerk zitten. Geef
      SonoRadio op iOS toestemming voor het lokale netwerk.
    </p>
    <button onclick={discover}>Opnieuw zoeken</button>
  </main>
{:else if appState.discovering && appState.speakers.length === 0}
  <main class="empty">
    <span class="spinner"></span>
    <h1>Speakers zoeken...</h1>
    <p>We zoeken Sonos-speakers op je netwerk.</p>
  </main>
{:else}
  <div class="titlebar-drag" data-tauri-drag-region></div>
  <div class:mobile class="layout">
    {#if !mobile}<Sidebar
        {active}
        speakers={appState.speakers}
        checked={appState.checkedIps}
        onchange={(value) => (active = value)}
        onroom={(ip) => {
          const room = appState.speakers.find((speaker) => speaker.ip === ip);
          if (room) void toggleRoom(room);
        }}
        onrooms={() => (sheet = "rooms")}
        nowPlaying={appState.nowPlaying}
      />{/if}
    <div class="workspace">
      <main class="content">
        {#if !mobile}<label class="desktop-search">
            <Icon name="search" size={18} /><input
              bind:this={desktopSearch}
              value={query}
              oninput={(event) => {
                active = "discover";
                queryChanged(event.currentTarget.value);
              }}
              placeholder="Zoek zender, genre of plaats"
            /><kbd>⌘K</kbd>
          </label>{/if}
        {#if playError}<p class="play-error" role="status">
            Stream start niet: {playError}
            <button onclick={() => current && play(current)}>Opnieuw</button>
          </p>{/if}
        {#if active === "radio"}<MijnRadio
            stations={appState.myStations}
            recent={appState.recent}
            playingUrl={appState.nowPlaying?.uri}
            onplay={play}
            ondetails={showStation}
            onadd={() => {
              editStreamId = null;
              streamUrl = "";
              streamName = "";
              streamCodec = "";
              streamBitrate = undefined;
              sheet = "add";
              streamMessage = "";
            }}
            onreorder={() => (sheet = "order")}
            favorites={appState.myStations}
            onaddfavorite={async (station) => {
              await api.addFavorite(station);
              appState.myStations = await api.myStations();
            }}
            onremovefavorite={async (id) => {
              await api.removeFavorite(id);
              appState.myStations = await api.myStations();
            }}
          />
        {:else if active === "discover"}<Ontdek
            stations={catalog}
            playingUrl={appState.nowPlaying?.uri}
            {query}
            onquery={queryChanged}
            onplay={play}
            ondetails={showStation}
            favorites={appState.myStations}
            onadd={async (station) => {
              await api.addFavorite(station);
              appState.myStations = await api.myStations();
            }}
            onremove={async (id) => {
              await api.removeFavorite(id);
              appState.myStations = await api.myStations();
            }}
          />
        {:else}<Wekker />{/if}
      </main>
      {#if !mobile}<footer>
          <MiniPlayer
            playing={appState.nowPlaying}
            station={current}
            onRooms={() => (sheet = "rooms")}
            onStop={() => selected && api.stop(selected.ip)}
            onPlay={() => current && play(current)}
            {roomName}
            {volume}
            onvolume={changeVolume}
            oninteracting={(value) => (volumeInteracting = value)}
          />
        </footer>{/if}
      {#if mobile}<div class="mobile-player">
          <MiniPlayer
            playing={appState.nowPlaying}
            station={current}
            onRooms={() => (sheet = "rooms")}
            onStop={() => selected && api.stop(selected.ip)}
            onPlay={() => current && play(current)}
            {roomName}
            {volume}
            onvolume={changeVolume}
            oninteracting={(value) => (volumeInteracting = value)}
          />
        </div>
        <TabBar {active} onchange={(value) => (active = value)} />{/if}
    </div>
  </div>
{/if}
{#if sheet === "station" && detailStation}<Sheet
    title="Zender"
    onclose={() => (sheet = "")}
  >
    <Zender
      station={detailStation}
      favorite={appState.myStations.some(
        (item) => item.id === detailStation?.id,
      )}
      onplay={() => {
        void play(detailStation!);
        sheet = "";
      }}
      onfavorite={async () => {
        if (appState.myStations.some((item) => item.id === detailStation?.id))
          await api.removeFavorite(detailStation!.id);
        else await api.addFavorite(detailStation!);
        appState.myStations = await api.myStations();
      }}
      onedit={() => {
        editStreamId = detailStation!.id;
        streamUrl = detailStation!.url;
        streamName = detailStation!.name;
        streamCodec = detailStation!.codec || "";
        streamBitrate = detailStation!.bitrate;
        streamMessage = "";
        sheet = "add";
      }}
    />
  </Sheet>{/if}
{#if sheet === "rooms"}<Sheet title="Kamers" onclose={() => (sheet = "")}>
    <Kamers
      speakers={appState.speakers}
      checked={appState.checkedIps}
      {volume}
      onvolume={changeVolume}
      oninteracting={(value) => (volumeInteracting = value)}
      ontoggle={toggleRoom}
      onstop={() => selected && api.stop(selected.ip)}
    />
  </Sheet>{/if}
{#if sheet === "add"}<Sheet title="Toevoegen" onclose={() => (sheet = "")}>
    <Toevoegen
      url={streamUrl}
      name={streamName}
      message={streamMessage}
      room={selected?.room || ""}
      onurl={(value) => (streamUrl = value)}
      onname={(value) => (streamName = value)}
      ontest={testStream}
      onsave={saveStream}
    />
  </Sheet>{/if}
{#if sheet === "order"}<Sheet title="Volgorde" onclose={() => (sheet = "")}>
    <Volgorde
      stations={appState.myStations}
      onmove={moveStation}
      onremove={removeStation}
    />
  </Sheet>{/if}

<style>
  /* Sleepstrook voor het macOS-venster zonder titelbalk; elders onzichtbaar. Vangt bewust kliks:
     de inhoud eronder begint pas onder --titlebar. */
  .titlebar-drag {
    display: none;
  }
  :global(.mac-titlebar) .titlebar-drag {
    display: block;
    position: fixed;
    inset: 0 0 auto 0;
    height: var(--titlebar);
    z-index: 5;
  }
  .layout {
    height: 100dvh;
    display: flex;
    overflow: hidden;
  }
  .workspace {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .content {
    flex: 1;
    overflow: auto;
    padding: 20px 16px 180px;
  }
  .desktop-search {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 44px;
    max-width: 560px;
    margin-bottom: 18px;
    padding: 0 12px 0 14px;
    border-radius: 12px;
    background: #171a27;
    border: 1px solid #2a2e40;
    color: #9aa0b8;
  }
  .desktop-search input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: #eef0f6;
  }
  .desktop-search kbd {
    padding: 3px 6px;
    border: 1px solid #343950;
    border-radius: 5px;
    font-size: 11px;
  }
  .workspace footer {
    position: fixed;
    z-index: 3;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 10px 24px 12px;
    background: #151826;
    border-top: 1px solid #262a3b;
  }
  .mobile-player {
    padding: 8px;
    background: var(--bg);
  }
  .mobile-player :global(.player) {
    padding: 12px 12px 4px;
    gap: 2px;
    border: 1px solid #2c3146;
    border-radius: 20px;
    background: #1b1f2e;
  }
  .layout.mobile {
    display: flex;
    flex-direction: column;
  }
  .layout.mobile .workspace {
    min-height: 0;
    flex: 1;
  }
  .layout.mobile .content {
    min-height: 0;
    flex: 1;
    overflow: auto;
    padding: calc(16px + var(--titlebar)) 16px 16px;
  }
  .layout.mobile .mobile-player,
  .layout.mobile :global(nav) {
    flex: none;
  }
  .empty {
    min-height: 100dvh;
    max-width: 500px;
    margin: auto;
    padding: 32px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .empty p {
    color: var(--muted);
    line-height: 1.55;
  }
  .empty button {
    min-height: 52px;
    padding: 0 20px;
    border: 0;
    border-radius: 14px;
    background: var(--amber);
    color: #1a1205;
    font-weight: 700;
  }
  .radio-icon {
    color: var(--amber);
  }
  .spinner {
    width: 34px;
    height: 34px;
    border: 3px solid var(--border);
    border-top-color: var(--amber);
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .play-error {
    padding: 10px 14px;
    background: #3a201d;
    color: #ffd2c9;
    border: 1px solid #704238;
    border-radius: 12px;
  }
  .play-error button {
    margin-left: 8px;
    min-height: 40px;
    padding: 0 12px;
    border: 1px solid #9a5a49;
    background: transparent;
    border-radius: 10px;
    color: inherit;
  }
  @media (min-width: 900px) {
    .content {
      padding: calc(24px + var(--titlebar)) 32px 150px;
    }
    .workspace footer :global(.player) {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
      width: 100%;
    }
    .workspace footer :global(.top) {
      display: flex;
      flex: 1;
      min-width: 0;
    }
    .workspace footer :global(.bottom) {
      display: flex;
      flex: 1;
      min-width: 0;
      justify-content: flex-end;
      gap: 18px;
    }
    .workspace footer :global(.play) {
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
    }
    .workspace footer :global(.bottom > button) {
      flex: 0 1 190px;
    }
    .workspace footer :global(.volume) {
      flex: 0 0 220px;
    }
    .workspace footer :global(.bottom :global(.volume > span)) {
      display: none;
    }
    .workspace footer {
      min-height: 76px;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      padding: 10px 24px;
    }
    .layout:not(.mobile) .mobile-player {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation: none;
    }
  }
</style>
