import { expect, type Locator, type Page, test } from "@playwright/test";
import type { HostResult } from "../src/lib/host";
import { bounds, clickCurve, expectClearQuickPanel } from "./geometry";

const inspector = (page: Page) =>
  page.getByRole("complementary", { name: "Inspector" });
const ribbon = (page: Page) =>
  page.getByRole("toolbar", { name: "Format selection" });

async function select(page: Page, name: string) {
  await page.getByRole("tab", { name: "Elements", exact: true }).click();
  await page.getByRole("treeitem", { name, exact: true }).press("Enter");
}

async function expectRailFits(rail: Locator) {
  expect(
    await rail.evaluate((el) => {
      const edges = el.getBoundingClientRect();
      const controls = el.querySelectorAll(
        "input,textarea,select,button,[role=group]",
      );
      return [...controls]
        .filter((control) => {
          const rect = control.getBoundingClientRect();
          return (
            rect.width && (rect.left < edges.left || rect.right > edges.right)
          );
        })
        .map((control) => control.outerHTML.slice(0, 100));
    }),
  ).toEqual([]);
  expect(await rail.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
}

test("C4.3 preset fields and multiline notices fit inside the inspector", async ({
  page,
}) => {
  // Exercise an unavailable optional dependency even on hosts that installed it.
  await page.route("**/api/result?*", async (route) => {
    const response = await route.fetch();
    const result: HostResult = await response.json();
    if (!result.style) throw new Error("Expected Matplotlib style settings");
    result.style.current.source = "custom";
    result.style.latex = {
      available: false,
      hint: "TeX needs a supporting package installed in this Python environment before typesetting can be enabled.",
    };
    const seaborn = result.style.sources.find((s) => s.id === "seaborn");
    if (!seaborn) throw new Error("Missing seaborn source");
    seaborn.available = false;
    seaborn.hint =
      "Install seaborn in this Python environment before using the seaborn styles.";
    await route.fulfill({ response, json: result });
  });
  await page.goto("/");
  const rail = inspector(page);
  for (const group of [
    "Advanced settings",
    "Presets and global style",
    "Text",
  ]) {
    await rail.getByRole("button", { name: group, exact: true }).last().click();
  }
  await expect(
    rail
      .getByRole("region", { name: "Text", exact: true })
      .getByLabel("Color", { exact: true }),
  ).toBeVisible();
  await rail.getByRole("button", { name: "Lines", exact: true }).click();
  const cycle = rail.getByLabel("Series color 1", { exact: true });
  await expect(cycle).toBeVisible();
  expect(await cycle.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  expect(
    await cycle.evaluate((el) => el.scrollHeight - el.clientHeight),
  ).toBeLessThanOrEqual(1);
  await expectRailFits(rail);
  await rail.getByLabel("Source").selectOption("seaborn");
  const hint = rail.getByText("Install seaborn", { exact: false });
  await expect(hint).toBeVisible();
  expect(
    await hint.evaluate((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      return text.getClientRects().length;
    }),
  ).toBeGreaterThan(1);
  await expectRailFits(rail);
});

test("C4.5 C7.3 empty workbench starts in its canvas and offers one action", async ({
  page,
}) => {
  await page.route("**/api/figures", (r) =>
    r.fulfill({ json: { figures: [] } }),
  );
  await page.goto("/");
  const heading = page.getByRole("heading", { name: "No figures" });
  await expect(heading).toBeVisible();
  expect((await bounds(heading)).x).toBeGreaterThan(
    (await bounds(page.getByRole("separator", { name: "Resize left panel" })))
      .x,
  );
  await page.getByRole("tab", { name: "Elements" }).click();
  await expect(
    page.getByRole("button", { name: "Open", exact: true }),
  ).toHaveCount(1);
});

test("C4.3 C7.4 a figure load error owns its details and recovery", async ({
  page,
}) => {
  await page.route("**/api/result?*", (r) => r.fulfill({ status: 500 }));
  await page.goto("/");
  const error = page.getByRole("alert");
  await expect(error).toHaveCount(1);
  await expect(error.getByText("Could not load First figure.")).toBeVisible();
  await error.getByText("Details").click();
  await expect(error.getByText("result 500")).toBeVisible();
  await page.unroute("**/api/result?*");
  await page
    .getByRole("navigation", { name: "Figures" })
    .getByRole("button", { name: /First figure/ })
    .click();
  await expect(error).toHaveCount(0);
  await expect(ribbon(page).getByLabel("Line width")).toBeEnabled();
});

test("C4.3 C9.1 phone rulers leave space between numbers and the quick panel leaves the figure readable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await clickCurve(page);
  await expectClearQuickPanel(page);
  for (const axis of ["Horizontal", "Vertical"]) {
    const track = page.getByRole("img", {
      name: `${axis} ruler in millimetres`,
    });
    const numbers = track.locator("span").filter({ hasText: /^\d+$/ });
    expect(await numbers.count()).toBeGreaterThan(2);
    const edges = await numbers.evaluateAll(
      (els, horizontal) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return horizontal ? [r.left, r.right] : [r.top, r.bottom];
        }),
      axis === "Horizontal",
    );
    const box = await bounds(track);
    expect(edges[0][0]).toBeGreaterThanOrEqual(
      axis === "Horizontal" ? box.x : box.y,
    );
    expect(edges[edges.length - 1][1]).toBeLessThanOrEqual(
      axis === "Horizontal" ? box.x + box.width : box.y + box.height,
    );
    for (let i = 1; i < edges.length; i++)
      expect(edges[i][0] - edges[i - 1][1]).toBeGreaterThanOrEqual(4);
  }
});

test("C4.3 C5.1 axis lists pair visible coordinates and labels, without floating-point noise", async ({
  page,
}) => {
  await page.goto("/");
  const rail = inspector(page);
  for (const [name, group, values, labels] of [
    ["Axis — Time", "x axis", "0, 0.5, 1, 1.5, 2", "0.0, 0.5, 1.0, 1.5, 2.0"],
    [
      "Axis — y axis",
      "y axis",
      "0, 0.2, 0.4, 0.6, 0.8, 1",
      "0.0, 0.2, 0.4, 0.6, 0.8, 1.0",
    ],
  ]) {
    await select(page, name);
    await expect(
      rail.getByRole("button", { name: group, exact: true }),
    ).toHaveAttribute("aria-expanded", "true");
    const ticks = rail.getByLabel("Ticks", { exact: true });
    await expect(ticks).toHaveValue(values);
    const tickLabels = rail.getByLabel("Tick labels");
    await expect(tickLabels).toHaveValue(labels);
    const line = await bounds(tickLabels);
    await tickLabels.fill(
      "First observation, Second observation, Third observation, Fourth observation, Fifth observation",
    );
    expect((await bounds(tickLabels)).height).toBeGreaterThan(line.height);
    expect(
      await tickLabels.evaluate((el) => el.scrollHeight - el.clientHeight),
    ).toBeLessThanOrEqual(1);
    await tickLabels.press("Escape");
    expect(await ticks.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
      0,
    );
  }
});

test("C4.3 C9.1 compact ribbon fields align and the title handles clear the drawn glyphs", async ({
  page,
}) => {
  await page.goto("/");
  const toolbar = ribbon(page);
  for (const labels of [
    ["Line color", "Line width", "Line style"],
    ["Font color", "Font size", "Font family"],
  ]) {
    const rows = await Promise.all(
      labels.map((text) => bounds(toolbar.getByLabel(text, { exact: true }))),
    );
    expect(
      Math.max(...rows.map((r) => r.y + r.height / 2)) -
        Math.min(...rows.map((r) => r.y + r.height / 2)),
    ).toBeLessThanOrEqual(2);
    if (labels[0] === "Line color") await select(page, "Title — First figure");
  }
  const canvas = page.getByRole("application", { name: "Figure canvas" });
  const title = await bounds(
    canvas.locator('svg g[id^="axes_"] > g[id^="text_"]'),
  );
  const handles = canvas.locator("[data-node] span");
  await expect(handles).toHaveCount(8);
  const overlaps = await handles.evaluateAll(
    (els, t) =>
      els.filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.left < t.x + t.width &&
          r.right > t.x &&
          r.top < t.y + t.height &&
          r.bottom > t.y
        );
      }).length,
    title,
  );
  expect(overlaps).toBe(0);
});
