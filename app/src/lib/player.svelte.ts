import type { NowPlaying, ZoneGroup } from "./types";
import { api } from "./api";

/** Polls playback metadata and coordinator group volume while the window is visible. */
export function startPlayerPolling(
  ip: string,
  update: (playing: NowPlaying, volume: number) => void,
): () => void {
  let stopped = false;
  let timer: number | undefined;
  const refresh = async () => {
    if (stopped || document.visibilityState !== "visible") return;
    try {
      const [playing, volume] = await Promise.all([
        api.nowPlaying(ip),
        api.getGroupVolume(ip),
      ]);
      if (!stopped) update(playing, volume);
    } catch {
      /* A temporary speaker/network failure is retried on the next poll. */
    }
  };
  const visibilityChanged = () => {
    if (document.visibilityState === "visible") {
      void refresh();
      if (timer === undefined)
        timer = window.setInterval(() => void refresh(), 3000);
    } else if (timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
  document.addEventListener("visibilitychange", visibilityChanged);
  visibilityChanged();
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", visibilityChanged);
    if (timer !== undefined) window.clearInterval(timer);
  };
}

export function groupForSpeaker(
  groups: ZoneGroup[],
  speakerIp: string,
): ZoneGroup | undefined {
  return groups.find((group) =>
    group.members.some((member) => member.ip === speakerIp),
  );
}
