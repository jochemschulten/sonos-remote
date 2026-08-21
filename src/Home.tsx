import { useEffect, useRef, useState } from 'react';
import {
  IonContent,
  IonHeader,
  IonPage,
  IonToolbar,
  IonList,
  IonItem,
  IonLabel,
  IonButton,
  IonIcon,
  IonRange,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonNote,
  IonSpinner,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonToast,
  IonButtons,
  IonSearchbar,
  IonPopover,
  IonRadioGroup,
  IonRadio,
  IonTabBar,
  IonTabButton,
  IonModal
} from '@ionic/react';
import {
  play,
  stop,
  refresh,
  addCircleOutline,
  star,
  starOutline,
  alarm as alarmIcon,
  trash,
  create as editIcon,
  radio as radioIcon,
  playCircle,
  volumeHigh,
  chevronBack,
  gitNetworkOutline
} from 'ionicons/icons';
import { Preferences } from '@capacitor/preferences';
import ScheduleCard from './ScheduleCard';
import { isScheduleTitle } from './schedule';

import { STATIONS, Station, COUNTRIES, countryOf, CountryCode } from './stations';
import {
  RbStation,
  Playable,
  Page,
  GENRES,
  DISCOVER_COUNTRIES,
  searchPage,
  topStations,
  toPlayable,
} from './radioBrowser';
import {
  Speaker,
  NowPlaying,
  Alarm,
  Recurrence,
  ZoneGroup,
  discover,
  checkSpeaker,
  playRadio,
  stop as sonosStop,
  getNowPlaying,
  getZoneGroupState,
  joinGroup,
  leaveGroup,
  getGroupVolume,
  setGroupVolume,
  listAlarms,
  createAlarm,
  updateAlarm,
  deleteAlarm,
  setAlarmEnabled,
  timesToDuration,
  durationToStop
} from './sonos';

const PREF_SPEAKERS = 'speakers';
const PREF_SELECTED = 'selectedIp';
const PREF_CUSTOM = 'customStations';
const PREF_FAVORITES = 'favoriteUrls';
const PREF_VIEW = 'browseView';
const PREF_RECENT = 'recentUrls';
const PREF_KNOWN = 'knownStations';
const PREF_RBCACHE = 'rbCache';
const RBCACHE_MAX_KEYS = 16; // hoeveel views (genre/land/top/zoek) we bewaren
const RECENT_MAX = 5;

// Een afspeelbare rij: curated Station (met land) óf een radio-browser-zender
// (met favicon, zonder vast land). Gedeeld door de rij-render, favorieten en recent.
type RowStation = Playable & { country?: CountryCode };

// Welke "map" toont de Zenders-tab. 'picker' = landenlijst, anders een
// landcode of de virtuele groepen 'fav' / 'recent'.
type BrowseView =
  | 'picker'
  | 'fav'
  | 'recent'
  | 'genres'
  | 'countries'
  | 'top'
  | CountryCode
  | `g:${string}` // radio-browser genre (tag)
  | `c:${string}`; // radio-browser land (countrycode)

type CustomStation = Station;

export default function Home() {
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [selectedIp, setSelectedIp] = useState<string>('');
  const [groups, setGroups] = useState<ZoneGroup[]>([]);
  const [groupEditOpen, setGroupEditOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [manualIp, setManualIp] = useState('');
  const [customSubnet, setCustomSubnet] = useState('');
  const [volume, setVolumeState] = useState(20);
  const [busy, setBusy] = useState(false);
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
  const [customStations, setCustomStations] = useState<CustomStation[]>([]);
  const [newStationName, setNewStationName] = useState('');
  const [newStationUrl, setNewStationUrl] = useState('');
  const [toast, setToast] = useState<string>('');
  const [hydrated, setHydrated] = useState(false);
  const autoScanned = useRef(false);
  const [showAddSpeaker, setShowAddSpeaker] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [showAddStation, setShowAddStation] = useState(false);
  const [view, setView] = useState<BrowseView>('picker');
  const [recent, setRecent] = useState<string[]>([]);
  // Radio-browser (live catalogus)
  const [knownStations, setKnownStations] = useState<Record<string, Playable>>({});
  const [rbResults, setRbResults] = useState<RbStation[]>([]);
  const [rbMore, setRbMore] = useState(false);
  const [rbLoading, setRbLoading] = useState(false);
  const [rbLoadingMore, setRbLoadingMore] = useState(false);
  const [rbError, setRbError] = useState('');
  // Persistente cache per view/zoekopdracht (opgeslagen in Preferences): terug-navigeren
  // en herstart tonen instant het laatst-geladen resultaat; op de achtergrond wordt
  // ververst (stale-while-revalidate). `offset` = server-offset voor 'meer laden'.
  const rbCache = useRef<Record<string, { stations: RbStation[]; offset: number; more: boolean }>>({});
  const [speakerPopoverOpen, setSpeakerPopoverOpen] = useState(false);
  const [tab, setTab] = useState<'now' | 'browse' | 'alarms'>('now');
  const [lastStation, setLastStation] = useState<RowStation | null>(null);

  // Alarms
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [showAlarmForm, setShowAlarmForm] = useState(false);
  const [editingAlarmId, setEditingAlarmId] = useState<string | null>(null);
  const [alarmStationUrl, setAlarmStationUrl] = useState<string>('');
  const [alarmStart, setAlarmStart] = useState('07:30');
  const [alarmStop, setAlarmStop] = useState('08:00');
  const [alarmRecurrence, setAlarmRecurrence] = useState<Recurrence>('DAILY');
  const [alarmVolume, setAlarmVolume] = useState(20);

  // Load persisted state
  useEffect(() => {
    (async () => {
      const sp = await Preferences.get({ key: PREF_SPEAKERS });
      // Toon de cache meteen (snel gevoel); de auto-scan verifieert direct daarna
      // welke speakers écht bereikbaar zijn en ruimt de rest op (zie handleScan).
      const loaded: Speaker[] = sp.value ? JSON.parse(sp.value) : [];
      setSpeakers(loaded);

      const sel = await Preferences.get({ key: PREF_SELECTED });
      if (sel.value && loaded.some((s) => s.ip === sel.value)) setSelectedIp(sel.value);
      const cs = await Preferences.get({ key: PREF_CUSTOM });
      if (cs.value) setCustomStations(JSON.parse(cs.value));
      const fav = await Preferences.get({ key: PREF_FAVORITES });
      if (fav.value) setFavorites(JSON.parse(fav.value));
      const rc = await Preferences.get({ key: PREF_RECENT });
      if (rc.value) setRecent(JSON.parse(rc.value));
      const kn = await Preferences.get({ key: PREF_KNOWN });
      if (kn.value) setKnownStations(JSON.parse(kn.value));
      const rbc = await Preferences.get({ key: PREF_RBCACHE });
      if (rbc.value) {
        try {
          const parsed = JSON.parse(rbc.value);
          // Alleen entries in het huidige formaat ({stations,offset,more}) behouden.
          const clean: Record<string, { stations: RbStation[]; offset: number; more: boolean }> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (v && Array.isArray((v as { stations?: unknown }).stations)) {
              clean[k] = v as { stations: RbStation[]; offset: number; more: boolean };
            }
          }
          rbCache.current = clean;
        } catch {
          /* corrupte cache negeren */
        }
      }
      const vw = await Preferences.get({ key: PREF_VIEW });
      if (vw.value) setView(vw.value as BrowseView);
      setHydrated(true);
    })();
  }, []);

  // Forceer bij elke start een verse discovery. Zo weerspiegelt de lijst altijd
  // het huidige netwerk: speakers van een andere locatie worden door de scan
  // opgeruimd (zie pruning in handleScan), ook als er nog opgeslagen speakers zijn.
  useEffect(() => {
    if (!hydrated || autoScanned.current) return;
    autoScanned.current = true;
    handleScan();
  }, [hydrated]);

  // Persist speakers — pas na hydratie, anders overschrijft de initiële lege
  // state de opgeslagen lijst vóór de load-effect 'm gelezen heeft.
  useEffect(() => {
    if (hydrated) Preferences.set({ key: PREF_SPEAKERS, value: JSON.stringify(speakers) });
  }, [speakers, hydrated]);

  useEffect(() => {
    if (selectedIp) Preferences.set({ key: PREF_SELECTED, value: selectedIp });
  }, [selectedIp]);

  useEffect(() => {
    if (hydrated) Preferences.set({ key: PREF_CUSTOM, value: JSON.stringify(customStations) });
  }, [customStations, hydrated]);

  useEffect(() => {
    if (hydrated) Preferences.set({ key: PREF_FAVORITES, value: JSON.stringify(favorites) });
  }, [favorites, hydrated]);

  useEffect(() => {
    if (hydrated) Preferences.set({ key: PREF_RECENT, value: JSON.stringify(recent) });
  }, [recent, hydrated]);

  useEffect(() => {
    if (hydrated) Preferences.set({ key: PREF_KNOWN, value: JSON.stringify(knownStations) });
  }, [knownStations, hydrated]);

  const RB_PAGE = 50; // pagina-grootte voor infinite scroll

  // Schrijf een view-resultaat naar de persistente cache (LRU: houd de laatste N views).
  function persistRbCache(key: string, entry: { stations: RbStation[]; offset: number; more: boolean }) {
    const cur = rbCache.current;
    if (cur[key]) delete cur[key];
    cur[key] = entry;
    const keys = Object.keys(cur);
    if (keys.length > RBCACHE_MAX_KEYS) {
      for (const k of keys.slice(0, keys.length - RBCACHE_MAX_KEYS)) delete cur[k];
    }
    Preferences.set({ key: PREF_RBCACHE, value: JSON.stringify(cur) }).catch(() => {});
  }

  // Bepaal voor de huidige view/zoekopdracht: cache-key, hoe je een pagina laadt, of
  // paginering zin heeft, en of het resultaat te cachen is (zoekopdrachten niet). In een
  // genre/land-view filtert de zoekbalk BINNEN dat genre/land; anders globaal.
  const rbContext = (): {
    key: string;
    load: ((offset: number) => Promise<Page>) | null;
    paged: boolean;
    cacheable: boolean;
  } => {
    const q = search.trim();
    const name = q.length >= 1 ? q : undefined;
    const v = view as string;
    if (v.startsWith('g:')) {
      const tag = v.slice(2);
      return {
        key: name ? `g:${tag}|${name.toLowerCase()}` : `g:${tag}`,
        load: (o) => searchPage({ tag, name, limit: RB_PAGE, offset: o }),
        paged: true,
        cacheable: !name,
      };
    }
    if (v.startsWith('c:')) {
      const cc = v.slice(2);
      return {
        key: name ? `c:${cc}|${name.toLowerCase()}` : `c:${cc}`,
        load: (o) => searchPage({ countrycode: cc, name, limit: RB_PAGE, offset: o }),
        paged: true,
        cacheable: !name,
      };
    }
    // Globale naam-zoek (buiten een genre/land).
    if (q.length >= 2)
      return {
        key: `s:${q.toLowerCase()}`,
        load: (o) => searchPage({ name: q, limit: RB_PAGE, offset: o }),
        paged: true,
        cacheable: false,
      };
    if (v === 'top')
      return {
        key: 'top',
        load: () => topStations(60).then((s) => ({ stations: s, more: false })),
        paged: false,
        cacheable: true,
      };
    return { key: '', load: null, paged: false, cacheable: false };
  };

  // Warm de 'Wereldwijd populair'-lijst op de achtergrond op, zodat Ontdek de eerste
  // keer al instant is (daarna sowieso via de persistente cache).
  useEffect(() => {
    if (!hydrated || rbCache.current['top']) return;
    topStations(60)
      .then((s) => persistRbCache('top', { stations: s, offset: 0, more: false }))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Laad de eerste pagina voor de huidige zoekopdracht / genre / land / top.
  useEffect(() => {
    const q = search.trim();
    const { key, load, cacheable } = rbContext();
    if (!load) {
      setRbResults([]);
      setRbMore(false);
      setRbError('');
      setRbLoading(false);
      return;
    }
    let cancelled = false;
    const cached = cacheable ? rbCache.current[key] : undefined;
    // Toon meteen de cache (instant); alleen spinnen als er nog niets is.
    setRbResults(cached?.stations ?? []);
    setRbMore(cached?.more ?? false);
    setRbError('');
    setRbLoading(!cached);
    const t = window.setTimeout(() => {
      load(0)
        .then((page) => {
          if (cancelled) return;
          if (cacheable) persistRbCache(key, { stations: page.stations, offset: RB_PAGE, more: page.more });
          setRbResults(page.stations);
          setRbMore(page.more);
          setRbLoading(false);
        })
        .catch((e) => {
          if (cancelled) return;
          // Storing: hou de cache als die er is, anders toon de fout.
          if (cacheable && rbCache.current[key]) {
            setRbResults(rbCache.current[key].stations);
            setRbMore(rbCache.current[key].more);
            setRbError('');
          } else {
            setRbError((e as Error).message);
            setRbResults([]);
            setRbMore(false);
          }
          setRbLoading(false);
        });
    }, q ? 300 : 0); // korte debounce tijdens typen
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, search]);

  // Volgende pagina laden (infinite scroll). Dedupt op URL en werkt de cache bij.
  async function loadMoreRb() {
    const { key, load, paged, cacheable } = rbContext();
    if (!load || !paged || !rbMore || rbLoadingMore) return;
    setRbLoadingMore(true);
    try {
      const offset = (cacheable ? rbCache.current[key]?.offset : undefined) ?? rbResults.length;
      const page = await load(offset);
      const have = new Set(rbResults.map((s) => s.url));
      const merged = [...rbResults, ...page.stations.filter((s) => !have.has(s.url))];
      setRbResults(merged);
      setRbMore(page.more);
      if (cacheable) persistRbCache(key, { stations: merged, offset: offset + RB_PAGE, more: page.more });
    } catch {
      // laat het bij wat er is; volgende scroll probeert opnieuw
    } finally {
      setRbLoadingMore(false);
    }
  }

  useEffect(() => {
    if (hydrated) Preferences.set({ key: PREF_VIEW, value: view });
  }, [view, hydrated]);

  // Sync (groeps)volume when the focused group changes
  useEffect(() => {
    if (!selectedIp) return;
    getGroupVolume(selectedIp).then(setVolumeState).catch(() => {});
  }, [selectedIp]);

  // Poll de zone-topologie (welke speakers zijn gegroepeerd) elke 5s + direct.
  // Zo weerspiegelt de app altijd de echte Sonos-staat, ook groepen die elders
  // (officiële app, hardware, wekker) gemaakt zijn.
  const refreshGroups = async (fromIp?: string) => {
    const ip = fromIp || selectedIp || speakers[0]?.ip;
    if (!ip) return;
    try {
      setGroups(await getZoneGroupState(ip));
    } catch {
      // negeer — behoud laatst bekende groepen
    }
  };
  useEffect(() => {
    if (!hydrated || speakers.length === 0) return;
    let cancelled = false;
    const tick = async () => {
      const ip = selectedIp || speakers[0].ip;
      try {
        const g = await getZoneGroupState(ip);
        if (!cancelled) setGroups(g);
      } catch {
        // negeer netwerkfouten tijdens polling
      }
    };
    tick();
    const id = window.setInterval(tick, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, speakers.length, selectedIp]);

  // Houd selectedIp altijd op de coordinator van z'n groep. Als de gefocuste
  // speaker follower wordt, verwijst selectedIp door naar de coordinator zodat
  // afspelen/volume/nu-speelt op de hele groep werken.
  useEffect(() => {
    if (!groups.length || !selectedIp) return;
    const g = groups.find((grp) => grp.members.some((m) => m.ip === selectedIp));
    if (g && g.coordinatorIp && g.coordinatorIp !== selectedIp) {
      setSelectedIp(g.coordinatorIp);
    }
  }, [groups, selectedIp]);

  // Re-probe geselecteerde speaker wanneer UUID ontbreekt (oude opslag voor schemawijziging)
  useEffect(() => {
    if (!hydrated || !selectedIp) return;
    const sp = speakers.find((s) => s.ip === selectedIp);
    if (sp && !sp.uuid) {
      checkSpeaker(selectedIp).then((updated) => {
        if (updated) setSpeakers((prev) => mergeSpeakers(prev, [updated]));
      });
    }
  }, [hydrated, selectedIp, speakers]);

  // Load alarms when speaker changes
  useEffect(() => {
    if (!selectedIp) {
      setAlarms([]);
      return;
    }
    listAlarms(selectedIp).then(setAlarms).catch(() => setAlarms([]));
  }, [selectedIp]);

  // Poll now-playing every 5s while a speaker is selected
  useEffect(() => {
    if (!selectedIp) {
      setNowPlaying(null);
      return;
    }
    let cancelled = false;
    const tick = async () => {
      try {
        const np = await getNowPlaying(selectedIp);
        if (!cancelled) setNowPlaying(np);
      } catch {
        // negeer netwerkfouten tijdens polling
      }
    };
    tick();
    const id = window.setInterval(tick, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [selectedIp]);

  async function handleScan() {
    setScanning(true);
    setScanProgress(0);
    // De gecachte lijst waartegen we reachability verifiëren (pre-scan snapshot).
    const cachedBefore = speakers;
    try {
      // STAP 1 — snel opschonen. Verifieer de cache met een directe probe (parallel,
      // ~1,5s) en gooi meteen weg wat hier niet reageert. Dit staat BEWUST vóór de
      // trage volledige subnet-scan, anders zie je bij het openen seconden(lang) de
      // spook-speakers van een ander netwerk terwijl de scan nog draait.
      // Reachability i.p.v. subnet-prefix: thuis én kantoor kunnen 192.168.1.x zijn.
      let base = cachedBefore;
      if (cachedBefore.length) {
        base = (
          await Promise.all(cachedBefore.map((s) => checkSpeaker(s.ip).then((r) => (r ? s : null))))
        ).filter((s): s is Speaker => s !== null);
        setSpeakers(base);
        setSelectedIp((cur) => (base.some((s) => s.ip === cur) ? cur : base[0]?.ip ?? ''));
      }

      // STAP 2 — volledige scan voor nieuwe speakers op dit netwerk.
      const found = await discover(
        (done, total) => setScanProgress(Math.round((done / total) * 100)),
        customSubnet || undefined,
        (sp) => {
          // Toon de speaker meteen + selecteer de eerste, zonder op de hele scan te wachten
          setSpeakers((prev) => mergeSpeakers(prev, [sp]));
          setSelectedIp((cur) => cur || sp.ip);
        }
      );
      const finalList = mergeSpeakers(base, found);
      setSpeakers(finalList);
      setSelectedIp((cur) => (finalList.some((s) => s.ip === cur) ? cur : found[0]?.ip ?? finalList[0]?.ip ?? ''));
      if (finalList.length === 0) {
        setToast('Geen Sonos op dit netwerk gevonden. Probeer handmatig IP toevoegen.');
      } else {
        setToast(`${finalList.length} speaker(s) op dit netwerk.`);
      }
    } catch (e) {
      setToast(`Scan mislukt: ${(e as Error).message}`);
    } finally {
      setScanning(false);
    }
  }

  async function handleAddManual() {
    if (!manualIp.trim()) return;
    setBusy(true);
    try {
      const sp = await checkSpeaker(manualIp.trim());
      if (sp) {
        setSpeakers((prev) => mergeSpeakers(prev, [sp]));
        if (!selectedIp) setSelectedIp(sp.ip);
        setManualIp('');
        setToast(`Toegevoegd: ${sp.room}`);
      } else {
        setToast('Geen Sonos op dat IP gevonden.');
      }
    } catch (e) {
      setToast(`Fout: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  // Verwijder een speaker uit de lijst (bv. verhuisd IP / uitgezet toestel).
  function removeSpeaker(ip: string) {
    const remaining = speakers.filter((s) => s.ip !== ip);
    setSpeakers(remaining);
    if (selectedIp === ip) setSelectedIp(remaining[0]?.ip ?? '');
  }

  // Onthoud een radio-browser-zender zodat favorieten/recent 'm later kunnen tonen
  // (curated zenders staan al in allStations en hoeven niet in de cache).
  function rememberStation(s: RowStation) {
    if (STATIONS.some((c) => c.url === s.url) || customStations.some((c) => c.url === s.url)) return;
    setKnownStations((prev) =>
      prev[s.url] ? prev : { ...prev, [s.url]: { name: s.name, url: s.url, favicon: s.favicon } }
    );
  }

  async function handlePlay(station: RowStation) {
    if (!selectedIp) {
      setToast('Selecteer eerst een speaker.');
      return;
    }
    setLastStation(station);
    rememberStation(station);
    setRecent((prev) => [station.url, ...prev.filter((u) => u !== station.url)].slice(0, RECENT_MAX));
    setBusy(true);
    try {
      await playRadio(selectedIp, station.url, station.name);
      // Direct refreshen voor snelle feedback (anders pas na 5s poll)
      setTimeout(() => getNowPlaying(selectedIp).then(setNowPlaying).catch(() => {}), 800);
    } catch (e) {
      const msg = (e as Error).message;
      // Onbereikbaar (proxy 502 / time-out / dood IP)? Herverifieer en ruim de
      // speaker op als hij echt weg is — dan sturen we niet blijvend naar een dood IP.
      if (/\b502\b|time-out|Failed to fetch|NetworkError/i.test(msg)) {
        const still = await checkSpeaker(selectedIp).catch(() => null);
        if (!still) {
          const dead = speakers.find((s) => s.ip === selectedIp);
          removeSpeaker(selectedIp);
          setToast(`${dead?.room ?? 'Speaker'} (${selectedIp}) onbereikbaar, verwijderd. Scan opnieuw.`);
          return;
        }
      }
      setToast(`Afspelen mislukt: ${msg}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleStop() {
    if (!selectedIp) return;
    setBusy(true);
    try {
      await sonosStop(selectedIp);
      setNowPlaying((prev) => (prev ? { ...prev, state: 'STOPPED' } : null));
    } catch (e) {
      setToast(`Stop mislukt: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleResume() {
    // Hervat de laatst gespeelde zender (of, als die onbekend is, de zender die de
    // speaker nog geladen heeft); anders stuur de gebruiker naar de zenderlijst.
    const target = lastStation ?? allStations.find((s) => s.name === nowPlaying?.stationName);
    if (!target) {
      setTab('browse');
      return;
    }
    await handlePlay(target);
  }

  async function handleVolume(v: number) {
    setVolumeState(v);
    if (!selectedIp) return;
    try {
      await setGroupVolume(selectedIp, v);
    } catch {
      // negeer korte fouten tijdens slepen
    }
  }

  // Voeg een speaker toe aan de gefocuste groep of haal 'm eruit (checkbox-sheet).
  async function handleToggleMember(speaker: Speaker) {
    if (speaker.ip === selectedIp) return; // coordinator zelf — anker, niet togglen
    const focused = groups.find((g) => g.members.some((m) => m.ip === selectedIp));
    const coordinatorUuid = focused?.coordinatorUuid ?? selectedSpeaker?.uuid;
    if (!coordinatorUuid) {
      setToast('Coordinator-UUID onbekend — scan opnieuw.');
      return;
    }
    const inGroup = !!focused?.members.some((m) => m.ip === speaker.ip);
    setBusy(true);
    try {
      if (inGroup) {
        await leaveGroup(speaker.ip);
      } else {
        await joinGroup(speaker.ip, coordinatorUuid);
      }
      // Sonos is even consistent-eventueel; kleine pauze, dan opnieuw uitlezen.
      await new Promise((r) => setTimeout(r, 400));
      await refreshGroups();
    } catch (e) {
      setToast(`Groep aanpassen mislukt: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  function handleAddCustom() {
    if (!newStationName.trim() || !newStationUrl.trim()) return;
    setCustomStations((prev) => [...prev, { name: newStationName.trim(), url: newStationUrl.trim(), country: 'INT' }]);
    setNewStationName('');
    setNewStationUrl('');
  }

  function handleRemoveCustom(url: string) {
    setCustomStations((prev) => prev.filter((s) => s.url !== url));
  }

  function toggleFavorite(url: string) {
    setFavorites((prev) => (prev.includes(url) ? prev.filter((u) => u !== url) : [...prev, url]));
  }

  // -------- Alarms (op de geselecteerde speaker) --------
  const selectedSpeaker = speakers.find((s) => s.ip === selectedIp);

  // -------- Groepen (afgeleid van de zone-topologie) --------
  // De gefocuste groep = de groep die de geselecteerde (coordinator-)speaker bevat.
  const focusedGroup = groups.find((g) => g.members.some((m) => m.ip === selectedIp));
  const focusedSize = focusedGroup?.members.length ?? 1;
  const isGroup = focusedSize > 1;
  // Label voor kamer-balk/eyebrow: "Kantoor" of "Kantoor +1".
  const focusedLabel =
    (focusedGroup?.room ?? selectedSpeaker?.room ?? 'Sonos') + (isGroup ? ` +${focusedSize - 1}` : '');
  // Chips = groepen (elke losse speaker is een groep van één). Val terug op de
  // platte speakerlijst zolang de topologie nog niet geladen is.
  const roomChips =
    groups.length > 0
      ? groups.map((g) => ({
          key: g.coordinatorIp,
          coordinatorIp: g.coordinatorIp,
          label: g.room + (g.members.length > 1 ? ` +${g.members.length - 1}` : ''),
          extra: g.members.length - 1
        }))
      : speakers.map((s) => ({ key: s.ip, coordinatorIp: s.ip, label: s.room, extra: 0 }));

  // Wekkers die bij het dagschema horen staan in de schema-kaart, niet in de losse lijst.
  const alarmTitle = (a: Alarm) => a.programMetaData.match(/<dc:title>([^<]*)<\/dc:title>/)?.[1] ?? '';
  const manualAlarms = alarms.filter((a) => !isScheduleTitle(alarmTitle(a)));
  const scheduleAlarmCount = alarms.length - manualAlarms.length;

  async function refreshAlarms() {
    if (!selectedIp) return;
    try {
      setAlarms(await listAlarms(selectedIp));
    } catch (e) {
      setToast(`Alarms ophalen mislukt: ${(e as Error).message}`);
    }
  }

  function openCreateAlarmForm() {
    setEditingAlarmId(null);
    setAlarmStationUrl(favorites[0] ?? allStations[0]?.url ?? '');
    setAlarmStart('07:30');
    setAlarmStop('08:00');
    setAlarmRecurrence('DAILY');
    setAlarmVolume(20);
    setShowAlarmForm(true);
  }

  function openEditAlarmForm(a: Alarm) {
    setEditingAlarmId(a.id);
    // Match programURI (x-rincon-mp3radio://...) terug naar een bekende zender
    const stripped = a.programURI.replace(/^x-rincon-mp3radio:\/\//, '');
    const matched = allStations.find((s) =>
      a.programURI.includes(s.url.replace(/^https?:\/\//, '')) || stripped.includes(s.url.replace(/^https?:\/\//, ''))
    );
    setAlarmStationUrl(matched?.url ?? a.programURI);
    setAlarmStart(a.startTime.slice(0, 5));
    const stopHHMM = a.duration && a.duration !== '00:00:00'
      ? durationToStop(a.startTime.slice(0, 5), a.duration.slice(0, 5))
      : a.startTime.slice(0, 5);
    setAlarmStop(stopHHMM);
    setAlarmRecurrence((a.recurrence as Recurrence) ?? 'DAILY');
    setAlarmVolume(a.volume);
    setShowAlarmForm(true);
  }

  async function handleSaveAlarm() {
    if (!selectedIp || !selectedSpeaker?.uuid) {
      setToast('Speaker UUID onbekend — scan opnieuw.');
      return;
    }
    if (!alarmStationUrl) {
      setToast('Kies een zender voor het alarm.');
      return;
    }
    const station = allStations.find((s) => s.url === alarmStationUrl);
    if (!station) {
      setToast('Zender niet gevonden in lijst.');
      return;
    }
    setBusy(true);
    try {
      const input = {
        startTime: `${alarmStart}:00`,
        duration: timesToDuration(alarmStart, alarmStop),
        recurrence: alarmRecurrence,
        enabled: true,
        roomUUID: selectedSpeaker.uuid,
        streamUrl: station.url,
        stationName: station.name,
        volume: alarmVolume
      };
      console.log(`[alarm] ${editingAlarmId ? 'update' : 'create'} input:`, {
        ...input,
        volume: input.volume,
        startTime: input.startTime,
        duration: input.duration
      });
      if (editingAlarmId) {
        await updateAlarm(selectedIp, editingAlarmId, input);
        setToast(`Alarm bijgewerkt: ${alarmStart} → ${alarmStop} · vol ${input.volume}`);
      } else {
        await createAlarm(selectedIp, input);
        setToast(`Alarm aangemaakt: ${alarmStart} → ${alarmStop} · vol ${input.volume}`);
      }
      await refreshAlarms();
      setShowAlarmForm(false);
      setEditingAlarmId(null);
    } catch (e) {
      setToast(`Alarm opslaan mislukt: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleAlarm(a: Alarm) {
    if (!selectedIp) return;
    try {
      await setAlarmEnabled(selectedIp, a, !a.enabled);
      await refreshAlarms();
    } catch (e) {
      setToast(`Toggle mislukt: ${(e as Error).message}`);
    }
  }

  async function handleDeleteAlarm(id: string) {
    if (!selectedIp) return;
    setBusy(true);
    try {
      await deleteAlarm(selectedIp, id);
      await refreshAlarms();
      setToast('Alarm verwijderd.');
    } catch (e) {
      setToast(`Verwijderen mislukt: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const allStations = [...STATIONS, ...customStations];
  const isFavorite = (url: string) => favorites.includes(url);
  const byUrl = new Map(allStations.map((s) => [s.url, s]));
  const searching = search.trim().length > 0;

  // Zit je in een genre/land-view? Dan blijft dat filter actief tijdens het zoeken:
  // de zoekbalk filtert BINNEN dat genre/land (scoped), i.p.v. de globale zoeklijst.
  const inGenreOrCountry = (view as string).startsWith('g:') || (view as string).startsWith('c:');
  const showRbList = inGenreOrCountry || (view === 'top' && !searching);
  const showGlobalSearch = searching && !inGenreOrCountry;

  const countByCountry = (code: CountryCode) =>
    allStations.filter((s) => s.country === code).length;

  // Resolve een opgeslagen URL naar een toonbare zender: curated óf onthouden
  // radio-browser-zender (voor favorieten/recent).
  const resolveStation = (u: string): RowStation | undefined => byUrl.get(u) ?? knownStations[u];

  // Curated zenders voor de huidige view (zoeken: curated matches; radio-browser
  // resultaten worden apart via rbResults getoond).
  const visibleStations: RowStation[] = (() => {
    const q = search.trim().toLowerCase();
    if (q) {
      return allStations.filter(
        (s) => s.name.toLowerCase().includes(q) || s.url.toLowerCase().includes(q)
      );
    }
    if (view === 'fav') {
      return favorites.map(resolveStation).filter((s): s is RowStation => !!s);
    }
    if (view === 'recent') {
      return recent.map(resolveStation).filter((s): s is RowStation => !!s);
    }
    if (view === 'picker' || view === 'genres' || view === 'countries' || view === 'top') return [];
    if ((view as string).startsWith('g:') || (view as string).startsWith('c:')) return [];
    return allStations.filter((s) => s.country === view);
  })();

  // Titel van de huidige (niet-picker) view, voor de terug-balk.
  const viewTitle = (() => {
    const v = view as string;
    if (view === 'fav') return 'Favorieten';
    if (view === 'recent') return 'Recent';
    if (view === 'genres') return 'Genres';
    if (view === 'countries') return 'Landen wereldwijd';
    if (view === 'top') return '🔥 Wereldwijd populair';
    if (v.startsWith('g:')) {
      const g = GENRES.find((x) => x.tag === v.slice(2));
      return g ? `${g.emoji} ${g.label}` : v.slice(2);
    }
    if (v.startsWith('c:')) {
      const c = DISCOVER_COUNTRIES.find((x) => x.cc === v.slice(2));
      return c ? `${c.flag} ${c.name}` : v.slice(2);
    }
    if (view === 'picker') return '';
    return `${countryOf(view as CountryCode).flag} ${countryOf(view as CountryCode).name}`;
  })();

  // Eén stationrij — herbruikt in picker-views én zoekresultaten.
  const renderStationRow = (s: RowStation, opts: { showFlag?: boolean; subtitle?: string } = {}) => {
    const on = nowPlaying?.state === 'PLAYING' && nowPlaying.stationName === s.name;
    return (
      <div
        key={s.url}
        className={`sr-station-row${on ? ' on' : ''}`}
        onClick={() => !busy && selectedIp && handlePlay(s)}
      >
        <div className="sr-play">
          {on ? (
            <IonIcon icon={volumeHigh} />
          ) : s.favicon ? (
            <img
              className="sr-thumb"
              src={s.favicon}
              alt=""
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          ) : (
            <IonIcon icon={play} />
          )}
        </div>
        <div className="sr-meta">
          <div className="sr-name">{s.name}</div>
          <div className="sr-url">
            {opts.showFlag && s.country && (
              <span style={{ marginRight: 6 }}>{countryOf(s.country).flag}</span>
            )}
            {opts.subtitle ?? s.url}
          </div>
        </div>
        <button
          className="sr-fav"
          style={{ color: isFavorite(s.url) ? 'var(--ion-color-primary)' : '#74778b' }}
          onClick={(e) => {
            e.stopPropagation();
            rememberStation(s);
            toggleFavorite(s.url);
          }}
          aria-label={isFavorite(s.url) ? 'Verwijder uit favorieten' : 'Toevoegen aan favorieten'}
        >
          <IonIcon icon={isFavorite(s.url) ? star : starOutline} />
        </button>
        {customStations.some((c) => c.url === s.url) && (
          <button
            className="sr-fav"
            style={{ color: 'var(--ion-color-danger)' }}
            onClick={(e) => {
              e.stopPropagation();
              handleRemoveCustom(s.url);
            }}
            aria-label="Eigen zender verwijderen"
          >
            <IonIcon icon={trash} />
          </button>
        )}
      </div>
    );
  };

  // Radio-browser-zender als rij (favicon + land · codec-subtitel).
  const renderRbRow = (s: RbStation) => {
    const bits: string[] = [];
    if (s.country) bits.push(s.country);
    if (s.codec) bits.push(s.bitrate ? `${s.codec} ${s.bitrate}k` : s.codec);
    return renderStationRow(toPlayable(s), { subtitle: bits.join(' · ') || s.url });
  };

  // Radio-browser-resultaten dedupt tegen curated matches (op URL), voor zoeken.
  const rbFiltered = rbResults.filter((r) => !visibleStations.some((s) => s.url === r.url));

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <span className="sr-brand">
              <img src="/icon.svg" alt="" />
              SonoRadio
            </span>
          </IonButtons>
          <IonButtons slot="end">
            <IonButton id="speaker-trigger" fill="clear" onClick={() => setSpeakerPopoverOpen(true)} aria-label="Speakers beheren">
              {scanning ? <IonSpinner name="dots" /> : <IonIcon icon={refresh} slot="icon-only" />}
            </IonButton>
          </IonButtons>
        </IonToolbar>

        {/* Kamer-/groep-balk — de actieve groep is de context voor alles eronder */}
        {speakers.length > 0 && (
          <IonToolbar>
            <div className="sr-roombar">
              <div className="sr-rooms">
                {roomChips.map((chip) => {
                  const active = chip.coordinatorIp === selectedIp;
                  const playingHere = active && !!nowPlaying && nowPlaying.state === 'PLAYING';
                  return (
                    <button
                      key={chip.key}
                      className={`sr-room${active ? ' active' : ''}`}
                      onClick={() => setSelectedIp(chip.coordinatorIp)}
                    >
                      {playingHere && <span className="sr-dot" />}
                      {chip.extra > 0 ? chip.label.replace(/ \+\d+$/, '') : chip.label}
                      {chip.extra > 0 && <span className="sr-count">+{chip.extra}</span>}
                    </button>
                  );
                })}
                <button className="sr-room add" onClick={() => setSpeakerPopoverOpen(true)}>
                  {scanning ? `Zoeken ${scanProgress}%` : '+'}
                </button>
              </div>
              {/* Groeperen kan pas met 2+ speakers; actief = er is al een groep gevormd */}
              {speakers.length > 1 && selectedIp && (
                <button
                  className={`sr-groupbtn${(focusedGroup?.members.length ?? 0) > 1 ? ' active' : ''}`}
                  onClick={() => setGroupEditOpen(true)}
                  aria-label="Groep bewerken"
                  title="Groep bewerken"
                >
                  <IonIcon icon={gitNetworkOutline} />
                </button>
              )}
            </div>
          </IonToolbar>
        )}
      </IonHeader>

      {/* Speaker-popover (rechtsboven) */}
      <IonPopover
        trigger="speaker-trigger"
        isOpen={speakerPopoverOpen}
        onDidDismiss={() => setSpeakerPopoverOpen(false)}
        showBackdrop={true}
        dismissOnSelect={false}
      >
        <IonContent>
          <IonList>
            {speakers.length === 0 && (
              <IonItem>
                <IonLabel>
                  <IonNote>Nog geen speaker — scan je netwerk of voeg een IP toe.</IonNote>
                </IonLabel>
              </IonItem>
            )}
            {speakers.length > 0 && (
              <IonRadioGroup
                value={selectedIp}
                onIonChange={(e) => {
                  setSelectedIp(e.detail.value);
                  setSpeakerPopoverOpen(false);
                }}
              >
                {speakers.map((s) => (
                  <IonItem key={speakerKey(s)}>
                    <IonRadio slot="start" value={s.ip} />
                    <IonLabel>
                      <h3>{s.room}</h3>
                      <p style={{ fontSize: 11, opacity: 0.6 }}>
                        {s.ip} · {s.modelName}
                      </p>
                    </IonLabel>
                    <IonButton
                      slot="end"
                      fill="clear"
                      color="medium"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeSpeaker(s.ip);
                        setToast(`${s.room} (${s.ip}) verwijderd.`);
                      }}
                    >
                      <IonIcon icon={trash} slot="icon-only" />
                    </IonButton>
                  </IonItem>
                ))}
              </IonRadioGroup>
            )}

            {scanning && (
              <IonItem>
                <IonSpinner slot="start" />
                <IonLabel>Zoeken… {scanProgress}%</IonLabel>
              </IonItem>
            )}
          </IonList>

          {!showAddSpeaker ? (
            <div style={{ padding: 8 }}>
              <IonButton expand="block" fill="clear" size="small" onClick={() => setShowAddSpeaker(true)}>
                <IonIcon icon={refresh} slot="start" />
                Scannen / IP toevoegen
              </IonButton>
            </div>
          ) : (
            <div style={{ padding: 8 }}>
              <div style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'flex-end' }}>
                <IonItem style={{ flex: 1 }}>
                  <IonLabel position="stacked">Subnet</IonLabel>
                  <IonInput
                    placeholder="192.168.1"
                    value={customSubnet}
                    onIonInput={(e) => setCustomSubnet(e.detail.value ?? '')}
                  />
                </IonItem>
                <IonButton size="small" onClick={handleScan} disabled={scanning}>
                  Scan
                </IonButton>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
                <IonItem style={{ flex: 1 }}>
                  <IonLabel position="stacked">IP</IonLabel>
                  <IonInput
                    placeholder="192.168.1.50"
                    value={manualIp}
                    onIonInput={(e) => setManualIp(e.detail.value ?? '')}
                  />
                </IonItem>
                <IonButton size="small" onClick={handleAddManual} disabled={busy}>
                  Voeg toe
                </IonButton>
              </div>
              <IonButton
                expand="block"
                fill="clear"
                size="small"
                color="medium"
                onClick={() => setShowAddSpeaker(false)}
                style={{ marginTop: 4 }}
              >
                Verbergen
              </IonButton>
            </div>
          )}
        </IonContent>
      </IonPopover>

      {/* Groep-editor — vink speakers aan om ze samen (in sync) te laten spelen */}
      <IonModal
        className="sr-group-sheet"
        isOpen={groupEditOpen}
        onDidDismiss={() => setGroupEditOpen(false)}
        initialBreakpoint={0.6}
        breakpoints={[0, 0.6, 0.9]}
      >
        <IonContent className="ion-padding">
          <div className="sr-form-title">Groep bewerken</div>
          <p className="sr-group-hint">
            Tik speakers aan om ze bij <b style={{ color: '#ffd9a3' }}>{selectedSpeaker?.room ?? 'de speaker'}</b> te
            voegen. Ze spelen dan dezelfde zender, in sync.
          </p>
          {speakers.map((s) => {
            const isCoord = s.ip === selectedIp;
            const inGroup = isCoord || !!focusedGroup?.members.some((m) => m.ip === s.ip);
            return (
              <button
                key={s.ip}
                className={`sr-spk${inGroup ? ' on' : ''}`}
                disabled={isCoord || busy}
                onClick={() => handleToggleMember(s)}
              >
                <div className="sr-spk-meta">
                  <div className="sr-spk-name">{s.room}</div>
                  <div className="sr-spk-sub">
                    {s.ip} · {s.modelName}
                  </div>
                </div>
                {isCoord ? <span className="sr-coord">coördinator</span> : <div className="sr-chk">✓</div>}
              </button>
            );
          })}
          <IonButton expand="block" style={{ marginTop: 10 }} onClick={() => setGroupEditOpen(false)}>
            Klaar
          </IonButton>
        </IonContent>
      </IonModal>

      <IonContent className="ion-padding">
        {/* ---- Tab: Nu — geen speaker ---- */}
        {tab === 'now' && !selectedIp && (
          <div className="sr-empty">
            <IonIcon icon={radioIcon} className="sr-empty-icon" />
            <p>Nog geen Sonos geselecteerd.</p>
            <IonButton size="small" onClick={() => setSpeakerPopoverOpen(true)}>
              <IonIcon icon={refresh} slot="start" />
              Sonos zoeken
            </IonButton>
          </div>
        )}

        {/* ---- Tab: Nu — now-playing hero + volume + transport ---- */}
        {tab === 'now' && selectedIp && (
          <>
            <div className={`sr-hero${nowPlaying?.state === 'PLAYING' ? ' playing' : ''}`}>
              <div className="sr-hero-glow" />
              {nowPlaying && nowPlaying.state !== 'STOPPED' ? (
                <>
                  <span className={`sr-eyebrow${nowPlaying.state === 'PLAYING' ? '' : ' idle'}`}>
                    {nowPlaying.state === 'PLAYING' && (
                      <span className="sr-eq">
                        <span />
                        <span />
                        <span />
                        <span />
                      </span>
                    )}
                    {nowPlaying.state === 'PLAYING' ? 'Speelt nu' : 'Gepauzeerd'} · {focusedLabel}
                  </span>
                  <h1 className="sr-station">{nowPlaying.stationName ?? 'Radio'}</h1>
                  {(nowPlaying.streamContent || nowPlaying.title) && (
                    <div className="sr-track">
                      {nowPlaying.streamContent
                        ? nowPlaying.streamContent
                        : `${nowPlaying.artist ? nowPlaying.artist + ' — ' : ''}${nowPlaying.title ?? ''}`}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <span className="sr-eyebrow idle">Stil · {focusedLabel}</span>
                  <div className="sr-hero-idle">Niets aan het afspelen. Kies een zender om te starten.</div>
                </>
              )}
            </div>

            <div className="sr-card sr-vol-card">
              <div className="sr-vol-top">
                <span className="sr-h2">
                  Volume{isGroup && <span className="sr-groupbadge">groep · {focusedSize}</span>}
                </span>
                <span className="sr-vol-val">{volume}</span>
              </div>
              <IonRange
                min={0}
                max={100}
                value={volume}
                onIonChange={(e) => handleVolume(e.detail.value as number)}
              />
            </div>

            <div className="sr-transport">
              {nowPlaying?.state === 'PLAYING' ? (
                <IonButton expand="block" fill="solid" className="sr-btn-stop" onClick={handleStop} disabled={busy}>
                  <IonIcon icon={stop} slot="start" />
                  Stop
                </IonButton>
              ) : (
                <IonButton
                  expand="block"
                  onClick={handleResume}
                  disabled={busy || (!lastStation && !nowPlaying?.stationName)}
                >
                  <IonIcon icon={play} slot="start" />
                  Afspelen
                </IonButton>
              )}
              <IonButton expand="block" fill="outline" onClick={() => setTab('browse')}>
                <IonIcon icon={radioIcon} slot="start" />
                Zenders
              </IonButton>
            </div>
          </>
        )}

        {/* ---- Tab: Zenders ---- */}
        {tab === 'browse' && (
        <section style={{ marginBottom: 24 }}>
          <IonSearchbar
            value={search}
            onIonInput={(e) => setSearch(e.detail.value ?? '')}
            placeholder={inGenreOrCountry ? `Zoek in ${viewTitle}...` : 'Zoek zender...'}
            debounce={150}
          />

          {/* Globaal zoeken — curated matches eerst, daarna live radio-browser (duizenden) */}
          {showGlobalSearch && (
            <div className="sr-list">
              {[...visibleStations]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((s) => renderStationRow(s, { showFlag: true }))}
              {rbFiltered.length > 0 && (
                <div className="sr-list-label">Meer via radio-browser</div>
              )}
              {rbFiltered.map((s) => renderRbRow(s))}
              {rbLoading && (
                <div className="sr-loading">
                  <IonSpinner name="dots" /> zoeken…
                </div>
              )}
              {!rbLoading && visibleStations.length === 0 && rbFiltered.length === 0 && (
                <div className="sr-empty">
                  <IonIcon icon={radioIcon} className="sr-empty-icon" />
                  <p>Geen zender gevonden voor "{search}".</p>
                </div>
              )}
              <IonInfiniteScroll
                disabled={!rbMore || rbLoading}
                onIonInfinite={async (e) => {
                  await loadMoreRb();
                  (e.target as HTMLIonInfiniteScrollElement).complete();
                }}
              >
                <IonInfiniteScrollContent loadingText="Meer zenders laden…" />
              </IonInfiniteScroll>
            </div>
          )}

          {/* Picker — Ontdek (radio-browser) + curated landen */}
          {!searching && view === 'picker' && (
            <div className="sr-list">
              {favorites.length > 0 && (
                <button className="sr-country-row" onClick={() => setView('fav')}>
                  <span className="sr-country-flag">★</span>
                  <span className="sr-country-name">Favorieten</span>
                  <span className="sr-country-count">{favorites.length}</span>
                </button>
              )}
              {recent.length > 0 && (
                <button className="sr-country-row" onClick={() => setView('recent')}>
                  <span className="sr-country-flag">↻</span>
                  <span className="sr-country-name">Recent</span>
                  <span className="sr-country-count">{recent.length}</span>
                </button>
              )}

              <div className="sr-list-label">Ontdek</div>
              <button className="sr-country-row" onClick={() => setView('genres')}>
                <span className="sr-country-flag">🎚️</span>
                <span className="sr-country-name">Genres</span>
                <IonIcon icon={chevronBack} style={{ transform: 'rotate(180deg)', opacity: 0.4 }} />
              </button>
              <button className="sr-country-row" onClick={() => setView('countries')}>
                <span className="sr-country-flag">🌍</span>
                <span className="sr-country-name">Landen wereldwijd</span>
                <IonIcon icon={chevronBack} style={{ transform: 'rotate(180deg)', opacity: 0.4 }} />
              </button>
              <button className="sr-country-row" onClick={() => setView('top')}>
                <span className="sr-country-flag">🔥</span>
                <span className="sr-country-name">Wereldwijd populair</span>
                <IonIcon icon={chevronBack} style={{ transform: 'rotate(180deg)', opacity: 0.4 }} />
              </button>

              <div className="sr-list-label">Aanbevolen</div>
              {COUNTRIES.slice()
                .sort((a, b) => a.order - b.order)
                .filter((c) => countByCountry(c.code) > 0)
                .map((c) => (
                  <button key={c.code} className="sr-country-row" onClick={() => setView(c.code)}>
                    <span className="sr-country-flag">{c.flag}</span>
                    <span className="sr-country-name">{c.name}</span>
                    <span className="sr-country-count">{countByCountry(c.code)}</span>
                  </button>
                ))}
            </div>
          )}

          {/* Genres-menu (radio-browser tags) */}
          {!searching && view === 'genres' && (
            <>
              <button className="sr-back-row" onClick={() => setView('picker')}>
                <IonIcon icon={chevronBack} />
                <span>Terug</span>
                <span className="sr-back-title">{viewTitle}</span>
              </button>
              <div className="sr-list">
                {GENRES.map((g) => (
                  <button key={g.tag} className="sr-country-row" onClick={() => setView(`g:${g.tag}`)}>
                    <span className="sr-country-flag">{g.emoji}</span>
                    <span className="sr-country-name">{g.label}</span>
                    <IonIcon icon={chevronBack} style={{ transform: 'rotate(180deg)', opacity: 0.4 }} />
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Landen-menu (radio-browser countrycode) */}
          {!searching && view === 'countries' && (
            <>
              <button className="sr-back-row" onClick={() => setView('picker')}>
                <IonIcon icon={chevronBack} />
                <span>Terug</span>
                <span className="sr-back-title">{viewTitle}</span>
              </button>
              <div className="sr-list">
                {DISCOVER_COUNTRIES.map((c) => (
                  <button key={c.cc} className="sr-country-row" onClick={() => setView(`c:${c.cc}`)}>
                    <span className="sr-country-flag">{c.flag}</span>
                    <span className="sr-country-name">{c.name}</span>
                    <IonIcon icon={chevronBack} style={{ transform: 'rotate(180deg)', opacity: 0.4 }} />
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Radio-browser zenderlijst (genre / land / top), alfabetisch. Zoeken filtert
              binnen dit genre/land (scoped) — de land/genre-context blijft actief. */}
          {showRbList && (
              <>
                <button
                  className="sr-back-row"
                  onClick={() =>
                    setView(
                      (view as string).startsWith('g:')
                        ? 'genres'
                        : (view as string).startsWith('c:')
                          ? 'countries'
                          : 'picker'
                    )
                  }
                >
                  <IonIcon icon={chevronBack} />
                  <span>Terug</span>
                  <span className="sr-back-title">{viewTitle}</span>
                </button>
                <div className="sr-list">
                  {rbLoading && (
                    <div className="sr-loading">
                      <IonSpinner name="dots" /> laden…
                    </div>
                  )}
                  {!rbLoading && rbError && (
                    <div className="sr-empty">
                      <IonIcon icon={radioIcon} className="sr-empty-icon" />
                      <p>Kon zenders niet laden. Controleer je internet.</p>
                    </div>
                  )}
                  {!rbLoading && !rbError && rbResults.length === 0 && (
                    <div className="sr-empty">
                      <IonIcon icon={radioIcon} className="sr-empty-icon" />
                      <p>{searching ? `Geen zenders voor "${search.trim()}" hier.` : 'Geen zenders gevonden.'}</p>
                    </div>
                  )}
                  {rbResults.map((s) => renderRbRow(s))}
                </div>
                <IonInfiniteScroll
                  disabled={!rbMore || rbLoading}
                  onIonInfinite={async (e) => {
                    await loadMoreRb();
                    (e.target as HTMLIonInfiniteScrollElement).complete();
                  }}
                >
                  <IonInfiniteScrollContent loadingText="Meer zenders laden…" />
                </IonInfiniteScroll>
              </>
            )}

          {/* Curated stationlijst (land / favorieten / recent) */}
          {!searching &&
            (view === 'fav' || view === 'recent' || COUNTRIES.some((c) => c.code === view)) && (
              <>
                <button className="sr-back-row" onClick={() => setView('picker')}>
                  <IonIcon icon={chevronBack} />
                  <span>Terug</span>
                  <span className="sr-back-title">{viewTitle}</span>
                </button>
                <div className="sr-list">
                  {visibleStations.length === 0 && (
                    <div className="sr-empty">
                      <IonIcon icon={radioIcon} className="sr-empty-icon" />
                      <p>
                        {view === 'fav'
                          ? 'Nog geen favorieten — tik het sterretje bij een zender.'
                          : view === 'recent'
                            ? 'Nog niets afgespeeld.'
                            : 'Geen zenders.'}
                      </p>
                    </div>
                  )}
                  {visibleStations.map((s) => renderStationRow(s, { showFlag: view === 'fav' || view === 'recent' }))}
                </div>
              </>
            )}

          {!showAddStation ? (
            <IonButton
              fill="clear"
              size="small"
              onClick={() => setShowAddStation(true)}
              style={{ marginTop: 4 }}
            >
              + Eigen zender toevoegen
            </IonButton>
          ) : (
            <div style={{ marginTop: 8 }}>
              <IonItem>
                <IonLabel position="stacked">Naam</IonLabel>
                <IonInput
                  placeholder="Mijn radio"
                  value={newStationName}
                  onIonInput={(e) => setNewStationName(e.detail.value ?? '')}
                />
              </IonItem>
              <IonItem>
                <IonLabel position="stacked">Stream URL</IonLabel>
                <IonInput
                  placeholder="https://..."
                  value={newStationUrl}
                  onIonInput={(e) => setNewStationUrl(e.detail.value ?? '')}
                />
              </IonItem>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <IonButton
                  onClick={() => {
                    handleAddCustom();
                    setShowAddStation(false);
                  }}
                  style={{ flex: 1 }}
                >
                  <IonIcon icon={addCircleOutline} slot="start" />
                  Toevoegen
                </IonButton>
                <IonButton fill="clear" color="medium" onClick={() => setShowAddStation(false)}>
                  Annuleer
                </IonButton>
              </div>
            </div>
          )}
        </section>
        )}

        {/* ---- Tab: Wekker — geen speaker ---- */}
        {tab === 'alarms' && !selectedIp && (
          <div className="sr-empty">
            <IonIcon icon={alarmIcon} className="sr-empty-icon" />
            <p>Selecteer eerst een Sonos.</p>
          </div>
        )}

        {/* ---- Tab: Wekker (alarms op eigen pagina) ---- */}
        {tab === 'alarms' && selectedIp && (
          <>
          <ScheduleCard
            ip={selectedIp}
            uuid={selectedSpeaker?.uuid}
            room={selectedSpeaker?.room ?? 'Sonos'}
            stations={allStations}
            onToast={setToast}
            onAlarmsChanged={refreshAlarms}
          />
          <section style={{ marginBottom: 24 }}>
            <div className="sr-card-head">
              <IonIcon icon={alarmIcon} color="primary" />
              <h2 className="sr-h2" style={{ flex: 1 }}>Losse wekkers · {selectedSpeaker?.room}</h2>
              <IonButton size="small" fill="clear" onClick={refreshAlarms}>
                <IonIcon icon={refresh} slot="icon-only" />
              </IonButton>
            </div>

            {!selectedSpeaker?.uuid && (
              <IonNote style={{ display: 'block', marginBottom: 12 }}>
                Speaker-UUID onbekend — scan opnieuw om wekkers te kunnen instellen.
              </IonNote>
            )}

            {manualAlarms.length === 0 && (
              <div className="sr-empty" style={{ padding: '32px 16px' }}>
                <IonIcon icon={alarmIcon} className="sr-empty-icon" />
                <p>Nog geen losse wekkers. Voeg er één toe hieronder.</p>
              </div>
            )}
            {scheduleAlarmCount > 0 && (
              <IonNote style={{ display: 'block', marginBottom: 10 }}>
                {scheduleAlarmCount} wekkers op deze Sonos horen bij het dagschema.
              </IonNote>
            )}
            {manualAlarms.map((a) => {
              const stopLabel = a.duration && a.duration !== '00:00:00'
                ? durationToStop(a.startTime.slice(0, 5), a.duration.slice(0, 5))
                : 'door';
              const stationFromUri = a.programMetaData.match(/<dc:title>([^<]+)<\/dc:title>/)?.[1] ?? a.programURI;
              return (
                <div key={a.id} className={`sr-alarm${a.enabled ? '' : ' off'}`}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="sr-alarm-time">
                      {a.startTime.slice(0, 5)}{' '}
                      <span style={{ fontSize: 14, fontWeight: 500, color: '#74778b' }}>→ {stopLabel}</span>
                    </div>
                    <div className="sr-alarm-sub">
                      {recurrenceLabel(a.recurrence)} · vol {a.volume} · {stationFromUri}
                    </div>
                  </div>
                  <IonButton fill="clear" size="small" color={a.enabled ? 'success' : 'medium'} onClick={() => handleToggleAlarm(a)}>
                    {a.enabled ? 'aan' : 'uit'}
                  </IonButton>
                  <IonButton fill="clear" size="small" onClick={() => openEditAlarmForm(a)}>
                    <IonIcon icon={editIcon} slot="icon-only" />
                  </IonButton>
                  <IonButton fill="clear" size="small" color="danger" onClick={() => handleDeleteAlarm(a.id)}>
                    <IonIcon icon={trash} slot="icon-only" />
                  </IonButton>
                </div>
              );
            })}

            {!showAlarmForm ? (
              <IonButton
                fill="clear"
                size="small"
                onClick={openCreateAlarmForm}
                disabled={!selectedSpeaker?.uuid}
                style={{ marginTop: 4 }}
              >
                + Wekker toevoegen
              </IonButton>
            ) : (
              <div className="sr-card sr-form" style={{ marginTop: 12 }}>
                <h3 className="sr-form-title">{editingAlarmId ? 'Wekker bewerken' : 'Nieuwe wekker'}</h3>

                <div className="sr-field">
                  <span className="sr-field-label">Zender</span>
                  <div className="sr-select-box">
                    <IonSelect
                      value={alarmStationUrl}
                      onIonChange={(e) => setAlarmStationUrl(e.detail.value)}
                      interface="action-sheet"
                      placeholder="Kies een zender"
                    >
                      {allStations.map((s) => (
                        <IonSelectOption key={s.url} value={s.url}>
                          {s.name}
                        </IonSelectOption>
                      ))}
                    </IonSelect>
                  </div>
                </div>

                <div className="sr-field-row">
                  <label className="sr-field">
                    <span className="sr-field-label">Start</span>
                    <input
                      type="time"
                      className="sr-time"
                      value={alarmStart}
                      onChange={(e) => setAlarmStart(e.target.value)}
                    />
                  </label>
                  <label className="sr-field">
                    <span className="sr-field-label">Stop</span>
                    <input
                      type="time"
                      className="sr-time"
                      value={alarmStop}
                      onChange={(e) => setAlarmStop(e.target.value)}
                    />
                  </label>
                </div>

                <div className="sr-field">
                  <span className="sr-field-label">Herhaling</span>
                  <div className="sr-select-box">
                    <IonSelect
                      value={alarmRecurrence}
                      onIonChange={(e) => setAlarmRecurrence(e.detail.value)}
                      interface="action-sheet"
                    >
                      <IonSelectOption value="DAILY">Dagelijks</IonSelectOption>
                      <IonSelectOption value="WEEKDAYS">Werkdagen (ma-vr)</IonSelectOption>
                      <IonSelectOption value="WEEKENDS">Weekend (za-zo)</IonSelectOption>
                      <IonSelectOption value="ONCE">Eenmalig</IonSelectOption>
                    </IonSelect>
                  </div>
                </div>

                <div className="sr-field">
                  <div className="sr-vol-top">
                    <span className="sr-field-label" style={{ marginBottom: 0 }}>Volume</span>
                    <span className="sr-vol-val">{alarmVolume}</span>
                  </div>
                  <IonRange
                    key={editingAlarmId ?? 'new'}
                    min={0}
                    max={100}
                    value={alarmVolume}
                    onIonInput={(e) => setAlarmVolume(e.detail.value as number)}
                    onIonChange={(e) => setAlarmVolume(e.detail.value as number)}
                  />
                </div>

                <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                  <IonButton onClick={handleSaveAlarm} disabled={busy} style={{ flex: 1 }}>
                    {editingAlarmId ? 'Bijwerken' : 'Opslaan'}
                  </IonButton>
                  <IonButton
                    fill="clear"
                    color="medium"
                    onClick={() => {
                      setShowAlarmForm(false);
                      setEditingAlarmId(null);
                    }}
                  >
                    Annuleer
                  </IonButton>
                </div>
              </div>
            )}
          </section>
          </>
        )}

        <IonToast
          isOpen={!!toast}
          message={toast}
          duration={2500}
          onDidDismiss={() => setToast('')}
        />
      </IonContent>

      <IonTabBar slot="bottom">
        <IonTabButton tab="now" selected={tab === 'now'} onClick={() => setTab('now')}>
          <IonIcon icon={playCircle} />
          <IonLabel>Nu</IonLabel>
        </IonTabButton>
        <IonTabButton tab="browse" selected={tab === 'browse'} onClick={() => setTab('browse')}>
          <IonIcon icon={radioIcon} />
          <IonLabel>Zenders</IonLabel>
        </IonTabButton>
        <IonTabButton tab="alarms" selected={tab === 'alarms'} onClick={() => setTab('alarms')}>
          <IonIcon icon={alarmIcon} />
          <IonLabel>Wekker</IonLabel>
        </IonTabButton>
      </IonTabBar>
    </IonPage>
  );
}

function recurrenceLabel(r: string): string {
  switch (r) {
    case 'DAILY':
      return 'Dagelijks';
    case 'WEEKDAYS':
      return 'Werkdagen';
    case 'WEEKENDS':
      return 'Weekend';
    case 'ONCE':
      return 'Eenmalig';
    default:
      return r;
  }
}

// Speakers identificeren we op hun stabiele Sonos-uuid (RINCON), niet op IP: een
// speaker kan via DHCP een ander IP krijgen en zou anders als spook-duplicaat
// blijven hangen (dood IP → 502 bij afspelen). Val terug op IP als uuid ontbreekt.
const speakerKey = (s: Speaker): string => s.uuid || s.ip;

function mergeSpeakers(prev: Speaker[], next: Speaker[]): Speaker[] {
  const map = new Map(prev.map((s) => [speakerKey(s), s]));
  for (const s of next) map.set(speakerKey(s), s); // zelfde uuid @ nieuw IP → bijgewerkt
  // Als een nieuw toestel een IP claimt dat nog aan een oude (andere) entry hing,
  // laat die oude vallen — anders sturen we naar een dood IP.
  const newKeys = new Set(next.map(speakerKey));
  const claimedIps = new Set(next.map((s) => s.ip));
  return Array.from(map.values())
    .filter((s) => newKeys.has(speakerKey(s)) || !claimedIps.has(s.ip))
    .sort((a, b) => a.room.localeCompare(b.room));
}
