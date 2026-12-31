import { describe, expect, it } from "@rstest/core";
import { workbenchTheme } from "@/styles/brand";

describe("C2.7 workbench theme", () => {
  it("is the family teal ramp in both modes, with no theme swap", () => {
    expect(workbenchTheme(false).colorBrandBackground).toBe("#0d7377");
    // Dark mode reads brand foreground from step 120 (C2.7).
    expect(workbenchTheme(true).colorBrandForeground1).toBe("#5cbab9");
    expect(workbenchTheme.length).toBe(1);
  });
});
