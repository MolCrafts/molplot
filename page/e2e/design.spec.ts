import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";
import {
  expectErrorDisclosure,
  expectFixedDisclosure,
  expectScrollableDiagnostic,
} from "./error-bar";
import { bounds } from "./geometry";
import { openReport } from "./report";
import { root } from "./runtime";

const commands = [
  "Open Vega-Lite file",
  "Save editable figure",
  "Undo last edit",
  "Redo",
  "Restore script style",
  "Canvas grid",
  "Fit canvas (F)",
  "Toggle left panel",
  "Toggle right panel",
  "Theme",
  "Export",
];

for (const [width, height, theme, left, right] of [
  [1440, 900, "light", 264, 320],
  [2560, 1291, "dark", 288, 384],
] as const) {
  test(`Frames 01, 02, 04 and 09 · C5.8 C8.7 · commands, rails and selection in ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/");
    const bar = page.getByRole("toolbar", { name: "Figure commands" });
    const ribbon = page.getByRole("toolbar", { name: "Format selection" });
    await expect(ribbon.getByLabel("Line width")).toBeEnabled();
    expect((await bounds(page.locator("main > header"))).height).toBe(40);
    expect((await bounds(ribbon)).height).toBe(40);
    const inspector = page.getByRole("complementary", { name: "Inspector" });
    for (const field of await inspector
      .locator("label:visible, input:visible, select:visible")
      .all())
      await expect(field).toHaveCSS("font-size", "14px");
    const markers = inspector.getByText("Markers", { exact: true });
    await expect(markers).toHaveCSS("font-size", "14px");
    await expect(markers).toHaveCSS("font-weight", "600");
    const thumb = page
      .getByRole("navigation", { name: "Figures" })
      .getByRole("button", { pressed: true });
    const selectedFill = await thumb.evaluate((el) => {
      const probe = document.createElement("span");
      probe.style.color = "var(--colorSubtleBackgroundSelected)";
      el.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    await expect(thumb).toHaveCSS("background-color", selectedFill);
    const selected = ribbon.getByText("First curve", { exact: true });
    const symbol = await bounds(selected.locator("svg"));
    expect(symbol.width).toBeGreaterThanOrEqual(16);
    expect(symbol.x + symbol.width).toBeLessThan(
      (await bounds(selected)).x + (await bounds(selected)).width,
    );
    const buttons = bar.getByRole("button");
    expect(
      await buttons.evaluateAll((els) =>
        els.map((el) => el.getAttribute("aria-label")),
      ),
    ).toEqual(commands);
    for (const name of commands) {
      const command = bar.getByRole("button", { name, exact: true });
      const box = await bounds(command);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
      expect((await command.innerText()).trim()).toBe("");
      await command.hover();
      await expect(
        page.getByRole("tooltip", { name, exact: true }),
      ).toBeVisible();
    }
    for (const [name, size] of [
      ["Figure navigation", left],
      ["Inspector", right],
    ] as const) {
      expect(
        (await bounds(page.getByRole("complementary", { name }))).width,
      ).toBeCloseTo(size, 0);
    }
    const tabs = page
      .getByRole("tablist", { name: "Figure navigation" })
      .getByRole("tab");
    await expect(tabs).toHaveText(["", ""]);
    await expect(tabs.nth(0)).toHaveAccessibleName("Figures");
    await expect(tabs.nth(1)).toHaveAccessibleName("Elements");
    for (const name of ["Figures", "Elements"]) {
      await page.getByRole("tab", { name, exact: true }).hover();
      await expect(
        page.getByRole("tooltip", { name, exact: true }),
      ).toBeVisible();
    }
    const swatch = ribbon.getByRole("button", { name: "Line color" });
    await swatch.click();
    const picker = page.getByRole("dialog", { name: "Line color" });
    await expect(picker.getByRole("slider", { name: "Hue" })).toBeVisible();
    expect(await accessibilityViolations(page)).toEqual([]);
    await picker.getByLabel("Hex color").press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(swatch).toBeFocused();
    const field = ribbon.getByLabel("Line width").locator("..");
    await expect(field).toHaveCSS("border-top-width", "0px");
    await expect(field).toHaveCSS("border-bottom-width", "1px");
    await page
      .getByRole("application", { name: "Figure canvas" })
      .press("Escape");
    await expect(ribbon).toHaveText("Nothing selected");
    await expect(ribbon.getByText("Nothing selected")).toHaveCSS(
      "font-weight",
      "400",
    );
    expect((await bounds(ribbon)).height).toBe(40);
    await bar.getByRole("button", { name: "Export", exact: true }).click();
    await expect(page.getByRole("menuitem")).toHaveText(["PDF", "SVG", "PNG"]);
  });
}

test("Frame 05 · C7.3 · one Open action and the runnable host command", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/api/figures", (route) =>
    route.fulfill({ json: { figures: [] } }),
  );
  await page.goto("/");
  const state = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "No figures" }) });
  await expect(state.getByRole("button")).toHaveText(["Open", ""]);
  await state.getByRole("button", { name: "Copy command" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "molplot serve plot.py",
  );
  await expect(state.getByRole("status")).toHaveText("Copied");
});

test("Frames 07 and 08 · C1.1 C4.4 C8.2 C8.3 · report commands and export geometry, validation and dismissal", async ({
  page,
  context,
}) => {
  await openReport(
    page,
    {
      title: "Reaction rates",
      mark: "line",
      data: {
        values: [
          { step: 0, rate: 2 },
          { step: 1, rate: 3 },
          { step: 2, rate: 2.5 },
        ],
      },
      encoding: {
        x: { field: "step", type: "quantitative" },
        y: { field: "rate", type: "quantitative" },
      },
    },
    'mode="readonly" theme="light"',
  );
  const chart = page.locator("molplot-chart");
  await expect(chart).toHaveAttribute("data-state", "ready");
  const bar = chart.getByRole("toolbar");
  const buttons = bar.getByRole("button");
  const names = [
    "Open chart file",
    "Edit figure",
    "Zoom in (+)",
    "Zoom out (-)",
    "Reset view (F)",
    "Fullscreen",
    "Data table",
    "Export",
  ];
  for (const [index, name] of names.entries()) {
    const button = buttons.nth(index);
    await expect(button).toHaveAccessibleName(name);
    await button.hover();
    await expect(
      page.getByRole("tooltip", { name, exact: true }),
    ).toBeVisible();
    const box = await bounds(button);
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
  }
  await expect(bar.getByRole("button", { name: "Edit figure" })).toBeDisabled();
  await expect(chart.getByText("3 points", { exact: true })).toBeVisible();
  expect((await bounds(chart.locator(".molplot-chart__header"))).height).toBe(
    40,
  );
  const opener = bar.getByRole("button", { name: "Export" });
  await opener.click();
  const dialog = page.locator("fluent-dialog");
  const input = (name: string) =>
    dialog.getByRole("textbox", { name, exact: true });
  await expect(dialog.getByAltText("Image being exported")).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Format" })).toBeVisible();
  const dialogMark = dialog.getByRole("img", { name: "MolPlot", exact: true });
  await expect(dialogMark).toBeVisible();
  await expect(dialog.getByText("MolPlot", { exact: true })).toBeHidden();
  await dialogMark.focus();
  await expect(dialog.getByText("MolPlot", { exact: true })).toBeVisible();
  // Chromium exposes native Fluent control roles through ElementInternals.
  const client = await context.newCDPSession(page);
  const { nodes } = await client.send("Accessibility.getFullAXTree");
  for (const [name, role] of [
    ["Close", "button"],
    ["Manual crop", "button"],
    ["Auto crop", "button"],
    ["Reset crop and refresh capture", "button"],
    ["Transparent", "switch"],
    ["Lock aspect ratio", "button"],
    ["Cancel", "button"],
    ["Save", "button"],
  ]) {
    expect(
      nodes.some(
        (node) => node.name?.value === name && node.role?.value === role,
      ),
    ).toBe(true);
  }
  await client.detach();
  for (const name of [
    "Close",
    "Manual crop",
    "Auto crop",
    "Reset crop and refresh capture",
    "Lock aspect ratio",
  ]) {
    const command = dialog.getByLabel(name, { exact: true });
    await command.hover();
    await expect(dialog.getByText(name, { exact: true })).toBeVisible();
    const box = await bounds(command);
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
  }
  const formats = dialog.getByRole("combobox", { name: "Format" });
  await formats.click();
  await expect(formats).toHaveAttribute("aria-expanded", "true");
  await formats.press("Escape");
  await expect(formats).toHaveAttribute("aria-expanded", "false");
  await expect(
    page.getByRole("dialog", { name: "Export image" }),
  ).toBeVisible();

  const boxes = await Promise.all(
    ["Width", "Height", "DPI", "File name"].map((name) => bounds(input(name))),
  );
  expect(
    Math.max(...boxes.map((b) => b.y)) - Math.min(...boxes.map((b) => b.y)),
  ).toBeLessThan(2);
  await input("Width").fill("0");
  await dialog.getByText("Save", { exact: true }).click();
  await expect(
    dialog.getByRole("alert").filter({ hasText: "whole number" }),
  ).toBeVisible();
  await expect(input("Width")).toBeFocused();
  await input("Width").fill("720");
  await expect(dialog.getByText("720 ×", { exact: false })).toBeVisible();
  await expect(
    dialog.getByRole("alert").filter({ hasText: "whole number" }),
  ).toHaveCount(0);
  await dialog.getByText("Cancel", { exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("Frame 05 · C5.2 C7.3 · a read-only host cannot add a sample from the empty data panel", async ({
  page,
}) => {
  await page.route("**/api/result?*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), datasets: [] },
    });
  });
  await page.goto("/?mode=readonly");
  const rail = page.getByRole("complementary", { name: "Inspector" });
  await expect(
    rail.getByRole("heading", { name: "No series data" }),
  ).toBeVisible();
  await expect(
    rail.getByRole("button", { name: "Open example figure" }),
  ).toBeDisabled();
});

test("Frame 08 · C7.4 · export discloses a save failure and retries the named file", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "showSaveFilePicker", {
      configurable: true,
      value: () =>
        Promise.reject(
          new DOMException("Write permission expired", "NotAllowedError"),
        ),
    }),
  );
  await openReport(
    page,
    {
      title: "Reaction rates",
      mark: "point",
      data: { values: [{ x: 1 }] },
      encoding: { x: { field: "x", type: "quantitative" } },
    },
    'mode="edit"',
  );
  const chart = page.locator("molplot-chart");
  await expect(chart).toHaveAttribute("data-state", "ready");
  await chart.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.locator("fluent-dialog");
  await expect(dialog.getByAltText("Image being exported")).toBeVisible();
  await dialog.getByText("Save", { exact: true }).click();
  const notice = dialog
    .getByRole("alert")
    .filter({ hasText: "Could not save reaction-rates.png." });
  await expect(notice).toBeVisible();
  await expectErrorDisclosure(notice, "Could not save reaction-rates.png.");
  await expect(notice.locator("code")).toBeVisible();
  await expect(notice.locator("code")).toHaveText("Write permission expired");
  expect(await accessibilityViolations(page)).toEqual([]);
  await page.evaluate(() =>
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined }),
  );
  const saved = page.waitForEvent("download");
  await dialog.getByText("Save", { exact: true }).click();
  expect((await saved).suggestedFilename()).toBe("reaction-rates.png");
  await expect(notice).toHaveCount(0);
});

test("Frame 08 · C4.3 C5.1 · export fields reflow without overlapping their neighbors", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openReport(
    page,
    {
      mark: "point",
      data: { values: [{ x: 1 }] },
      encoding: { x: { field: "x", type: "quantitative" } },
    },
    'mode="edit"',
  );
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.locator("fluent-dialog");
  await expect(dialog.getByAltText("Image being exported")).toBeVisible();
  const unitSize = await dialog
    .getByRole("textbox", { name: "Width" })
    .evaluate((el) => getComputedStyle(el).fontSize);
  await expect(dialog.getByText("px", { exact: true }).first()).toHaveCSS(
    "font-size",
    unitSize,
  );
  const fields = [
    ...(await dialog.locator('fluent-text-input [part="root"]').all()),
    dialog.getByLabel("Lock aspect ratio", { exact: true }),
    // The dropdown's host can be narrower than the painted control.
    dialog.locator("fluent-dropdown .control"),
  ];
  expect(fields).toHaveLength(6);
  for (const width of [1440, 673, 672, 390, 369, 368, 320, 240]) {
    await page.setViewportSize({ width, height: 900 });
    const frame = await bounds(
      page.getByRole("dialog", { name: "Export image" }),
    );
    const boxes = await Promise.all(fields.map(bounds));
    for (const [i, a] of boxes.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(frame.x);
      expect(a.x + a.width).toBeLessThanOrEqual(frame.x + frame.width);
      for (const b of boxes.slice(i + 1)) {
        const overlap =
          Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const sharedHeight =
          Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(
          Math.min(overlap, sharedHeight),
          `export fields at ${width}px`,
        ).toBeLessThanOrEqual(0);
      }
    }
  }
});

test("Frame 06 · C7.4 · dismiss a load failure and reopen the same figure", async ({
  page,
}) => {
  await page.route("**/api/result?*", (route) =>
    route.fulfill({ status: 500 }),
  );
  await page.goto("/");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Could not load First figure.");
  await expectErrorDisclosure(alert, "Could not load First figure.", true);
  await alert.getByRole("button", { name: "Dismiss error" }).click();
  await expect(alert).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Export", exact: true }),
  ).toBeDisabled();
  await page.unroute("**/api/result?*");
  await page
    .getByRole("navigation", { name: "Figures" })
    .getByRole("button", { name: /First figure/ })
    .click();
  await expect(
    page
      .getByRole("application", { name: "Figure canvas" })
      .getByRole("img", { name: "First figure", exact: true }),
  ).toBeVisible();
});

test("Frame 02 · C8.2 · activate a tree row independently of expanding it", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Elements" }).click();
  const axes = page.getByRole("treeitem", { name: /^Panel/ }).first();
  await expect(axes).toHaveAttribute("aria-expanded", "true");
  await axes.getByText("Axes", { exact: true }).click();
  await expect(axes).toHaveAttribute("aria-selected", "true");
  await expect(axes).toHaveAttribute("aria-expanded", "true");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByLabel("X min")).toBeVisible();
  await expect(inspector.getByLabel("X min")).toHaveCSS("font-size", "14px");
  await expect(
    page.getByRole("tree", { name: "Scene" }).getByRole("radio"),
  ).toHaveCount(0);
  await axes.press("ArrowLeft");
  await expect(axes).toHaveAttribute("aria-expanded", "false");
  await axes.press("ArrowRight");
  await expect(axes).toHaveAttribute("aria-expanded", "true");
  const title = page.getByRole("treeitem", { name: "Title — First figure" });
  await title.press("Space");
  await expect(title).toHaveAttribute("aria-selected", "true");
  await expect(axes).toHaveAttribute("aria-selected", "false");
});

test("C4.4 C7.4 · embedded chart toolbar opens a replacement for a broken chart", async ({
  page,
}) => {
  await openReport(page, "Invalid JSON", 'label="Spectrum"');
  const chart = page.locator("molplot-chart");
  const bar = chart.getByRole("toolbar");
  await expect(
    chart.getByRole("img", { name: "MolPlot", exact: true }),
  ).toBeVisible();
  await expect(chart.getByText("MolPlot", { exact: true })).toHaveCount(0);
  await expectErrorDisclosure(
    chart.getByRole("alert"),
    "Could not display Spectrum.",
  );
  const picker = page.waitForEvent("filechooser");
  await bar.getByRole("button", { name: "Open chart file" }).click();
  await (await picker).setFiles({
    name: "spectrum.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        mark: "point",
        data: { values: [{ x: 2 }] },
        encoding: { x: { field: "x", type: "quantitative" } },
      }),
    ),
  });
  await expect(chart).toHaveAttribute("data-state", "ready");
  await expect(chart.getByRole("alert")).toHaveCount(0);
});

test.describe("before the editor bundle is available", () => {
  test.use({ javaScriptEnabled: false });
  test("C4.4 C7.4 · the host mark and startup disclosure work without JavaScript", async ({
    page,
  }) => {
    await page.route("**/startup", (route) =>
      route.fulfill({
        path: join(root, "python/src/molplot/host/static/index.html"),
      }),
    );
    await page.goto("/startup");
    const header = page.locator("header");
    await expect(header.getByRole("img", { name: "MolPlot" })).toHaveAttribute(
      "title",
      "MolPlot",
    );
    await expect(header).toHaveText("");
    const bar = page.getByRole("alert");
    const disclosure = bar.getByText("Details", { exact: true });
    const message = bar.getByText("Could not load the workbench.");
    const closed = await bounds(bar),
      label = await bounds(message),
      trigger = await bounds(disclosure);
    expect(closed.height).toBeLessThan(48);
    expect(trigger.x).toBeGreaterThan(label.x);
    expect(
      Math.abs(trigger.y + trigger.height / 2 - label.y - label.height / 2),
    ).toBeLessThan(2);
    await expect(bar.getByRole("link").or(bar.getByRole("button"))).toHaveCount(
      0,
    );
    await expectFixedDisclosure(
      bar,
      "Could not load the workbench.",
      disclosure,
      bar.getByText(/UI is not built/),
    );
    expect((await bounds(bar)).height).toBeGreaterThan(closed.height);
  });
});

// Keep one unbroken path and a recognizable last line in a 60-line diagnostic.
const diagnosticLines = Array.from({ length: 60 }, (_, index) =>
  index === 1 ? "unbroken_token".repeat(220) : `Diagnostic line ${index + 1}`,
);
const diagnosticText = diagnosticLines.join("\n");

test("C7.4 · startup Details contains a 60-line chart-controls failure", async ({
  page,
}) => {
  await page.route("**/bundle/*~mount.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `throw new Error(${JSON.stringify(diagnosticText)})`,
    }),
  );
  await openReport(page, { mark: "point", data: { values: [] } }, "");
  const bar = page.getByRole("alert");
  await expectFixedDisclosure(
    bar,
    "Could not load the chart controls.",
    bar.getByText("Details", { exact: true }),
    bar.locator("code"),
  );
  await expectScrollableDiagnostic(bar, diagnosticText);
});

test("C7.4 · a long filename wraps and leaves Details and dismiss reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.evaluate((value) => {
    File.prototype.text = async () => {
      throw new Error(value);
    };
  }, diagnosticLines.join("\n\n"));
  const name = `${"long-unbroken-filename".repeat(7)}.json`;
  await page.getByRole("button", { name: "More figure commands" }).click();
  const opening = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Open Vega-Lite file" }).click();
  await (await opening).setFiles({
    name,
    mimeType: "application/json",
    buffer: Buffer.from("?"),
  });
  const bar = page.getByRole("alert");
  const sentence = bar.getByText(`Could not open ${name}.`, { exact: true });
  const metrics = await sentence.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return {
      lines: [...range.getClientRects()].map((r) => ({
        left: r.left,
        right: r.right,
      })),
      width: innerWidth,
    };
  });
  expect(metrics.lines.length).toBeGreaterThan(1);
  const details = bar.getByRole("button", { name: "Details" });
  const trigger = await bounds(details);
  for (const line of metrics.lines) {
    expect(line.left).toBeGreaterThanOrEqual(0);
    expect(line.right).toBeLessThanOrEqual(trigger.x + 1);
  }
  const dismiss = await bounds(
    bar.getByRole("button", { name: "Dismiss error" }),
  );
  expect(dismiss.x + dismiss.width).toBeLessThanOrEqual(metrics.width);
  const diagnostic = bar.locator("code");
  await expectFixedDisclosure(
    bar,
    `Could not open ${name}.`,
    details,
    diagnostic,
    true,
  );
  await expectScrollableDiagnostic(bar, diagnosticText);
});

test("C7.4 · report and export disclosures contain long diagnostics at 390px", async ({
  page,
}) => {
  await openReport(
    page,
    {
      title: "Rates",
      mark: "point",
      data: { values: [{ x: 1 }] },
      encoding: { x: { field: "x", type: "quantitative" } },
    },
    'mode="edit"',
  );
  await page.evaluate((message) => {
    File.prototype.text = async () => {
      throw new Error(message);
    };
    Object.defineProperty(window, "showSaveFilePicker", {
      value: async () => {
        throw new Error(message);
      },
    });
  }, diagnosticText);
  const chart = page.locator("molplot-chart");
  await chart.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.locator("fluent-dialog");
  await expect(dialog.getByAltText("Image being exported")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 900 });
  await dialog.getByText("Save", { exact: true }).click();
  const saveError = dialog
    .getByRole("alert")
    .filter({ hasText: "Could not save rates.png." });
  await expectErrorDisclosure(saveError, "Could not save rates.png.");
  await expectScrollableDiagnostic(saveError, diagnosticText);
  await dialog.getByText("Cancel", { exact: true }).click();

  const picker = page.waitForEvent("filechooser");
  await chart.getByRole("button", { name: "Open chart file" }).click();
  await (await picker).setFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  const readError = chart.getByRole("alert");
  await expectErrorDisclosure(readError, "Could not open broken.json.");
  await expectScrollableDiagnostic(readError, diagnosticText);
});
