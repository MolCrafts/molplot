import { describe, expect, it } from "@rstest/core";
import { exportUrl } from "@/lib/host";
import { parseFigureSvg } from "@/lib/svg";

describe("host urls", () => {
  it("scopes downloads and previews to a figure and revision", () => {
    expect(exportUrl("pdf", 4, true, "figure/a")).toBe(
      "/api/export/pdf?r=4&figure=figure%2Fa&download=true",
    );
    expect(exportUrl("svg", 1, false, "a")).toBe(
      "/api/export/svg?r=1&figure=a",
    );
  });
});

describe("svg helpers", () => {
  it("parses matplotlib pt sizes into mm", () => {
    const size = parseFigureSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="72pt" height="36pt"></svg>',
    );
    expect(size.widthMm).toBeCloseTo(25.4);
    expect(size.heightMm).toBeCloseTo(12.7);
  });
});
