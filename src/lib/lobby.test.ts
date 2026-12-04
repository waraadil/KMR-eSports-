import { describe, it, expect } from "vitest";
import {
  lobbyPhase,
  lobbyRevealAtMs,
  LOBBY_PUBLISH_WINDOW_MS,
  LOBBY_REVEAL_OFFSET_MS,
} from "./lobby";

const START = Date.parse("2026-12-04T18:00:00.000Z");

describe("lobbyPhase", () => {
  it("blocks publishing more than 20 minutes out", () => {
    expect(lobbyPhase(START, START - LOBBY_PUBLISH_WINDOW_MS - 1)).toBe("too_early");
    expect(lobbyPhase(START, START - 3 * 60 * 60_000)).toBe("too_early");
  });

  it("opens the publish window exactly 20 minutes out", () => {
    expect(lobbyPhase(START, START - LOBBY_PUBLISH_WINDOW_MS)).toBe("countdown");
  });

  it("counts down anywhere between 20 and 5 minutes out", () => {
    expect(lobbyPhase(START, START - 19 * 60_000)).toBe("countdown");
    expect(lobbyPhase(START, START - 6 * 60_000)).toBe("countdown");
  });

  it("reveals at exactly 5 minutes out", () => {
    expect(lobbyPhase(START, START - LOBBY_REVEAL_OFFSET_MS)).toBe("reveal");
  });

  it("stays in reveal once the start time has passed", () => {
    expect(lobbyPhase(START, START + 1)).toBe("reveal");
    expect(lobbyPhase(START, START + 40 * 60_000)).toBe("reveal");
  });
});

describe("lobbyRevealAtMs", () => {
  it("is five minutes before the start time", () => {
    expect(lobbyRevealAtMs(START)).toBe(START - LOBBY_REVEAL_OFFSET_MS);
  });
});
