import { expect, type Page, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";
import { clickCurve } from "./geometry";

async function openEditor(page: Page) {
  await page.goto("/");
  await expect(
    page
      .getByRole("toolbar", { name: "Format selection" })
      .getByLabel("Line width"),
  ).toBeEnabled();
}
test("C5.1 C8.2 C9.1 line width in points edits a 144-DPI figure and survives reload", async ({
  page,
  request,
}) => {
  await openEditor(page);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const line = inspector.getByRole("button", { name: "Line", exact: true });
  for (
    let stop = 0;
    stop < 30 && !(await line.evaluate((el) => el === document.activeElement));
    stop++
  ) {
    await page.keyboard.press("Tab");
  }
  await expect(line).toBeFocused();
  await expect(line).toHaveAttribute("aria-expanded", "true");
  const width = inspector.getByRole("textbox", { name: "Width", exact: true });
  await page.keyboard.press("Tab"); // Line color
  await page.keyboard.press("Tab"); // Hex color
  await page.keyboard.press("Tab"); // Line width
  await expect(width).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("2.75");
  await width.press("Enter");
  const artist = page
    .getByRole("img", { name: "First figure", exact: true })
    .locator('g[id*="series"] > path')
    .first();
  await expect(artist).toHaveCSS("stroke-width", "2.75px");
  const catalog = await (await request.get("/api/figures")).json();
  const result = await (
    await request.get(`/api/result?figure=${catalog.figures[0].id}`)
  ).json();
  expect(result.figureDpi[result.scene.root.id]).toBe(144);
  const exported = await (
    await request.get(`/api/export/svg?figure=${catalog.figures[0].id}`)
  ).text();
  expect(exported).toMatch(/stroke-width:\s*2\.75\b/);
  await page.reload();
  await expect(
    page
      .getByRole("toolbar", { name: "Format selection" })
      .getByLabel("Line width"),
  ).toHaveValue("2.75");
});
test("C1.5 C8.2 keyboard resizing restores the split after reload", async ({
  page,
}) => {
  await openEditor(page);
  const divider = page.getByRole("separator", { name: "Resize left panel" });
  const bounds = () =>
    page
      .getByRole("complementary", { name: "Figure navigation" })
      .evaluate((el) => el.getBoundingClientRect().width);
  const initial = await bounds();
  await divider.press("ArrowRight");
  await expect.poll(bounds).toBeGreaterThan(initial + 2);
  const resized = await bounds();
  await page.reload();
  await expect.poll(bounds).toBeCloseTo(resized, 0);
});
test("C2.1 C2.3 C2.4 C9.1 the provider, portal and canvas follow one appearance preference", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openEditor(page);
  const provider = page.locator("#root .fui-FluentProvider");
  await expect(provider).toHaveCount(1);
  const canvas = page.getByRole("application", { name: "Figure canvas" });
  const quick = page.getByRole("toolbar", { name: "Quick line adjustments" });
  const background = () =>
    canvas.evaluate((el) => getComputedStyle(el).backgroundColor);
  const light = await background();
  const path = page
    .getByRole("img", { name: "First figure", exact: true })
    .locator('g[id*="series"] > path')
    .first();
  const ink = await path.evaluate((el) => getComputedStyle(el).stroke);
  await clickCurve(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(provider).toHaveCSS("color-scheme", "dark");
  await expect.poll(background).not.toBe(light);
  await expect(quick).toHaveCSS(
    "background-color",
    await provider.evaluate((el) => getComputedStyle(el).backgroundColor),
  );
  await expect(path).toHaveCSS("stroke", ink);
  await page.getByRole("button", { name: "Theme" }).click();
  await page.getByRole("menuitemradio", { name: "Light", exact: true }).click();
  await expect.poll(background).toBe(light);
  await page.reload();
  await expect(provider).toHaveCSS("color-scheme", "light");
});
for (const theme of ["light", "dark"] as const) {
  test(`C8.1 the populated editor passes WCAG 2.1 AA in ${theme}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(
      theme === "dark"
        ? { width: 2560, height: 1291 }
        : { width: 1440, height: 900 },
    );
    await page.emulateMedia({ colorScheme: theme });
    await openEditor(page);
    await page.getByRole("button", { name: "Line", exact: true }).click();
    await expect(
      page.getByRole("textbox", { name: "Width", exact: true }),
    ).toBeVisible();
    expect(await accessibilityViolations(page)).toEqual([]);
    const path = testInfo.outputPath(`editor-${theme}.png`);
    await page.screenshot({ path });
    await testInfo.attach(`editor-${theme}`, {
      path,
      contentType: "image/png",
    });
  });
}
test("C8.2 C8.3 keyboard focus is visible and returns from the export menu", async ({
  page,
}) => {
  await openEditor(page);
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("img", { name: "MolPlot", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  const first = page.getByRole("button", { name: "Open Vega-Lite file" });
  await expect(first).toBeFocused();
  expect(
    await first.evaluate((el) => {
      const ring = getComputedStyle(el, "::after");
      return (
        (ring.borderTopStyle !== "none" &&
          parseFloat(ring.borderTopWidth) > 0) ||
        getComputedStyle(el).outlineStyle !== "none"
      );
    }),
  ).toBe(true);
  await page.keyboard.press("End");
  const trigger = page.getByRole("button", { name: "Export" });
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "PDF" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});
test("C4.3 C8.2 editing at 200% zoom keeps reverse Tab inside the inspector drawer", async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() => {
    document.documentElement.style.zoom = "2";
  });
  await page.getByRole("button", { name: "Open right panel" }).click();
  const drawer = page.getByRole("dialog", { name: "Inspector" });
  const close = drawer.getByRole("button", { name: "Close side panel" });
  await close.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(
    drawer.getByRole("button", { name: "Advanced settings" }),
  ).toBeFocused();
  await drawer.getByRole("button", { name: "Line", exact: true }).click();
  const field = drawer.getByRole("textbox", { name: "Width", exact: true });
  await expect(field).toBeInViewport();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
});

test("C2.6 forced colors keep figure editing and export available", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openEditor(page);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector
    .getByRole("button", { name: "Line", exact: true })
    .press("Enter");
  await expect(
    inspector.getByRole("textbox", { name: "Width", exact: true }),
  ).toBeEditable();
  await page.getByRole("button", { name: "Export" }).press("Enter");
  await expect(page.getByRole("menuitem", { name: "SVG" })).toBeVisible();
});
