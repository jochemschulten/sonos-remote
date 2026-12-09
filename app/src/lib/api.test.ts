import { describe, expect, it } from "vitest";
import { api } from "./api";

describe("browser mock API", () => {
  it("paginates catalog searches using the requested offset", async () => {
    const first = await api.search("", undefined, undefined, undefined, 0, 3);
    const second = await api.search("", undefined, undefined, undefined, 3, 3);

    expect(first.stations).toHaveLength(3);
    expect(second.stations).toHaveLength(3);
    expect(second.stations[0].id).not.toBe(first.stations[0].id);
  });

  it("moves a station to the front of recent only once when replayed", async () => {
    await api.playStation(
      "mock",
      "https://streams.example.test/radio2.mp3",
      "NPO Radio 2",
      "radio2",
    );
    await api.playStation(
      "mock",
      "https://streams.example.test/radio2.mp3",
      "NPO Radio 2",
      "radio2",
    );

    const recent = await api.recent();
    expect(recent[0].id).toBe("radio2");
    expect(recent.filter((station) => station.id === "radio2")).toHaveLength(1);
  });
});
