import { describe, it, expect } from "vitest";
import { placementPoints, killPoints, tierForPoints, PLACEMENT_POINTS } from "./points";

describe("points", () => {
  it("placement table", () => {
    expect(placementPoints(1)).toBe(10);
    expect(placementPoints(8)).toBe(1);
    expect(placementPoints(9)).toBe(0);
    expect(placementPoints(0)).toBe(0);
    expect(placementPoints(null)).toBe(0);
    expect(placementPoints(1)).toBe(PLACEMENT_POINTS[1]);
  });
  it("kill point per elimination", () => {
    expect(killPoints(0)).toBe(0);
    expect(killPoints(7)).toBe(7);
    expect(killPoints(null)).toBe(0);
  });
  it("tier resolution", () => {
    expect(tierForPoints(0).name).toBe("Rookie");
    expect(tierForPoints(120).name).toBe("Conqueror");
  });
});
