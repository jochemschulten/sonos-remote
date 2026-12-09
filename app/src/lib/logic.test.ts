import { describe, expect, it } from "vitest";
import { isMobileWidth, mixColor, stationInitials, tintColor } from "./logic";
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
