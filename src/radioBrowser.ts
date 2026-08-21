// Live zender-catalogus via de gratis community-database radio-browser.info.
// Geen backend: de app praat rechtstreeks met de API (op native via CapacitorHttp,
// dat CORS omzeilt; op web stuurt radio-browser zelf ACAO: *). We filteren strikt
// op wat een Sonos daadwerkelijk kan afspelen: directe MP3/AAC-streams, GEEN HLS.

export type RbStation = {
  id: string; // stationuuid
  name: string;
  url: string; // url_resolved (na redirects)
  favicon?: string;
  countrycode?: string;
  country?: string;
  tags?: string;
  codec?: string;
  bitrate?: number;
  votes?: number;
};

// Een minimale, afspeelbare vorm — compatibel met de curated Station (name+url),
// zodat handlePlay/favorieten/recent voor beide werken.
export type Playable = { name: string; url: string; favicon?: string };

// API-mirrors. `all.` round-robint via DNS (soms naar een dode node), dus we vertrouwen
// er niet blind op: bij de eerste call racen we meerdere mirrors tegelijk en gebruiken de
// eerste die antwoordt. (at1/fi1/nl1 lagen er 2026-07-06 uit — vandaar de-1/de-2 erbij.)
const MIRRORS = [
  'https://all.api.radio-browser.info',
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
];

let activeMirror: string | null = null;

// Sonos speelt MP3 en AAC (geen HLS/OGG-zekerheid). We laten alleen die codecs door.
const SONOS_CODECS = new Set(['MP3', 'AAC', 'AAC+', 'AACP']);

const REQ_TIMEOUT = 8000; // ruim genoeg voor een koud mobiel netwerk, maar niet eindeloos

// Eén mirror ophalen, met harde timeout (CapacitorHttp negeert AbortSignal → race).
// Geen extra headers: 'Content-Type'/'User-Agent' triggeren op web een CORS-preflight.
async function fetchJson(url: string): Promise<any[]> {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => {
    timer = setTimeout(() => {
      ctrl.abort();
      rej(new Error('timeout'));
    }, REQ_TIMEOUT);
  });
  try {
    const res = await Promise.race([fetch(url, { signal: ctrl.signal }), timeout]);
    if (!res.ok) throw new Error(`${res.status}`);
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } finally {
    clearTimeout(timer);
  }
}

async function apiGet(path: string): Promise<any[]> {
  // Kennen we een werkende mirror? Gebruik die direct (1 request).
  if (activeMirror) {
    try {
      return await fetchJson(`${activeMirror}${path}`);
    } catch {
      activeMirror = null; // ging stuk — opnieuw racen
    }
  }
  // Race alle mirrors tegelijk: de eerste die antwoordt wint, dode mirrors houden niks op.
  try {
    return await Promise.any(
      MIRRORS.map((base) =>
        fetchJson(`${base}${path}`).then((data) => {
          activeMirror = base; // onthoud de winnaar voor volgende calls
          return data;
        })
      )
    );
  } catch {
    throw new Error('radio-browser onbereikbaar');
  }
}

// Ruwe radio-browser-records → onze RbStation, meteen gefilterd op Sonos-afspeelbaar.
function mapStations(raw: any[]): RbStation[] {
  const seen = new Set<string>();
  const out: RbStation[] = [];
  for (const r of raw) {
    const url: string = r.url_resolved || r.url || '';
    const codec: string = (r.codec || '').toUpperCase();
    if (!url) continue;
    if (r.hls === 1 || r.hls === '1') continue; // Sonos speelt geen HLS
    if (/\.m3u8(\?|$)/i.test(url)) continue;
    if (codec && !SONOS_CODECS.has(codec)) continue; // onbekende codec = overslaan
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({
      id: r.stationuuid,
      name: (r.name || '').trim() || 'Onbekend',
      url,
      favicon: r.favicon || undefined,
      countrycode: r.countrycode || undefined,
      country: r.country || undefined,
      tags: r.tags || undefined,
      codec: codec || undefined,
      bitrate: typeof r.bitrate === 'number' ? r.bitrate : undefined,
      votes: typeof r.votes === 'number' ? r.votes : undefined,
    });
  }
  return out;
}

export type SearchParams = {
  name?: string;
  tag?: string;
  countrycode?: string; // ISO-2, bv. NL
  limit?: number;
  offset?: number;
  order?: 'name' | 'votes'; // default: alfabetisch op naam
};

export type Page = { stations: RbStation[]; more: boolean };

// Eén pagina zoeken/browsen. Standaard alfabetisch (order=name), zodat land/genre-
// lijsten A→Z staan en makkelijk te doorzoeken zijn. `more` = of er waarschijnlijk nog
// een pagina is. offset is server-side, dus paginering blijft kloppen ondanks het
// client-side codec-filter.
export async function searchPage(p: SearchParams): Promise<Page> {
  const limit = p.limit ?? 50;
  const order = p.order ?? 'name';
  const q = new URLSearchParams();
  q.set('hidebroken', 'true');
  q.set('order', order);
  q.set('reverse', order === 'votes' ? 'true' : 'false');
  q.set('limit', String(limit));
  q.set('offset', String(p.offset ?? 0));
  if (p.name) q.set('name', p.name);
  if (p.tag) q.set('tagList', p.tag);
  if (p.countrycode) q.set('countrycode', p.countrycode);
  const raw = await apiGet(`/json/stations/search?${q.toString()}`);
  return { stations: mapStations(raw), more: raw.length >= limit };
}

// Wereldwijd populairste zenders (voor 'Top' / lege staat).
export async function topStations(limit = 60): Promise<RbStation[]> {
  const raw = await apiGet(`/json/stations/topvote/${Math.min(Math.ceil(limit * 1.4), 120)}`);
  return mapStations(raw).slice(0, limit);
}

export type RbTag = { name: string; stationcount: number };

// Genres (tags) met minstens `min` zenders, alfabetisch beperkt tot de populairste.
export async function listTags(min = 200, limit = 60): Promise<RbTag[]> {
  const raw = await apiGet(`/json/tags?hidebroken=true&order=stationcount&reverse=true&limit=${limit * 2}`);
  return raw
    .map((t: any) => ({ name: String(t.name || ''), stationcount: Number(t.stationcount || 0) }))
    .filter((t: RbTag) => t.name && t.stationcount >= min)
    .slice(0, limit);
}

export type RbCountry = { code: string; name: string; stationcount: number };

export async function listCountries(min = 30, limit = 120): Promise<RbCountry[]> {
  const raw = await apiGet(`/json/countries?hidebroken=true&order=stationcount&reverse=true`);
  return raw
    .map((c: any) => ({
      code: String(c.iso_3166_1 || c.code || ''),
      name: String(c.name || ''),
      stationcount: Number(c.stationcount || 0),
    }))
    .filter((c: RbCountry) => c.code && c.name && c.stationcount >= min)
    .slice(0, limit);
}

export function toPlayable(s: RbStation): Playable {
  return { name: s.name, url: s.url, favicon: s.favicon };
}

// Curated genre-menu (schone tags i.p.v. de rommelige rauwe tag-lijst). `tag` is de
// radio-browser tagList-waarde; `label`/`emoji` voor de UI.
export const GENRES: { tag: string; label: string; emoji: string }[] = [
  { tag: 'pop', label: 'Pop', emoji: '🎵' },
  { tag: 'rock', label: 'Rock', emoji: '🎸' },
  { tag: 'dance', label: 'Dance', emoji: '🔊' },
  { tag: 'electronic', label: 'Electronic', emoji: '🎛️' },
  { tag: 'house', label: 'House', emoji: '🏠' },
  { tag: 'techno', label: 'Techno', emoji: '⚙️' },
  { tag: 'jazz', label: 'Jazz', emoji: '🎷' },
  { tag: 'classical', label: 'Klassiek', emoji: '🎻' },
  { tag: 'news', label: 'Nieuws', emoji: '📰' },
  { tag: 'talk', label: 'Talk', emoji: '🎙️' },
  { tag: 'hip hop', label: 'Hiphop', emoji: '🎤' },
  { tag: 'rnb', label: 'R&B', emoji: '💜' },
  { tag: 'soul', label: 'Soul', emoji: '🕺' },
  { tag: 'chillout', label: 'Chill', emoji: '🌙' },
  { tag: 'lounge', label: 'Lounge', emoji: '🍸' },
  { tag: 'oldies', label: 'Oldies', emoji: '📻' },
  { tag: '80s', label: "80's", emoji: '🕹️' },
  { tag: '90s', label: "90's", emoji: '💿' },
  { tag: 'reggae', label: 'Reggae', emoji: '🌴' },
  { tag: 'metal', label: 'Metal', emoji: '🤘' },
  { tag: 'country', label: 'Country', emoji: '🤠' },
  { tag: 'latin', label: 'Latin', emoji: '💃' },
  { tag: 'ambient', label: 'Ambient', emoji: '🌫️' },
  { tag: 'folk', label: 'Folk', emoji: '🪕' },
  { tag: 'blues', label: 'Blues', emoji: '🎺' },
  { tag: 'top 40', label: 'Top 40', emoji: '🏆' },
];

// Curated landenlijst voor 'wereldwijd bladeren' (ISO-2 + vlag). radio-browser
// gebruikt de countrycode voor filteren.
export const DISCOVER_COUNTRIES: { cc: string; name: string; flag: string }[] = [
  { cc: 'NL', name: 'Nederland', flag: '🇳🇱' },
  { cc: 'BE', name: 'België', flag: '🇧🇪' },
  { cc: 'DE', name: 'Duitsland', flag: '🇩🇪' },
  { cc: 'GB', name: 'Verenigd Koninkrijk', flag: '🇬🇧' },
  { cc: 'US', name: 'Verenigde Staten', flag: '🇺🇸' },
  { cc: 'FR', name: 'Frankrijk', flag: '🇫🇷' },
  { cc: 'ES', name: 'Spanje', flag: '🇪🇸' },
  { cc: 'IT', name: 'Italië', flag: '🇮🇹' },
  { cc: 'PT', name: 'Portugal', flag: '🇵🇹' },
  { cc: 'IE', name: 'Ierland', flag: '🇮🇪' },
  { cc: 'SE', name: 'Zweden', flag: '🇸🇪' },
  { cc: 'NO', name: 'Noorwegen', flag: '🇳🇴' },
  { cc: 'DK', name: 'Denemarken', flag: '🇩🇰' },
  { cc: 'PL', name: 'Polen', flag: '🇵🇱' },
  { cc: 'AT', name: 'Oostenrijk', flag: '🇦🇹' },
  { cc: 'CH', name: 'Zwitserland', flag: '🇨🇭' },
  { cc: 'CA', name: 'Canada', flag: '🇨🇦' },
  { cc: 'AU', name: 'Australië', flag: '🇦🇺' },
  { cc: 'BR', name: 'Brazilië', flag: '🇧🇷' },
  { cc: 'MX', name: 'Mexico', flag: '🇲🇽' },
  { cc: 'GR', name: 'Griekenland', flag: '🇬🇷' },
  { cc: 'TR', name: 'Turkije', flag: '🇹🇷' },
];
