import { join } from "node:path";
import { expect, type Locator, test } from "@playwright/test";
import { bounds } from "./geometry";
import { openReport } from "./report";
import { root } from "./runtime";

async function typography(label: Locator) {
  return label.evaluate((el) => {
    const css = getComputedStyle(el);
    return [
      css.fontFamily,
      css.fontSize,
      css.lineHeight,
      css.fontWeight,
      css.color,
    ];
  });
}

async function glyph(svg: Locator) {
  return svg.evaluate((el: SVGSVGElement) => {
    const path = el.querySelector("path");
    const rect = el.getBoundingClientRect();
    const matrix = el.getScreenCTM();
    if (!path || !matrix) throw new Error("Missing rendered icon geometry");
    return {
      path: path.getAttribute("d"),
      color: getComputedStyle(path).fill,
      size: [rect.width, rect.height],
      // Translation depends on the host. The linear part describes the painted glyph.
      orientation: [matrix.a, matrix.b, matrix.c, matrix.d].map(
        (n) => Math.round(n * 1000) / 1000,
      ),
    };
  });
}

async function appearances(bar: Locator, statement: string) {
  const sentence = bar.getByText(statement, { exact: true });
  const label = bar.getByText("Details", { exact: true });
  const icons = bar.locator("svg:visible");
  const states = [];
  for (const expanded of [false, true]) {
    if (expanded) {
      await bar
        .getByRole("button", { name: "Details" })
        .or(bar.locator("summary"))
        .click();
      await expect(bar.getByText(statement, { exact: true })).toBeVisible();
      await expect(bar.locator("code, details > span").last()).toBeVisible();
    }

    const box = await bounds(bar);
    const status = await bounds(icons.first());
    const marker = await bounds(icons.nth(1));
    states.push({
      status: await glyph(icons.first()),
      marker: await glyph(icons.nth(1)),
      sentence: await typography(sentence),
      details: await typography(label),
      statusOffset: [status.x - box.x, status.y - box.y],
      markerTop: marker.y - box.y,
      statusGap: (await bounds(sentence)).x - status.x - status.width,
      surface: await bar.evaluate((el) => {
        const css = getComputedStyle(el);
        return [css.padding, css.backgroundColor, css.borderColor];
      }),
    });
  }
  return states;
}

for (const theme of ["light", "dark"] as const) {
  test(`C7.4 · both startup notices match the shared native error bar in ${theme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.setViewportSize(
      theme === "dark"
        ? { width: 2560, height: 1291 }
        : { width: 1440, height: 900 },
    );
    const alert = page.getByRole("alert").filter({ hasText: "Details" });
    await openReport(
      page,
      {
        title: "Rates",
        mark: "point",
        data: { values: [{ x: 1 }] },
        encoding: { x: { field: "x", type: "quantitative" } },
      },
      `theme="${theme}"`,
    );
    await page.evaluate(() => {
      Object.defineProperty(window, "showSaveFilePicker", {
        value: async () => {
          throw new Error("Write permission expired");
        },
      });
    });
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const dialog = page.locator("fluent-dialog");
    await expect(dialog.getByAltText("Image being exported")).toBeVisible();
    await dialog.getByText("Save", { exact: true }).click();
    const reference = await appearances(alert, "Could not save rates.png.");

    await page.route("**/bundle/*~mount.js", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: 'throw new Error("Chart controls unavailable")',
      }),
    );
    await page.reload();
    expect(
      await appearances(alert, "Could not load the chart controls."),
    ).toEqual(reference);
    await expect(
      alert.getByText("Chart controls unavailable", { exact: true }),
    ).toBeVisible();

    await page.route("**/startup", (r) =>
      r.fulfill({
        path: join(root, "python/src/molplot/host/static/index.html"),
      }),
    );
    await page.goto("/startup");
    expect(await appearances(alert, "Could not load the workbench.")).toEqual(
      reference,
    );
  });
}
