# Sonos Radio

Cross-platform mobile app (iOS + Android) om radiostreams op een Sonos te zetten.

## Stack

- **Ionic React** (UI components)
- **Capacitor** (native shell voor iOS + Android)
- **Vite + TypeScript** (build)
- Geen backend — directe SOAP-calls naar de Sonos op poort 1400

## Hoe Sonos wordt aangestuurd

Elke Sonos-speaker draait een UPnP-server op `http://{ip}:1400`. We sturen drie SOAP-acties:

- `SetAVTransportURI` op `/MediaRenderer/AVTransport/Control` — zet de stream-URL (radio gebruikt `x-rincon-mp3radio://` prefix + DIDL metadata)
- `Play` / `Stop` op zelfde endpoint
- `SetVolume` op `/MediaRenderer/RenderingControl/Control`

Discovery: subnet-scan over poort 1400 (`/xml/device_description.xml` retourneert Sonos device info). Geen SSDP/UDP nodig — werkt vanuit WebView.

## Dagschema

De Wekker-tab heeft naast losse wekkers een **dagschema**: een lijst tijdblokken
(`src/schedule.ts`) die wordt gecompileerd naar Sonos-wekkers en gesynchroniseerd
via `src/scheduleSync.ts`. Regels:

- Duur van een blok = tijd tot het volgende blok; het laatste blok wrapt over middernacht.
- Een blok zonder zender ("Stil") maakt géén wekker, het begrenst alleen het blok ervóór.
  Stil betekent dus "niets starten", niet "stop wat er speelt" - Sonos kent geen stop-wekker.
- Schema-wekkers heten `Schema · <zender>` (`scheduleTitle`) en worden in de app uit de
  losse wekkerlijst gefilterd. Alleen wekkers waarvan de app het id kent
  (`scheduleLinks:<uuid>` in Preferences) worden bijgewerkt of verwijderd.
- Schema uitzetten = wekkers op `Enabled=0`; "Opruimen" verwijdert ze echt.
- **De speaker is de bron van waarheid.** De blokken staan lokaal in Preferences, maar staat daar
  niets, dan bouwt `scheduleFromAlarms()` het schema terug uit de wekkers op de speaker: stille
  blokken volgen uit de gaten tussen twee wekkers. Zo overleeft een schema een herinstallatie of
  een tweede telefoon.

**Let op bij het lezen van alarms:** de Sonos levert de alarmlijst één keer ge-escaped op
met `ProgramMetaData` daarin nóg een keer ge-escaped. `decodeXmlEntities` moet `&amp;`
daarom als LAATSTE vervangen, anders breken de aanhalingstekens uit de metadata de
attribuut-parsing en vallen Volume/PlayMode weg. Zie `parseAlarmList()` + tests.

## Testen

```bash
npm test                                   # vitest: schedule-logica en alarm-parsing
npm run build && (cd dist && python3 -m http.server 4399) &
node scripts/verify-schedule.mjs           # klikpad in Chromium tegen een nep-Sonos
```

## Development

```bash
npm install
npm run build
npx cap add ios
npx cap add android
npx cap sync
npx cap run ios       # of android
```

**Browser dev (`npm run dev`) werkt niet voor SOAP-calls** vanwege CORS — Sonos retourneert geen CORS-headers. Test op een echt device of simulator.

## iOS extra

In `ios/App/App/Info.plist` toevoegen:

```xml
<key>NSAppTransportSecurity</key>
<dict>
  <key>NSAllowsLocalNetworking</key>
  <true/>
</dict>
<key>NSLocalNetworkUsageDescription</key>
<string>Nodig om je Sonos-speakers in het lokale netwerk te vinden.</string>
<key>NSBonjourServices</key>
<array>
  <string>_sonos._tcp</string>
</array>
```

## Android extra

`cleartext: true` staat aan in `capacitor.config.ts` — nodig voor HTTP naar lokaal IP.

## Rust-versie (app/)

De nieuwe fase 1 staat naast de bestaande Ionic-app in `app/`: Tauri 2, Rust, Svelte 5, Vite en TypeScript. Start met `cd app && npm run tauri dev`; Rust-tests met `cd app/src-tauri && cargo test`; frontend met `cd app && npm run build`. De Svelte 5-interface staat in `app/src/`: gedeelde UI in `components/`, tabschermen in `screens/`, overlays in `sheets/`, tokens en pure logica in `lib/`. `app/src/lib/api.ts` gebruikt buiten Tauri een interactieve mock met drie kamers, acht Mijn zenders (inclusief eigen stream), circa dertig cataloguszenders, twee wekkers en vier dagschemablokken. Favorieten, volume, afspelen en schema-opslag werken in de browser. De echte Tauri-commands worden gebruikt zodra `window.__TAURI_INTERNALS__` bestaat. UI: `components/` bevat herbruikbare radio-, speler-, tijd- en overlaycomponenten; `screens/` bevat MijnRadio, Ontdek en Wekker; `sheets/` bevat Kamers, Kiezer, WekkerSheet, BlokSheet, Toevoegen en Volgorde. Pure sorteering, recurrence, tijdstappen en tijdlijnlogica met Vitest staan in `app/src/lib/logic.ts`.

Netwerkverkeer naar Sonos loopt vanuit Rust (geen browser-CORS). Alarmmetadata is genest XML: decodeer `&amp;` als laatste bij de buitenste lijst; metadata zelf kan nog gecodeerd zijn. Radio-URI's strippen `http(s)://` voor de prefix `x-rincon-mp3radio://`. Fase 1 laat de definitieve mockup-UI voor fase 2.

Bouwen: Mac `cd app && npx tauri build --bundles app`. Android: `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ANDROID_HOME=~/Library/Android/sdk NDK_HOME=~/Library/Android/sdk/ndk/27.1.12297006 npx tauri android build --debug --apk --target aarch64` (eenmalig `npx tauri android init --ci`). reqwest draait op rustls; native-tls bouwt niet voor Android. Iconen: `npx tauri icon app-icon.json`, daarna de Android-achtergrondkleur terug op `#15110c` en `icons/android/` naar `src-tauri/gen/android/app/src/main/res/` kopiëren (gen is gitignored). Mac-icoon met marge staat los in `icons/macos/`. De Mac-build moet ondertekend zijn (`signingIdentity` in `tauri.macos.conf.json`) en `Info.plist` houdt `NSLocalNetworkUsageDescription`, anders blokkeert macOS de Sonos-scan zonder melding.
