# SonoRadio Rust API (Tauri invoke)

Alle object keys zijn `camelCase`. Fouten worden als Tauri-command errors teruggegeven. Discovery zendt `speakers-updated` met `Speaker[]`.

| Command | Argumenten | Return |
|---|---|---|
| `discover` | geen | `Speaker[]` |
| `speakers` | geen | `Speaker[]` |
| `groups` | `ip` | `ZoneGroup[]` |
| `play_station` | `ip,url,title,stationId?` | `void` |
| `stop` / `pause` | `ip` | `void` |
| `get_transport_state` | `ip` | `string` |
| `now_playing` | `ip` | `NowPlaying` |
| `get_volume` / `get_group_volume` | `ip` | `number` |
| `set_volume` / `set_group_volume` | `ip,volume` | `void` |
| `join` | `ip,coordinatorUuid` | `void` |
| `leave` | `ip` | `void` |
| `catalog_status` | geen | status object |
| `catalog_refresh` | geen | `void` |
| `search` | `query,country?,tag?,sort?,offset?,limit?` | `{stations:Station[],more:boolean}` |
| `countries` | geen | `{code,name,stationCount}[]` |
| `tags` | geen | `{name,stationCount}[]` |
| `my_stations` / `recent` | geen | `Station[]` |
| `add_favorite` / `add_own_stream` / `update_own_stream` | `station` | `void` |
| `remove_favorite` | `id` | `void` |
| `reorder_my_stations` | `ids:string[]` | `void` |
| `check_stream` | `url` | stream info |
| `list_alarms` | `ip` | `Alarm[]` |
| `create_alarm` | `ip,input` | alarm id |
| `update_alarm` | `ip,id,input` | `void` |
| `delete_alarm` | `ip,id` | `void` |
| `set_alarm_enabled` | `ip,alarm,enabled` | `void` |
| `get_schedule` | `roomUuid,ip` | `Schedule` met `links` (op speaker gereconstrueerd als lokaal ontbreekt) |
| `save_schedule` | `roomUuid,ip,schedule` | `void` (compileert en synchroniseert Sonos-wekkers) |
| `cleanup_schedule` | `ip,roomUuid` | `void` (verwijdert gekoppelde schemawekkers en lokale opslag) |
| `logo` | `url` | `{path,color}` of `null` |

`catalog_status` geeft `{ready,count,updatedAt?}` terug. `catalog_refresh` haalt stations en de volledige landenlijst op en zendt `catalog-updated` met `{phase,count?}` uit. `countries` geeft de gecachete Radio-Browser-landenlijst terug, met lokale landafleiding als terugval. `Station` bevat optioneel `place` (uit Radio-Browser `state`), `homepage` (opgeslagen in de lokale catalogustabel en toegevoegd met een compatibele migratie), `votes`, `clickcount` en `isOwn`. `check_stream` retourneert `StreamInfo` met `url`, `contentType`, optioneel `bitrate` en `codec`.

Types and typed invoke wrappers live in `src/lib/types.ts` and `src/lib/api.ts`.

Alarminvoer gebruikt `CreateAlarmInput` met `startTime`, `duration`, `recurrence`, `enabled`, `roomUUID`, `streamUrl`, `stationName`, `volume` en optioneel `includeLinkedZones`. Cached speakers worden bewaard in `app_data_dir/speakers.json`.

Catalogusdownload gebruikt de 10.000 populairste stations via `/json/stations/search`, filtert ongeldige codecs/HLS en gebruikt een lichte mirrorprobe (5 s) gevolgd door een downloadtimeout van 90 s. Een zoekopdracht combineert lokale FTS-resultaten met live resultaten, met ontdubbeling op stationuuid en URL.

Recurrence accepteert `ONCE`, `DAILY`, `WEEKDAYS`, `WEEKENDS` en `ON_<dagcijfers>` (0=zondag t/m 6=zaterdag, bijvoorbeeld `ON_135`). `recent` bevat maximaal één item per station-id en zet opnieuw afgespeelde zenders bovenaan.

`groups` parseert de escaped `ZoneGroupState`-XML die Sonos in de SOAP-response teruggeeft en retourneert alleen zichtbare groepsleden. De UI gebruikt de groep waarin de geselecteerde speaker zit voor `checkedIps`, en haalt playbackstatus plus groepsvolume op iedere drie seconden op zolang het venster zichtbaar is. `my_stations` seedt bij de eerste lege start een vaste Nederlandse selectie uit `curated.rs`; de `seeded`-KV-vlag voorkomt opnieuw vullen nadat de gebruiker alles heeft verwijderd.
