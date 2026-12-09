import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  Alarm,
  CatalogCountry,
  CatalogStatus,
  CatalogTag,
  CreateAlarmInput,
  NowPlaying,
  Schedule,
  SearchResult,
  Speaker,
  Station,
  StreamInfo,
  ZoneGroup,
} from "./types";

const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const call = <T>(cmd: string, args?: Record<string, unknown>) =>
  invoke<T>(cmd, args);
export const onEvent = <T>(
  name: string,
  callback: (payload: T) => void,
): (() => void) => {
  if (!isTauri) return () => {};
  let unlisten: (() => void) | undefined;
  void listen<T>(name, (event) => callback(event.payload)).then((stop) => {
    unlisten = stop;
  });
  return () => unlisten?.();
};
const makeStation = (
  id: string,
  name: string,
  color: string,
  tags: string,
): Station => ({
  id,
  name,
  url: `https://streams.example.test/${id}.mp3`,
  country: "Netherlands",
  countrycode: "NL",
  tags,
  favicon: color,
});
const mockStations = [
  makeStation("radio2", "NPO Radio 2", "#a8361f", "pop hits"),
  makeStation("radio1", "NPO Radio 1", "#9b2f5c", "news"),
  makeStation("3fm", "NPO 3FM", "#2f6f4a", "pop alternative"),
  makeStation("classic", "NPO Klassiek", "#6b3fa0", "classical"),
  makeStation("qmusic", "Qmusic", "#9b2f5c", "pop hits"),
  makeStation("sublime", "Sublime", "#3c7f8c", "soul jazz"),
  makeStation("538", "Radio 538", "#a33a2a", "dance pop"),
  {
    ...makeStation("nas", "NAS-stream", "#3c7f8c", "eigen stream"),
    isOwn: true,
  },
  ...Array.from({ length: 22 }, (_, i) =>
    makeStation(
      `catalog-${i}`,
      ["Jazz FM", "BBC Radio 6", "KINK", "Radio 10", "Radio 4"][i % 5],
      ["#315f76", "#713d62", "#72582b"][i % 3],
      "jazz pop",
    ),
  ),
];
let mockFavorites = [...mockStations.slice(0, 7), mockStations[7]];
let mockRecent = [mockStations[0], mockStations[3]];
let mockNowPlaying: NowPlaying = {
  state: "PLAYING",
  title: "Bohemian Rhapsody",
  artist: "Queen",
  stationName: "NPO Radio 2",
  uri: mockStations[0].url,
};
let mockSchedule = {
  enabled: true,
  blocks: [
    {
      id: "a",
      start: "06:00",
      stationUrl: mockStations[1].url,
      stationName: mockStations[1].name,
      volume: 22,
    },
    {
      id: "b",
      start: "07:00",
      stationUrl: mockStations[0].url,
      stationName: mockStations[0].name,
      volume: 28,
    },
    {
      id: "c",
      start: "09:00",
      stationUrl: null,
      stationName: "Stil",
      volume: 0,
    },
    {
      id: "d",
      start: "17:00",
      stationUrl: mockStations[3].url,
      stationName: mockStations[3].name,
      volume: 20,
    },
  ],
};
const mockSpeakers: Speaker[] = [
  {
    ip: "192.168.1.20",
    name: "Woonkamer",
    room: "Woonkamer",
    modelName: "Sonos One",
    uuid: "RINCON_1",
  },
  {
    ip: "192.168.1.21",
    name: "Keuken",
    room: "Keuken",
    modelName: "Era 100",
    uuid: "RINCON_2",
  },
  {
    ip: "192.168.1.22",
    name: "Slaapkamer",
    room: "Slaapkamer",
    modelName: "Roam",
    uuid: "RINCON_3",
  },
];
const mockAlarms: Alarm[] = [
  {
    id: "1",
    startTime: "07:00:00",
    duration: "01:00:00",
    recurrence: "DAILY",
    enabled: true,
    roomUUID: "RINCON_1",
    programURI: "",
    programMetaData: "<dc:title>Schema · NPO Radio 2</dc:title>",
    stationName: "NPO Radio 2",
    playMode: "NORMAL",
    volume: 20,
    includeLinkedZones: false,
  },
  {
    id: "2",
    startTime: "08:15:00",
    duration: "00:30:00",
    recurrence: "WEEKDAYS",
    enabled: false,
    roomUUID: "RINCON_1",
    programURI: "",
    programMetaData: "<dc:title>NPO Klassiek</dc:title>",
    stationName: "NPO Klassiek",
    playMode: "NORMAL",
    volume: 25,
    includeLinkedZones: false,
  },
];
const local = async <T>(
  fn: () => T | Promise<T>,
  fallback: () => T | Promise<T>,
): Promise<T> => (isTauri ? fn() : fallback());
export const api = {
  discover: () =>
    local(
      () => call<Speaker[]>("discover"),
      () => mockSpeakers,
    ),
  speakers: () =>
    local(
      () => call<Speaker[]>("speakers"),
      () => mockSpeakers,
    ),
  groups: (ip: string) =>
    local(
      () => call<ZoneGroup[]>("groups", { ip }),
      () => [
        {
          coordinatorUuid: "RINCON_1",
          coordinatorIp: mockSpeakers[0].ip,
          room: "Woonkamer",
          members: [
            { uuid: "RINCON_1", ip: mockSpeakers[0].ip, room: "Woonkamer" },
            { uuid: "RINCON_2", ip: mockSpeakers[1].ip, room: "Keuken" },
          ],
        },
      ],
    ),
  playStation: (ip: string, url: string, title: string, stationId?: string) =>
    local(
      () => call<void>("play_station", { ip, url, title, stationId }),
      () => {
        const station = mockStations.find((s) => s.id === stationId) ?? {
          ...makeStation(stationId ?? url, title, "#7654a8", ""),
          url,
        };
        mockNowPlaying = { state: "PLAYING", stationName: title, uri: url };
        mockRecent = [
          station,
          ...mockRecent.filter((s) => s.id !== station.id),
        ].slice(0, 5);
      },
    ),
  stop: (ip: string) =>
    local(
      () => call<void>("stop", { ip }),
      () => {},
    ),
  pause: (ip: string) =>
    local(
      () => call<void>("pause", { ip }),
      () => {},
    ),
  getTransportState: (ip: string) =>
    local(
      () => call<string>("get_transport_state", { ip }),
      () => "PLAYING",
    ),
  nowPlaying: (ip: string) =>
    local(
      () => call<NowPlaying>("now_playing", { ip }),
      () => mockNowPlaying,
    ),
  getVolume: (ip: string) =>
    local(
      () => call<number>("get_volume", { ip }),
      () => 28,
    ),
  setVolume: (ip: string, volume: number) =>
    local(
      () => call<void>("set_volume", { ip, volume }),
      () => {},
    ),
  getGroupVolume: (ip: string) =>
    local(
      () => call<number>("get_group_volume", { ip }),
      () => 28,
    ),
  setGroupVolume: (ip: string, volume: number) =>
    local(
      () => call<void>("set_group_volume", { ip, volume }),
      () => {},
    ),
  join: (ip: string, coordinatorUuid: string) =>
    local(
      () => call<void>("join", { ip, coordinatorUuid }),
      () => {},
    ),
  leave: (ip: string) =>
    local(
      () => call<void>("leave", { ip }),
      () => {},
    ),
  catalogStatus: () =>
    local(
      () => call<CatalogStatus>("catalog_status"),
      () => ({ ready: true, count: 68000 }),
    ),
  catalogRefresh: () =>
    local(
      () => call<void>("catalog_refresh"),
      () => {},
    ),
  search: (
    query: string,
    country?: string,
    tag?: string,
    sort?: string,
    offset = 0,
    limit = 60,
  ) =>
    local(
      () =>
        call<SearchResult>("search", {
          query,
          country,
          tag,
          sort,
          offset,
          limit,
        }),
      () => {
        const found = mockStations
          .filter((s) => !s.isOwn)
          .filter(
            (s) =>
              (!country ||
                s.countrycode.toUpperCase() === country.toUpperCase()) &&
              (!tag || s.tags.toLowerCase().includes(tag.toLowerCase())) &&
              (!query ||
                `${s.name} ${s.tags}`
                  .toLowerCase()
                  .includes(query.toLowerCase())),
          );
        return {
          stations: found.slice(offset, offset + limit),
          more: offset + limit < found.length,
        };
      },
    ),
  countries: () =>
    local(
      () => call<CatalogCountry[]>("countries"),
      () => [
        { code: "NL", name: "Nederland", stationCount: 1200 },
        { code: "BE", name: "België", stationCount: 500 },
        { code: "DE", name: "Duitsland", stationCount: 2500 },
        { code: "GB", name: "Verenigd Koninkrijk", stationCount: 1800 },
        { code: "US", name: "Verenigde Staten", stationCount: 9000 },
      ],
    ),
  tags: () =>
    local(
      () => call<CatalogTag[]>("tags"),
      () => [
        { name: "pop", stationCount: 5000 },
        { name: "jazz", stationCount: 600 },
      ],
    ),
  myStations: () =>
    local(
      () => call<Station[]>("my_stations"),
      () => mockFavorites,
    ),
  addFavorite: (station: Station) =>
    local(
      () => call<void>("add_favorite", { station }),
      () => {
        if (!mockFavorites.some((s) => s.id === station.id))
          mockFavorites = [...mockFavorites, station];
      },
    ),
  removeFavorite: (id: string) =>
    local(
      () => call<void>("remove_favorite", { id }),
      () => {
        mockFavorites = mockFavorites.filter((s) => s.id !== id);
      },
    ),
  reorderMyStations: (ids: string[]) =>
    local(
      () => call<void>("reorder_my_stations", { ids }),
      () => {
        mockFavorites = ids
          .map((id) => mockFavorites.find((s) => s.id === id))
          .filter((s): s is Station => !!s);
      },
    ),
  addOwnStream: (station: Station) =>
    local(
      () => call<void>("add_own_stream", { station }),
      () => {
        mockFavorites = [...mockFavorites, station];
      },
    ),
  updateOwnStream: (station: Station) =>
    local(
      () => call<void>("update_own_stream", { station }),
      () => {
        mockFavorites = mockFavorites.map((item) =>
          item.id === station.id ? station : item,
        );
      },
    ),
  recent: () =>
    local(
      () => call<Station[]>("recent"),
      () => mockRecent,
    ),
  checkStream: (url: string) =>
    local(
      () => call<StreamInfo>("check_stream", { url }),
      () => ({ url, contentType: "audio/mpeg", codec: "MP3", bitrate: 192 }),
    ),
  listAlarms: (ip: string) =>
    local(
      () => call<Alarm[]>("list_alarms", { ip }),
      () => mockAlarms,
    ),
  createAlarm: (ip: string, input: CreateAlarmInput) =>
    local(
      () => call<string>("create_alarm", { ip, input }),
      () => `mock-${Date.now()}`,
    ),
  updateAlarm: (ip: string, id: string, input: CreateAlarmInput) =>
    local(
      () => call<void>("update_alarm", { ip, id, input }),
      () => {},
    ),
  deleteAlarm: (ip: string, id: string) =>
    local(
      () => call<void>("delete_alarm", { ip, id }),
      () => {},
    ),
  setAlarmEnabled: (ip: string, alarm: Alarm, enabled: boolean) =>
    local(
      () => call<void>("set_alarm_enabled", { ip, alarm, enabled }),
      () => {},
    ),
  getSchedule: (roomUuid: string, ip: string) =>
    local(
      () => call<Schedule>("get_schedule", { roomUuid, ip }),
      () => mockSchedule,
    ),
  saveSchedule: (roomUuid: string, ip: string, schedule: Schedule) =>
    local(
      () => call<void>("save_schedule", { roomUuid, ip, schedule }),
      () => {
        mockSchedule = schedule;
      },
    ),
  cleanupSchedule: (ip: string, roomUuid: string) =>
    local(
      () => call<void>("cleanup_schedule", { ip, roomUuid }),
      () => {},
    ),
  logo: (url: string) =>
    local(
      () => call<{ path: string; color: string } | null>("logo", { url }),
      () =>
        url
          ? {
              path: "",
              color:
                mockStations.find((s) => s.url === url)?.favicon ?? "#7654a8",
            }
          : null,
    ),
};
