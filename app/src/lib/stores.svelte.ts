import type {
  NowPlaying,
  Speaker,
  Station,
  ZoneGroup,
  CatalogStatus,
} from "./types";
export const appState = $state({
  speakers: [] as Speaker[],
  groups: [] as ZoneGroup[],
  selectedIp: "",
  nowPlaying: null as NowPlaying | null,
  myStations: [] as Station[],
  recent: [] as Station[],
  catalog: { ready: false, count: 0 } as CatalogStatus,
  discovering: true,
  checkedIps: new Set<string>(),
});
