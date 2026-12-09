# SonoRadio in Rust (Tauri 2) - ontwerp

Datum: 2026-12-09. Branch `rust-rebuild` (op `feat/dagschema`). Mockup: `docs/mockup/*.dc.html`
(canvas: https://claude.ai/artifact/7SxK9vL3HdkZAFrPWXQku9).

## Waarom

Huidige app (Ionic React + Capacitor) is traag (subnet-scan tot ~1 min op native), de UX is niet goed
(eigen zenders onderaan in een lange select bij wekker/schema), de zenderlijst is beperkt, en op de Mac
draait hij als Chrome-app met een Node-proxy (`server.mjs`, launchd).

## Doelen

- Sneller: speakers in ~1 s (SSDP), zoeken direct in een lokale catalogus.
- Eén app voor Mac, iOS en Android, zonder proxy.
- Interface volgens de mockup: Mijn radio / Ontdek / Wekker, mini-player met kamerknop, sheets.
- Grote zenderlijst: hele radio-browser-catalogus (alleen Sonos-afspeelbaar), lokaal doorzoekbaar.
- Mijn zenders = favorieten + eigen streams in één lijst, eigen volgorde, overal bovenaan (ook in de kiezer).

Niet: Spotify/andere bronnen, accounts, cloud-sync, eigen audio afspelen op het toestel.

## Aanpak

Gekozen: **Tauri 2**, Rust-kern + web-UI (Svelte 5 + Vite + TS). Eén UI voor mobiel en desktop.
Alternatieven: Dioxus (volledig Rust-UI; mobiel minder volwassen), Capacitor houden met Rust-plugin
(lost de UX niet op en houdt de WebView-netwerkbeperkingen). Tauri geeft echte sockets (SSDP/UDP),
geen CORS en een kleine binary.

## Structuur

```
app/
  package.json, vite.config.ts, index.html
  src/                 Svelte UI
    lib/api.ts         enige plek die Tauri invoke aanroept (+ mock voor browser-dev)
    lib/tokens.css     kleuren/maten uit de mockup
    screens/, sheets/, components/
  src-tauri/
    src/lib.rs         Tauri commands
    src/sonos/         discovery.rs, soap.rs, topology.rs, alarms.rs
    src/catalog.rs     radio-browser -> SQLite FTS5
    src/library.rs     Mijn zenders, eigen streams, recent
    src/schedule.rs    dagschema -> wekkers (port van src/schedule.ts + scheduleSync.ts)
    src/streamcheck.rs eigen stream testen (content-type, pls/m3u, geen HLS)
    src/logo.rs        logo cachen + hoofdkleur
    src/db.rs          SQLite (rusqlite, bundled) in app-data-dir
```

## Rust-kern

- **Discovery:** SSDP M-SEARCH (`239.255.255.250:1900`, ST `urn:schemas-upnp-org:device:ZonePlayer:1`),
  LOCATION -> `device_description.xml`. Parallel fallback: subnet-scan poort 1400 met korte timeouts.
  Bij start eerst de gecachte speakers op bereikbaarheid checken (~1,5 s) en onbereikbare weggooien,
  daarna pas zoeken naar nieuwe. Dedupe op Sonos-UUID, niet op IP (DHCP wisselt).
- **Sonos-aansturing:** port van `src/sonos.ts`: SetAVTransportURI (`x-rincon-mp3radio://` + DIDL),
  Play, Stop, Get/SetVolume, GroupRenderingControl (groepsvolume), ZoneGroupTopology, join
  (`x-rincon:<coordinator>`), leave. Now playing: GetTransportInfo + GetPositionInfo (streamContent).
  UI pollt elke 3 s zolang zichtbaar.
- **Wekkers:** AlarmClock ListAlarms/CreateAlarm/UpdateAlarm/DestroyAlarm. Parser: `&amp;` als
  LAATSTE ontsleutelen, ProgramMetaData is dubbel ge-escaped (zie `src/sonosAlarmParse.test.ts`).
- **Dagschema:** port van `src/schedule.ts` en `src/scheduleSync.ts` met dezelfde regels en tests,
  inclusief `scheduleFromAlarms()`: de speaker is de bron van waarheid, het schema wordt teruggebouwd
  uit de `Schema · <zender>`-wekkers als er lokaal niets staat.
- **Catalogus:** radio-browser, mirrors racen (eerste succes wint, onthouden), filter `hls=0`, codec
  MP3/AAC/AAC+, `lastcheckok=1`. Volledige lijst in SQLite + FTS5 (naam, tags, land, plaats), wekelijks
  verversen op de achtergrond. Tot de catalogus er is: curated lijst (port `src/stations.ts`) +
  live API-zoeken.
- **Eigen stream:** URL volgen (redirects), pls/m3u uitpakken, `audio/*` vereisen, `.m3u8` weigeren;
  "Test" zet hem echt op de gekozen kamer.
- **Logo:** favicon-URL uit radio-browser, één keer downloaden, cachen, hoofdkleur berekenen. Geen
  logo: initialen op neutrale tegel.

## Interface

Volgt de mockup. Mobiel (< 900 px breed): tabs + mini-player. Desktop (>= 900 px): zijbalk met nav en
kamers (vinkjes "speelt in"), onderbalk met player. Systeemlettertype. Alle klikbare elementen
`cursor: pointer`, overlays `pointer-events: none`, doelen >= 44 px op mobiel. Geen native date/time
input: eigen tijdkiezer. Eén Kiezer-sheet voor wekker en schema: Stil (alleen schema), Mijn zenders
(eigen volgorde), Recent; tijdens typen eerst treffers uit Mijn zenders, eigen streams bovenaan, dan
de catalogus.

## Fases

1. Rust-kern + Tauri-skelet + commands, met tests. Mac.
2. Svelte-UI volgens mockup, tegen de echte commands. Mac, getest tegen de echte Sonos.
3. iOS en Android: `tauri ios/android init`, local-network-toestemming, multicast-entitlement (iOS,
   aanvragen bij Apple), fallback subnet-scan zolang die er niet is. Store-materiaal hergebruiken.

## Open

- Multicast-entitlement iOS moet Apple goedkeuren; tot dan subnet-scan op iOS.
- Bundle-id blijft `nl.schultenmedia.sonosradio` zodat de bestaande store-plannen gelden.
