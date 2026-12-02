import { describe, expect, it } from "@rstest/core";
import { clampBox, hitBox } from "@/lib/overlay";

import { placeQuickMenu } from "@/lib/quick-menu";

describe("clampBox", () => {
  it("keeps an on-paper box", () => {
    const { box, clipped } = clampBox({ x: 0.2, y: 0.3, w: 0.1, h: 0.1 });
    expect(clipped).toBe(false);
    expect(box).toEqual({ x: 0.2, y: 0.3, w: 0.1, h: 0.1 });
  });

  it("clips a box that leaves the paper", () => {
    const { box, clipped } = clampBox({ x: -0.1, y: 0.2, w: 0.3, h: 0.1 });
    expect(clipped).toBe(true);
    expect(box.x).toBe(0);
    expect(box.w).toBeCloseTo(0.2);
  });

  it("pins a fully off-paper box to the nearest edge", () => {
    const { box, clipped } = clampBox({ x: -0.5, y: -0.5, w: 0.1, h: 0.1 });
    expect(clipped).toBe(true);
    expect(box.x).toBe(0);
    expect(box.y).toBe(0);
    expect(box.w).toBeGreaterThan(0);
    expect(box.h).toBeGreaterThan(0);
  });
});

describe("hitBox", () => {
  const panel = {
    id: "panel-0",
    role: "panel",
    box: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
  };
  const figure = {
    id: "figure-0",
    role: "figure",
    box: { x: 0, y: 0, w: 1, h: 1 },
  };

  it("falls through to the panel when the click is in the axes but not on a line", () => {
    expect(hitBox({ x: 0.5, y: 0.2 }, [panel, figure])).toBe("panel-0");
  });

  it("selects the figure in the margin", () => {
    expect(hitBox({ x: 0.02, y: 0.02 }, [panel, figure])).toBe("figure-0");
  });
});

describe("placeQuickMenu", () => {
  const menu = { w: 180, h: 32 };
  const bounds = { w: 400, h: 300 };
  it("opens beside a click and flips left at the right edge", () => {
    expect(placeQuickMenu({ x: 200, y: 120 }, bounds, menu)).toEqual({
      x: 210,
      y: 130,
    });
    expect(placeQuickMenu({ x: 390, y: 120 }, bounds, menu)).toEqual({
      x: 200,
      y: 130,
    });
  });
  it("stays beside the pointer even when every nearby position contains chart ink", () => {
    const position = placeQuickMenu(
      { x: 200, y: 120 },
      { w: 1000, h: 800 },
      menu,

      [],
      () => [{ left: 0, right: 1000 }],
    );
    expect(position).toEqual({ x: 210, y: 130 });
  });
  it("keeps the popup visible after the selected point is panned offscreen", () => {
    expect(placeQuickMenu({ x: 900, y: 900 }, bounds, menu)).toEqual({
      x: 210,
      y: 258,
    });
    expect(placeQuickMenu({ x: -900, y: -900 }, bounds, menu)).toEqual({
      x: 10,
      y: 10,
    });
  });
});
