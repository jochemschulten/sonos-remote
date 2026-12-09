import type { Recurrence, Station } from "./types";
import { countryName } from "./country";

export const isMobileWidth = (width: number) => width < 900;
export function stationGenre(station: Station): string {
  const first = station.tags.split(",")[0]?.trim();
  return first ? first[0].toLocaleUpperCase() + first.slice(1) : "Radio";
}
export function stationGenres(station: Station): string[] {
  return station.tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 6);
}
export function stationMeta(station: Station, discovery = false): string {
  if (discovery)
    return `${stationGenre(station)} · ${station.codec || "MP3"} ${station.bitrate || 128} kbps`;
  const country = station.countrycode
    ? countryName(station.countrycode, station.country)
    : station.country;
  const genre = station.tags.trim() ? stationGenre(station) : "";
  return [genre, country].filter(Boolean).join(" · ");
}
export function nowPlayingText(
  title: string | undefined,
  station: Station,
): string {
  const value = title?.trim() ?? "";
  if (
    !value ||
    value === station.name ||
    /^https?:\/\//i.test(value) ||
    /\.(mp3|aac|aacp|m3u8?|pls|ogg|opus|flac)$/i.test(value)
  )
    return stationMeta(station);
  return value;
}
export function createLongPress(
  onLongPress: () => void,
  delay = 500,
  threshold = 8,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let origin: { x: number; y: number } | undefined;
  let triggered = false;
  return {
    start(x: number, y: number) {
      this.cancel();
      origin = { x, y };
      triggered = false;
      timer = setTimeout(() => {
        triggered = true;
        onLongPress();
      }, delay);
    },
    move(x: number, y: number) {
      if (origin && Math.hypot(x - origin.x, y - origin.y) > threshold)
        this.cancel();
    },
    end() {
      if (timer) clearTimeout(timer);
      timer = undefined;
      origin = undefined;
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = undefined;
      origin = undefined;
    },
    consumeClick() {
      if (!triggered) return false;
      triggered = false;
      return true;
    },
  };
}
export const stationPalette = [
  "#a8361f",
  "#9b2f5c",
  "#3f4560",
  "#2f6f4a",
  "#1f5e8c",
  "#6b3fa0",
  "#8a5a12",
  "#3c7f8c",
  "#a33a2a",
  "#2a5b6b",
];
export function stationColor(name: string): string {
  const mockColors: Record<string, string> = {
    "npo radio 2": "#a8361f",
    qmusic: "#9b2f5c",
    kink: "#3f4560",
    "npo 3fm": "#2f6f4a",
    "studio brussel": "#1f5e8c",
    "radio paradise": "#6b3fa0",
    "bnr nieuwsradio": "#8a5a12",
    "nas-stream": "#3c7f8c",
    "radio 538": "#a33a2a",
    "somafm groove salad": "#2a5b6b",
  };
  if (mockColors[name.toLocaleLowerCase()])
    return mockColors[name.toLocaleLowerCase()];
  let hash = 2166136261;
  for (const char of name.toLocaleLowerCase())
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return stationPalette[(hash >>> 0) % stationPalette.length];
}
/** Mix two RGB colors using the same linear channel formula as the mockup. */
export function mixColor(
  color: string,
  background = "#161925",
  amount = 0.16,
): string {
  const first = color.replace("#", "");
  const second = background.replace("#", "");
  if (!/^[\da-f]{6}$/i.test(first) || !/^[\da-f]{6}$/i.test(second))
    return background;
  const channels = [0, 2, 4].map((index) =>
    Math.round(
      parseInt(first.slice(index, index + 2), 16) * amount +
        parseInt(second.slice(index, index + 2), 16) * (1 - amount),
    ),
  );
  return `#${channels.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}
export function stationInitials(name: string): string {
  const words = name
    .replace(/\([^)]*\)/g, " ")
    .trim()
    .split(/\s+/)
    .filter((word) => word && !/^\d+\s?k(bps)?$/i.test(word));
  const hadNpo = /^npo$/i.test(words[0] ?? "");
  const hadRadioAfterNpo = hadNpo && /^radio$/i.test(words[1] ?? "");
  if (hadNpo) words.shift();
  if (hadNpo && /^radio$/i.test(words[0] ?? "") && words.length > 1) {
    words.shift();
  }
  const numberIndex = words.findIndex((word) => /\d/.test(word));
  if (numberIndex >= 0) {
    const number = words[numberIndex];
    const prefix =
      numberIndex > 0 && number.length < 3
        ? [...words[numberIndex - 1]][0]
        : hadRadioAfterNpo
          ? "R"
          : "";
    return `${prefix}${number}`.toUpperCase().slice(0, 4);
  }
  return words
    .slice(0, 2)
    .map((word) => [...word][0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 4);
}
export const tintColor = (hex: string, amount = 0.16) => {
  return mixColor(hex, "#161925", amount);
};

export function sortPickerResults(
  favorites: Station[],
  recent: Station[],
  catalog: Station[],
  query: string,
): Station[] {
  if (!query.trim())
    return [
      ...favorites,
      ...recent.filter(
        (station) => !favorites.some((item) => item.id === station.id),
      ),
    ];
  const normalized = query.toLocaleLowerCase();
  const matches = (station: Station) =>
    `${station.name} ${station.tags} ${station.place ?? ""}`
      .toLocaleLowerCase()
      .includes(normalized);
  const favoriteMatches = favorites
    .filter(matches)
    .sort((a, b) => Number(Boolean(b.isOwn)) - Number(Boolean(a.isOwn)));
  return [
    ...favoriteMatches,
    ...catalog
      .filter(matches)
      .filter(
        (station) =>
          !favoriteMatches.some((favorite) => favorite.id === station.id),
      ),
  ];
}

export function daysToRecurrence(days: number[]): Recurrence {
  const selected = [...new Set(days)].sort((a, b) => a - b);
  if (selected.length === 0) return "ONCE";
  if (selected.length === 7) return "DAILY";
  if (selected.join(",") === "1,2,3,4,5") return "WEEKDAYS";
  if (selected.join(",") === "0,6") return "WEEKENDS";
  return selected.length ? `ON_${selected.join("")}` : "ONCE";
}

export const stepTime = (
  hour: number,
  minute: number,
  part: "hour" | "minute",
  direction: number,
) => {
  const date = new Date(2000, 0, 1, hour, minute);
  date.setMinutes(
    date.getMinutes() + (part === "hour" ? direction * 60 : direction * 5),
  );
  return { hour: date.getHours(), minute: date.getMinutes() };
};

export type TimelineSegment = { start: number; end: number };
export const scheduleSegmentAt = (
  position: number,
  segments: TimelineSegment[],
) => {
  const minute = Math.max(0, Math.min(23.999, position)) * 60;
  return segments.findIndex(
    (segment) => minute >= segment.start && minute < segment.end,
  );
};
