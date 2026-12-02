import { describe, expect, it } from "@rstest/core";
import { mmToPx, rulerTicks } from "@/lib/ruler";

describe("rulerTicks", () => {
  it("marks every 5 mm as major", () => {
    const ticks = rulerTicks(12, 120);
    expect(ticks[0]).toEqual({ mm: 0, major: true, label: false });
    expect(ticks[1]).toEqual({ mm: 1, major: false, label: false });
    expect(ticks[5]).toEqual({ mm: 5, major: true, label: true });
    expect(ticks[ticks.length - 1]?.mm).toBe(12);
  });
});

describe("mmToPx", () => {
  it("maps millimetres onto the paper pixel length", () => {
    expect(mmToPx(43.2, 86.4, 400)).toBeCloseTo(200);
  });
});
