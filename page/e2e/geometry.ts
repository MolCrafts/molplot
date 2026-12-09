import { expect, type Locator, type Page } from "@playwright/test";

export async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`Missing geometry for ${locator}`);
  return box;
}

export async function expectClearQuickPanel(page: Page) {
  const canvas = page.getByRole("application", { name: "Figure canvas" });
  const quick = page.getByRole("toolbar", { name: "Quick line adjustments" });
  await expect(quick).toBeVisible();
  const menu = await bounds(quick);
  const covered = await canvas.evaluate((el, m) => {
    const intersects = (r: DOMRect) =>
      r.width > 0 &&
      r.height > 0 &&
      r.left < m.x + m.width &&
      m.x < r.right &&
      r.top < m.y + m.height &&
      m.y < r.bottom;
    const rulersAndLabels = el.querySelectorAll(
      '[aria-label$="ruler in millimetres"], svg [id^="xtick_"] [id^="text_"], svg [id^="ytick_"] [id^="text_"], svg text',
    );
    const hits = [...rulersAndLabels]
      .filter((node) => intersects(node.getBoundingClientRect()))
      .map((node) => node.id || node.ariaLabel);
    for (const path of el.querySelectorAll<SVGPathElement>(
      'svg g[id*="series"] > path',
    )) {
      const matrix = path.getScreenCTM();
      if (!matrix) throw new Error("Missing curve coordinates");
      const length = path.getTotalLength();
      for (let i = 0; i <= 100; i++) {
        const point = path
          .getPointAtLength((length * i) / 100)
          .matrixTransform(matrix);
        if (
          point.x > m.x &&
          point.x < m.x + m.width &&
          point.y > m.y &&
          point.y < m.y + m.height
        ) {
          hits.push("curve");
          break;
        }
      }
    }
    return hits;
  }, menu);
  expect(covered).toEqual([]);
}

export async function clickCurve(page: Page) {
  // Use the actual artist path rather than assuming a canvas size or zoom.
  const artist = page
    .locator('[aria-label="Figure canvas"] svg g[id*="series"] > path')
    .first();
  await expect(artist).toBeAttached();
  const at = await page
    .locator('[aria-label="Figure canvas"] svg path')
    .evaluateAll((paths) => {
      const path = paths.find(
        (el) =>
          el.parentElement?.id.includes("series") &&
          el instanceof SVGPathElement,
      ) as SVGPathElement;
      if (!path) throw new Error("No series path found");
      const point = path.getPointAtLength(path.getTotalLength() * 0.35);
      const matrix = path.getScreenCTM();
      if (!matrix) throw new Error("Curve is not mounted");
      const screen = point.matrixTransform(matrix);
      return { x: screen.x, y: screen.y };
    });
  await page.mouse.click(at.x, at.y);
  return at;
}
