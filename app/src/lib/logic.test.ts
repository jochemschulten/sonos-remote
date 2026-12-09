import { describe, expect, it, vi } from "vitest";
import {
  createLongPress,
  isMobileWidth,
  mixColor,
  nowPlayingText,
  stationGenre,
  stationInitials,
  tintColor,
} from "./logic";
describe("interface helpers", () => {
  it("uses the 900 pixel layout breakpoint", () => {
    expect(isMobileWidth(899)).toBe(true);
    expect(isMobileWidth(900)).toBe(false);
  });
  it("derives initials from the first two words", () => {
    expect(stationInitials("NPO Radio 2")).toBe("R2");
    expect(stationInitials("Radio 538")).toBe("538");
    expect(stationInitials("NPO 3FM")).toBe("3FM");
    expect(stationInitials("NPO Klassiek")).toBe("K");
    expect(stationInitials("Qmusic")).toBe("Q");
    expect(stationInitials("BBC Radio 6 Music")).toBe("R6");
    expect(stationInitials("  jazz  ")).toBe("J");
  });
  it("normalizes station genre and now playing metadata", () => {
    const station = {
      id: "x",
      name: "Radio X",
      url: "x",
      country: "Nederland",
      countrycode: "NL",
      tags: " california,rock",
      codec: "MP3",
      bitrate: 128,
    };
    expect(stationGenre(station)).toBe("California");
    expect(nowPlayingText("listen.mp3", station)).toBe(
      "California · Nederland",
    );
    expect(nowPlayingText("Live concert", station)).toBe("Live concert");
    expect(
      nowPlayingText("listen.mp3", {
        ...station,
        tags: "",
        country: "The United Kingdom Of Great Britain And Northern Ireland",
        countrycode: "GB",
      }),
    ).toBe("Verenigd Koninkrijk");
  });
  it("ignores bitrate and parenthetical words in initials", () => {
    expect(stationInitials("Radio Paradise Mellow Mix 192k")).toBe("RP");
    expect(stationInitials("NPO Radio 2")).toBe("R2");
    expect(stationInitials("NPO 3FM")).toBe("3FM");
  });
  it("tints a logo color over the panel background", () => {
    expect(tintColor("#ffffff")).toBe("#3b3e48");
    expect(tintColor("bad")).toBe("#161925");
    expect(mixColor("#a8361f", "#161925", 0.16)).toBe("#2d1e24");
  });
});

import {
  daysToRecurrence,
  scheduleSegmentAt,
  sortPickerResults,
  stepTime,
} from "./logic";
describe("alarm and schedule helpers", () => {
  it("maps Sonos day sets to supported recurrence values", () => {
    expect(daysToRecurrence([1, 2, 3, 4, 5])).toBe("WEEKDAYS");
    expect(daysToRecurrence([0, 6])).toBe("WEEKENDS");
    expect(daysToRecurrence([0, 1, 2, 3, 4, 5, 6])).toBe("DAILY");
    expect(daysToRecurrence([2, 4])).toBe("ON_24");
    expect(daysToRecurrence([5, 1, 3])).toBe("ON_135");
  });
  it("steps time in five minute increments across hours", () => {
    expect(stepTime(7, 0, "minute", -1)).toEqual({ hour: 6, minute: 55 });
    expect(stepTime(23, 0, "hour", 1)).toEqual({ hour: 0, minute: 0 });
  });
  it("finds the active schedule segment", () => {
    expect(
      scheduleSegmentAt(7, [
        { start: 0, end: 360 },
        { start: 360, end: 540 },
      ]),
    ).toBe(1);
  });
  it("puts own favorites before catalog hits", () => {
    const own = {
      id: "own",
      name: "Jazz Own",
      url: "x",
      country: "",
      countrycode: "",
      tags: "jazz",
      isOwn: true,
    };
    const cat = { ...own, id: "cat", isOwn: false };
    expect(
      sortPickerResults([cat, own], [], [], "jazz").map((s) => s.id),
    ).toEqual(["own", "cat"]);
  });
});

describe("long press", () => {
  it("triggers at 500ms, cancels after movement and suppresses click", async () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const press = createLongPress(fn);
    press.start(0, 0);
    vi.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledOnce();
    expect(press.consumeClick()).toBe(true);
    press.start(0, 0);
    press.move(9, 0);
    vi.advanceTimersByTime(600);
    expect(fn).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});
