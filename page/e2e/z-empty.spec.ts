import { expect, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";
import { contrast } from "./contrast";

for (const mode of ["light", "dark"] as const) {
  test(`C2.7 C7.3 C8.1 open an editable example from the empty workbench in ${mode}`, async ({
    page,
  }) => {
    await page.setViewportSize(
      mode === "light"
        ? { width: 1440, height: 900 }
        : { width: 2560, height: 1291 },
    );
    await page.emulateMedia({ colorScheme: mode });
    await page.route("**/api/figures", (route) =>
      route.fulfill({ json: { figures: [] } }),
    );
    await page.goto("/");
    const action = page.getByRole("button", { name: "Open", exact: true });
    await expect(
      page.getByRole("heading", { name: "No figures" }),
    ).toBeVisible();
    expect(await accessibilityViolations(page)).toEqual([]);
    for (const state of ["", "Hover", "Pressed"]) {
      if (state === "Hover") await action.hover();
      if (state === "Pressed") await page.mouse.down();
      const colors = await action.evaluate((el, suffix) => {
        const sample = document.createElement("span");
        el.append(sample);
        sample.style.color = `var(--colorBrandBackground${suffix})`;
        const background = getComputedStyle(sample).color;
        sample.remove();
        return [getComputedStyle(el).color, background];
      }, state);
      await expect(action).toHaveCSS("background-color", colors[1]);
      const rgb = colors.map((v) => (v.match(/[\d.]+/g) ?? []).map(Number));
      expect(contrast(rgb[0], rgb[1])).toBeGreaterThanOrEqual(4.5);
    }
    await page.unroute("**/api/figures");
    await page.mouse.up();
    await expect(
      page.getByRole("img", { name: "Reaction kinetics", exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("toolbar", { name: "Format selection" })
        .getByLabel("Line width"),
    ).toBeEnabled();
  });
}
