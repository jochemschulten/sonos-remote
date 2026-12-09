import type { Recurrence, Station } from './types';

export const isMobileWidth = (width: number) => width < 900;
export const stationInitials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0] ?? '').join('').toUpperCase();
export const tintColor = (hex: string, amount = 0.16) => {
  const value = hex.replace('#', '');
  if (!/^[\da-f]{6}$/i.test(value)) return '#242735';
  const channels = [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16));
  return `#${channels.map((channel) => Math.round(channel * amount + 17 * (1 - amount)).toString(16).padStart(2, '0')).join('')}`;
};

export function sortPickerResults(favorites: Station[], recent: Station[], catalog: Station[], query: string): Station[] {
  if (!query.trim()) return [...favorites, ...recent.filter((station) => !favorites.some((item) => item.id === station.id))];
  const normalized = query.toLocaleLowerCase();
  const matches = (station: Station) => `${station.name} ${station.tags} ${station.place ?? ''}`.toLocaleLowerCase().includes(normalized);
  const favoriteMatches = favorites.filter(matches).sort((a, b) => Number(Boolean(b.isOwn)) - Number(Boolean(a.isOwn)));
  return [...favoriteMatches, ...catalog.filter(matches).filter((station) => !favoriteMatches.some((favorite) => favorite.id === station.id))];
}

export function daysToRecurrence(days: number[]): Recurrence {
  const selected = [...new Set(days)].sort((a, b) => a - b);
  if (selected.length === 0) return 'ONCE';
  if (selected.length === 7) return 'DAILY';
  if (selected.join(',') === '1,2,3,4,5') return 'WEEKDAYS';
  if (selected.join(',') === '0,6') return 'WEEKENDS';
  return 'ONCE';
}

export const stepTime = (hour: number, minute: number, part: 'hour' | 'minute', direction: number) => {
  const date = new Date(2000, 0, 1, hour, minute);
  date.setMinutes(date.getMinutes() + (part === 'hour' ? direction * 60 : direction * 5));
  return { hour: date.getHours(), minute: date.getMinutes() };
};

export type TimelineSegment = { start: number; end: number };
export const scheduleSegmentAt = (position: number, segments: TimelineSegment[]) => {
  const minute = Math.max(0, Math.min(23.999, position)) * 60;
  return segments.findIndex((segment) => minute >= segment.start && minute < segment.end);
};
