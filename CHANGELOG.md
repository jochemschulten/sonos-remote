# Changelog

## 2026-12-11

### Completed
- Rust-app (`app/`) lokaal gebouwd: Mac-release naar /Applications/SonoRadio.app, Android debug-APK (arm64) in `builds/SonoRadio-rust-debug.apk`. reqwest op rustls gezet: native-tls/OpenSSL bouwt niet voor Android.
- Mac-app vond geen Sonos: macOS blokkeerde lokaal netwerk voor de ad-hoc ondertekende app. Nu `Info.plist` met `NSLocalNetworkUsageDescription` en ondertekend met het Apple Development-certificaat. Bundle had geen icoon: icon-lijst in `tauri.conf.json`, Mac-icoon met marge in `icons/macos/`, Android-iconen amber op donker (bron `app/app-icon.json`).

## 2026-08-21

### Completed
- **Dagschema** in de Wekker-tab: je zet de dag in tijdblokken (zender of "Stil") en de app vertaalt dat naar losse Sonos-wekkers die op de speaker zelf draaien. Duur van een blok volgt uit het volgende blok, het laatste blok loopt door over middernacht, een stil blok maakt geen wekker maar begrenst het blok ervóór.
  - `src/schedule.ts` (puur, 22 tests): `compileSchedule`, `planSync`, `currentBlock`, `humanDuration`, `scheduleTitle`/`isScheduleTitle`.
  - `src/scheduleSync.ts` (6 tests met een in-memory nep-speaker): `applyPlan` / `disableSchedule` / `removeSchedule` achter een smalle `AlarmApi`, plus `sonosAlarmApi` als echte implementatie. Wekkers krijgen titel `Schema · <zender>`, herhaling `DAILY`, per kamer.
  - `src/ScheduleCard.tsx`: schema-kaart boven de losse wekkers, met 24-uursstrip, "nu speelt"-regel, blok-editor en opruimknop. Schema per speaker bewaard in Preferences (`schedule:<uuid>` + `scheduleLinks:<uuid>`).
  - `Home.tsx`: wekkerlijst heet nu "Losse wekkers" en filtert schema-wekkers eruit (met telling), zodat niks dubbel staat.
  - Eigenaarschap: alleen wekkers die de app zelf aanmaakte worden bijgewerkt/verwijderd; handmatige wekkers blijven staan.
  - Uitzetten zet de wekkers op `Enabled=0` in plaats van ze te verwijderen; "Opruimen" gooit ze wel echt weg.
- **Bug in de alarm-parser gevonden en gefixt** (raakte ook de bestaande wekkerlijst): `decodeXmlEntities` verving `&amp;` als eerste, waardoor dubbel-ge-escapete `ProgramMetaData` in één pass volledig werd uitgepakt en de aanhalingstekens daarin de attribuut-parsing braken. Gevolg: elk veld ná ProgramMetaData (Volume, PlayMode, IncludeLinkedZones) viel weg - wekkers toonden "vol 0" en de rauwe stream-URL in plaats van de zendernaam. `&amp;` gaat nu als laatste; parsing losgetrokken naar `parseAlarmList()` met 3 tests op een realistische Sonos-payload.
- **Speaker is de bron van waarheid**: staat er lokaal geen schema (nieuwe telefoon, app opnieuw geinstalleerd), dan bouwt de app het schema terug uit de wekkers op de speaker (`scheduleFromAlarms`): starttijd, zender, volume uit de wekker, stille blokken afgeleid uit de gaten ertussen. Zonder dat bleven de wekkers wel spelen maar was het schema onbewerkbaar.
- Testrunner toegevoegd (vitest, `npm test`): 37 tests.
- Browser-verificatie `scripts/verify-schedule.mjs`: speelt het hele pad na in Chromium tegen een nep-Sonos (ListAlarms/CreateAlarm/UpdateAlarm/DestroyAlarm) en controleert de verstuurde SOAP-velden; screenshots in `builds/verify-schedule/`.

### Getest op een echte Sonos (Kantoor, 192.168.2.16) via de Android-testtelefoon
- Aanmaken landt echt op de speaker: `Recurrence=DAILY`, `Enabled=1`, titel `Schema · <zender>`.
- Geen duur-limiet waar het schema tegenaan loopt: 15:00:00, 12:00:00 en 08:00:00 werden ongewijzigd bewaard.
- Bevestigd dat een echte Sonos `ProgramMetaData` dubbel ge-escaped teruggeeft, precies waar de parser-fix over gaat.

### Todo
- Openstaand: bij een testronde via adb-taps stonden er na opslaan drie blokken in plaats van twee (stil blok verschoven naar de huidige tijd, extra blok erbij). Vermoedelijk veroorzaakt door blinde taps die de Android-tijdkiezer openden en bevestigden; met de hand nog een keer naspelen om dat uit te sluiten.
- Hoe de overgang tussen twee blokken klinkt op de speaker.

## 2026-07-06

### Completed
- Netwerk-afhankelijke discovery + opruimen van spook-speakers: bij netwerkwissel (én bij uitgezette/verhuisde speakers) bleef de app oude speakers tonen. Opgeslagen speakers werden alleen ge-merged, nooit ge-pruned; auto-scan draaide alleen bij een lege lijst.
  - `Home.tsx`: auto-scan draait nu bij elke start (niet alleen bij een lege lijst) → altijd een verse refresh.
  - `Home.tsx`: "huidig netwerk" wordt bepaald op **reachability**, niet op subnet-prefix. Na de scan wordt elke gecachte speaker met een directe probe (`checkSpeaker`) geverifieerd; de getoonde lijst = verse scan-vondsten ∪ nog-bereikbare cache. Alles wat niet antwoordt (ander netwerk, uit, verhuisd DHCP-IP) valt weg. Reden voor reachability i.p.v. subnet: twee verschillende netwerken kunnen dezelfde range hebben (thuis én kantoor 192.168.1.x), dus een prefix-match laat spook-speakers staan. Reachability werkt bovendien permissie-vrij op zowel web als native (geen SSID/BSSID-locatiepermissie nodig).
  - Gevolg: "Groep bewerken" toont alleen speakers die je hier echt kunt aansturen/groeperen.
  - Snel opschonen bij openen: de reachability-check staat nu VÓÓR de trage volledige subnet-scan (die op native tot ~1 min duurt). Stap 1 verifieert de cache parallel (~1,5s) en gooit onbereikbare speakers meteen weg; stap 2 is de volle scan voor nieuwe speakers. Anders bleef je bij het openen seconden naar de spook-speakers kijken tot de scan klaar was.
- UX groeperen: de volle-breedte tekstlink "⛓ Groep bewerken" onder de kamer-balk vervangen door een ronde icoon-knop (`git-network`) rechts in de balk. Alleen zichtbaar bij 2+ speakers; licht amber op zodra er al een groep gevormd is. (`Home.tsx` + `theme.css` `.sr-roombar`/`.sr-groupbtn`.)
- Beide wijzigingen meegenomen in de native Android debug-build → `builds/SonosRadio-debug.apk` (`cap sync android` + `gradlew assembleDebug`). Nog niet op een toestel geïnstalleerd (geen adb-device verbonden).

## 2026-07-03

### Completed
- Spook-speaker + 502-afspeelfout opgelost. Oorzaak: twee fysieke "Kantoor"-speakers (Sonos One @ .19 + One SL, gisteren @ .32) wisselen via DHCP van IP; de app dedupte op IP en ruimde dode entries nooit op, dus .32 bleef als spook hangen. Afspelen daarnaartoe → proxy connection-refused → 502.
  - `Home.tsx`: `mergeSpeakers()` dedupt nu op stabiele Sonos-uuid (`speakerKey`, fallback IP) en laat een oude entry vallen zodra een ander toestel dat IP overneemt (DHCP-churn).
  - `handlePlay()`: bij onbereikbaar (502/time-out/netwerkfout) wordt de speaker herverifieerd via `checkSpeaker()` en, als hij echt weg is, uit de lijst verwijderd met duidelijke melding i.p.v. rauwe proxy-error.
  - Verwijder-knop (trash) per speaker toegevoegd in de beheerlijst.

## 2026-07-02

### Completed
- Multi-Sonos / speaker-groepen in de interface (echte zone-groepen, sync afspelen). Getest met live 2-speaker setup (Kantoor 192.168.2.32 + Sonos Roam 192.168.2.38).
  - `sonos.ts`: `getZoneGroupState()` (parseert `ZoneGroupTopology` → `ZoneGroup[]`, skipt Invisible-satellieten, elke losse speaker = groep van één), `joinGroup()` (`SetAVTransportURI` → `x-rincon:<coordinator-uuid>`), `leaveGroup()` (`BecomeCoordinatorOfStandaloneGroup`), `getGroupVolume()`/`setGroupVolume()` (`GroupRenderingControl`). Parser gevalideerd tegen live topology (standalone én gegroepeerd).
  - `Home.tsx`: kamer-balk toont nu groepen ("Kantoor +1" = coordinator + aantal), 5s topology-poll, `selectedIp` wordt altijd doorverwezen naar de coordinator zodat afspelen/volume/nu-speelt op de hele groep werken. Volume = groepsvolume met "groep · N"-badge. "⛓ Groep bewerken"-link (alleen bij 2+ speakers) opent checkbox-sheet (IonModal) om speakers bij de gefocuste coordinator te voegen/verwijderen. Nu-speelt eyebrow toont groep-label.
  - `theme.css`: `.sr-count`, `.sr-editlink`, `.sr-groupbadge`, `.sr-group-sheet`/`.sr-spk`/`.sr-chk`/`.sr-coord` toegevoegd.
  - Nog te doen: chip-context-menu ("van speaker uit" snelle join), en installeren/launchen op device (wachtte op nieuwe wireless-adb-poort).

### Todo
- APK met groepen op de Galaxy S22 installeren + groeperen live testen (audio-sync).

## 2026-06-22

### Completed
- Landen-drill-down in Zenders-tab + 39 nieuwe default-zenders. Spec: `docs/superpowers/specs/2026-06-22-country-stations-design.md`.
  - `stations.ts`: `Station` krijgt `country` (`NL|BE|UK|DE|INT`), `COUNTRIES`-registry + `countryOf()`. Alle bestaande zenders getagd, Scotland → INT.
  - Nieuwe zenders (elke URL geverifieerd op bereikbaarheid + audio content-type): BE 8 (StuBru/MNM/VRT R1/Klara/Qmusic BE/Joe BE/...), UK 9 (Global-brands Capital/Heart/Classic FM/Smooth/Radio X/Gold/LBC + talkSPORT), DE 10 (1LIVE/WDR2/SWR3/NDR2/Bayern3/Antenne/Rock Antenne/bigFM/sunshine live/Dlf), INT 12 (SomaFM x4/FIP x2/Swiss Jazz+Pop/Radio Paradise x2/KEXP/Scotland). BBC overgeslagen (HLS-only, niet door Sonos af te spelen).
  - `Home.tsx`: country-first picker (Favorieten + Recent + landen met aantallen) → stationlijst per view, terug-balk `‹ Alle landen`. Laatste view + recent (laatste 5) persistent via Preferences. Search blijft globaal over alle landen met land-vlag per resultaat.
  - `theme.css`: `.sr-country-row` + `.sr-back-row` toegevoegd.
  - Gebouwd, gesynced, debug-APK geïnstalleerd + gelaunched op Galaxy S22 (192.168.2.20) — start zonder crash.
- App Store-voorbereiding (iOS): naam overal → "SonoRadio" (incl. risicovolle iOS `CFBundleDisplayName`, stond op "Sonos Radio"). Signing-team `DEVELOPMENT_TEAM = TBH425X27A` (Schulten Media, company-ADP) gezet in pbxproj. Gesigneerde archive + App Store-IPA headless gebouwd (`xcodebuild archive` + `-exportArchive` met `-allowProvisioningUpdates`): bundle-id `nl.schultenmedia.sonosradio` automatisch geregistreerd als expliciete App ID, distributie-cert + App Store-profiel aangemaakt. IPA: `/tmp/SonoRadio-ipa/App.ipa`.
  - BLOKKADE: geen App Store Connect-credentials voor het SM-account (alleen Coachio individuele key, ander account). Nodig: ASC **Team API key** voor Schulten Media (issuer-id + key-id + .p8) om app-record aan te maken + te uploaden.
- App Store listing-materiaal gemaakt (in `store/`):
  - Metadata NL + EN (`store/metadata/<locale>/`): name, subtitle, keywords, promo, description, release_notes, privacy/support-url. Copy bewust onderscheidend (privacy/anti-cloud-hoek), met "niet verbonden aan Sonos"-disclaimer.
  - Privacy-policy (tweetalig, branded) live op **https://sonoradio-privacy.pages.dev** (Cloudflare Pages project `sonoradio-privacy`).
  - 6 marketing-screenshots per locale (1290×2796, iPhone 6.7") in `store/screenshots/<locale>/APP_IPHONE_67/`. Recept: web-build seeden via `CapacitorStorage.*` (nep-speakers Woonkamer/Keuken + favorieten/recent) + SOAP-mock voor afspelend Nu-scherm, Playwright-capture (`scripts/shoot-raw.mjs`), framen met brand-gradient + kop (`scripts/frame.mjs`).
  - Bijvangst-fix: `speakers`- en `customStations`-persist-effects in Home.tsx kregen een `hydrated`-guard (overschreven anders de opgeslagen lijst met lege initiële state bij mount - echte race-bug).
- Icoon warm gemaakt (was nog blauw/navy, paste niet bij amber-thema): `public/icon.svg` + `assets/foreground.svg` bg/fills → warm (#241a10/#0e0a06/#15110c), manifest theme/background → #15110c. PNG's geregenereerd via chromium (`scripts/icons.mjs` voor web 192/512/180/32; `scripts/assets-src.mjs` voor capacitor-bron), daarna `npx @capacitor/assets generate --ios --android` → nieuwe iOS AppIcon + Android launcher. Mac PWA herbouwd + service herstart (nieuw icoon geverifieerd geserveerd); Android debug-APK herbouwd + herinstalleerd op S22. LET OP: bestaande `/tmp/SonoRadio-ipa/App.ipa` heeft nog het oude icoon → archive/IPA opnieuw bouwen vóór de definitieve App Store-upload.
- Mac-versie bijgewerkt: `npm run build` + `launchctl kickstart dev.schulten.sonos-radio`, draait op localhost:4173 met landen-features + warm icoon. (Geïnstalleerde Chrome-PWA vereist herinstallatie om nieuw icoon te tonen.)

## 2026-06-19

### Completed
- Bug "Stop mislukt: Failed to fetch" + "UUID onbekend" + "moet IP invullen" opgelost — bleken één oorzaak: de web/PWA-versie heeft `server.mjs` als CORS-proxy nodig, maar die draaide niet. De service worker cachet de UI-schil, dus de app opende wel maar elke SOAP-call faalde op netwerk-niveau.
- `server.mjs` als altijd-aan launchd-service gezet: `~/Library/LaunchAgents/dev.schulten.sonos-radio.plist` (RunAtLoad + KeepAlive, PORT 4173, log → `server.log`). Proxy + auto-discovery nu permanent beschikbaar zolang de Mac op het Sonos-LAN zit.
- Geverifieerd: discovery vindt Sonos One "Kantoor" 192.168.2.19 mét UUID; proxy-SOAP GetTransportInfo → HTTP 200.

### Note
- Einddoel blijft de native iOS/Android (Capacitor) app — daar vervalt CORS/proxy/IP/UUID-gedoe volledig. Desktop-PWA is de tussenoplossing.

### Native installables (gestart)
- `npx cap add android` + `assembleDebug` → **`builds/SonosRadio-debug.apk`** (4 MB, direct sideloadbaar). Build via `ANDROID_HOME=~/Library/Android/sdk`, `local.properties` met sdk.dir.
- `npx cap add ios` + Info.plist aangevuld (NSAllowsLocalNetworking + NSLocalNetworkUsageDescription + NSBonjourServices _sonos._tcp). `cap sync` groen.
- CocoaPods-fix: Homebrew-formula stuk onder Ruby 4.0 (ffi-conflict) → opgelost met `/opt/homebrew/opt/ruby/bin/gem install cocoapods` (1.16.2 in `/opt/homebrew/lib/ruby/gems/4.0.0/bin/pod`). `pod install` daarna groen.
- appId `nl.schultenmedia.sonosradio`. Dev-signing aanwezig (Apple Development jsn@schultenmedia.nl + Jochem Schulten). iPad van Jochem (iOS 18.5, UDID 00008020-000105800E21402E) gekoppeld. iOS-distributiekeuze (TestFlight vs direct naar iPad) nog open.

### Native discovery werkend gemaakt (mobiel)
- Android-app draaide maar vond geen Sonos. Drie gestapelde oorzaken opgelost:
  1. **Mixed content**: `androidScheme` van `https` → `http` (anders blokkeert Chromium de http-calls naar de Sonos vanaf https://localhost).
  2. **CORS**: de Sonos stuurt geen CORS-headers en de WebView handhaaft CORS. Opgelost met `CapacitorHttp` (plugins.CapacitorHttp.enabled = true) → `fetch` loopt via native HTTP, buiten CORS/mixed-content om.
  3. **Trage/fragiele scan**: native HTTP negeert AbortController. Discovery herschreven: eigen subnet via WebRTC-detectie (scan dat eerst), harde per-probe timeout via Promise.race, en speakers worden direct getoond (`onFound`) i.p.v. wachten op de hele scan.
- Geverifieerd op Galaxy S22 (adb wireless): Sonos One "Kantoor" 192.168.2.19 mét UUID binnen ~9s gevonden, zonder IP invullen.

### UI-herontwerp ("night radio")
- Warm donker thema (`src/theme.css`) met amber dial-accent; Ionic-variabelen overschreven.
- 3 tabs onderin: **Nu** (gloeiende now-playing hero + equalizer-puls + volume + transport), **Zenders** (zoeken/favorieten-segment/kaart-rijen, spelende zender amber omrand), **Wekker** (alarms op eigen pagina).
- **Kamer-balk** bovenin voor multi-Sonos: horizontale chips, actieve kamer = context voor alles, groene puls-stip bij spelende kamer. Vervangt het verstopte selector-menu.
- Logo herontworpen naar amber broadcast-golven; launcher-icoon + splash (light/dark) gegenereerd via `@capacitor/assets` uit `assets/` bronnen.
- Bugfix: dubbel-geëncodeerde metadata (`Soul &amp; Jazz`) wordt nu correct gedecodeerd.

### Wekker-formulier + rename
- Edit-wekker "waarden leeg": bleek geen data-bug maar witte native `<input type="time">` op donkere achtergrond (wit-op-wit). Opgelost met `color-scheme: dark` + themed velden (`.sr-time`, `.sr-select-box`), nette form-opmaak op een kaart.
- App hernoemd naar **SonoRadio** (header-merknaam, capacitor.config appName, android strings app_name, index.html title, manifest). Bundle-id blijft voorlopig `nl.schultenmedia.sonosradio` (display-naam los van bundle-id).
- APK heet nu `builds/SonoRadio-debug.apk`.

## 2026-04-28

### Completed
- Sonos Radio app scaffold (Ionic React + Capacitor + Vite + TS)
- Sonos service met SetAVTransportURI / Play / Stop / SetVolume / GetVolume / GetTransportInfo via SOAP op poort 1400
- Speaker discovery via subnet-scan (probe `/xml/device_description.xml`, 32 parallel)
- Home UI: speaker-selectie + persistentie, NL radio presets (NPO 1-5, 538, Sky, Qmusic, Veronica, BNR, SLAM!, 100% NL), custom stations toevoegen/verwijderen, volume slider, manueel IP toevoegen
- Persistentie via @capacitor/preferences
- Build verified: `npm run build` groen

### Updates (zelfde dag)
- Alarms beheren: lijst, aanmaken (start/stop tijd → duration auto-berekend), recurrence (dagelijks/werkdagen/weekend/eenmalig), volume, enable-toggle, verwijderen. Loopt via Sonos AlarmClock SOAP — Sonos doet zelf scheduling én auto-stop via Duration.
- Recents (laatste 10 zenders) + favorieten gecombineerd in één view, search overrulet groepering, dedup, group headers
- Now playing: GetPositionInfo + GetMediaInfo polling elke 5s, parsed DIDL voor titel/artiest/streamContent/zender
- Console-logs op alle SOAP calls (browser + server)
- Server-side discovery endpoint (Vite middleware) — 2.5s ipv 12s, slaat Tailscale CGNAT over
- Speaker UUID (RINCON_xxx) wordt nu opgeslagen — nodig voor alarms; auto-reprobe bij ontbrekende UUID
- Vite dev-proxy `/sonos-proxy/{ip}/...` toegevoegd zodat browser-discovery werkt zonder CORS-block
- Auto-scan bij eerste keer openen (alleen als persistente speakers leeg zijn)
- Greatest Hits Non-Stop (Scotland) toegevoegd aan presets

### TODO (volgende sessie)
- `npx cap add ios` + `npx cap add android` (vereist Xcode / Android Studio op machine waar je deployed)
- iOS Info.plist aanvullen met NSAllowsLocalNetworking + NSLocalNetworkUsageDescription + NSBonjourServices (zie CLAUDE.md)
- Testen op echt device (browser dev werkt niet vanwege CORS op Sonos)
