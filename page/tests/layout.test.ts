import { describe, expect, it } from "@rstest/core";
import { usesDrawers } from "@/lib/layout";

describe("C4.3 workbench panel constraints", () => {
  it("selects inline panels only when the container fits both rails and the canvas", () => {
    expect(usesDrawers(390, false)).toBe(true);
    expect(usesDrawers(1279, false)).toBe(true);
    expect(usesDrawers(1280, false)).toBe(false);
    expect(usesDrawers(1440, true)).toBe(true);
    expect(usesDrawers(1580, true)).toBe(false);
  });
});
