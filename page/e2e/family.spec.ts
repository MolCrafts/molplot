import { expect, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";
import { contrast } from "./contrast";
import { redoCommand } from "./history";

const modes = [
  { colorScheme: "light", width: 1440, height: 900 },
  { colorScheme: "dark", width: 2560, height: 1291 },
] as const;
const channels = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
for (const { colorScheme, width, height } of modes) {
  test(`C2.3 C2.7 C4.4 C4.5 C5.5 C5.9 C8.1 C9.1 C9.2 workbench surfaces in ${colorScheme}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const bar = page
      .locator("header")
      .filter({ has: page.getByRole("img", { name: "MolPlot", exact: true }) });
    const productMark = bar.getByRole("img", { name: "MolPlot" });
    await expect(bar.getByText("MolPlot", { exact: true })).toHaveCount(0);
    await productMark.focus();
    await expect(
      page.getByRole("tooltip", { name: "MolPlot", exact: true }),
    ).toBeVisible();
    await productMark.press("Escape");
    await expect(
      page.getByRole("tooltip", { name: "MolPlot", exact: true }),
    ).toBeHidden();
    await expect(bar).toHaveCSS("height", "40px");
    const theme = bar.getByRole("button", { name: "Theme", exact: true });
    await theme.press("Enter");
    await expect(page.getByRole("menuitemradio")).toHaveText([
      "System",
      "Light",
      "Dark",
    ]);
    const system = page.getByRole("menuitemradio", { name: "System" });
    await expect(system).toBeFocused();
    await system.press("Escape");
    await expect(theme).toBeFocused();
    const colors = await page.locator("body").evaluate((el) => {
      const names = [
        "colorBrandForeground1",
        "colorBrandForeground2",
        "colorBrandForeground2Hover",
        "colorBrandForeground2Pressed",
        "colorBrandForegroundLink",
        "colorBrandForegroundLinkHover",
        "colorBrandForegroundLinkPressed",
        "colorBrandForegroundLinkSelected",
        "colorCompoundBrandStroke",
        "colorStrokeFocus2",
        "colorBrandBackground",
        "colorBrandBackgroundHover",
        "colorBrandBackgroundPressed",
        "colorNeutralForegroundOnBrand",
        "colorNeutralBackground1",
        "colorNeutralBackground2",
        "colorNeutralBackground3",
      ];
      const probe = document.createElement("span");
      el.append(probe);
      const values = Object.fromEntries(
        names.map((n) => {
          probe.style.color = `var(--${n})`;
          return [n, getComputedStyle(probe).color];
        }),
      );
      probe.remove();
      return values;
    });
    const ratios: Record<string, number> = {};
    for (const [key, value] of Object.entries(colors)) {
      if (key.startsWith("colorBrandForeground") || key.includes("Stroke")) {
        ratios[key] = Math.min(
          ...[1, 2, 3].map((n) =>
            contrast(
              channels(value),
              channels(colors[`colorNeutralBackground${n}`]),
            ),
          ),
        );
        expect(ratios[key], key).toBeGreaterThanOrEqual(
          key.includes("Stroke") ? 3 : 4.5,
        );
      }
      if (key.startsWith("colorBrandBackground"))
        expect(
          contrast(
            channels(value),
            channels(colors.colorNeutralForegroundOnBrand),
          ),
        ).toBeGreaterThanOrEqual(4.5);
    }
    expect(colors.colorBrandForeground1).toBe(
      colorScheme === "dark" ? "rgb(92, 186, 185)" : "rgb(13, 115, 119)",
    );
    const canvas = page.getByRole("application", { name: "Figure canvas" });
    const mark = canvas.locator('svg g[id*="series"] > path').first();
    await expect(mark).toBeVisible();
    const paper = await canvas
      .getByRole("img", { name: "First figure", exact: true })
      .evaluate((el) => {
        let element: Element | null = el;
        while (element) {
          const color = getComputedStyle(element).backgroundColor;
          if (color !== "rgba(0, 0, 0, 0)") return color;
          element = element.parentElement;
        }
        throw Error("Missing paper");
      });
    expect(
      contrast(
        channels(await mark.evaluate((e) => getComputedStyle(e).stroke)),
        channels(paper),
      ),
    ).toBeGreaterThanOrEqual(3);
    for (const rail of await page.getByRole("complementary").all())
      expect(
        await rail.evaluate(
          (el) =>
            el.clientWidth /
            parseFloat(getComputedStyle(document.documentElement).fontSize),
        ),
      ).toBeLessThanOrEqual(24);
    const split = page.getByRole("separator", { name: "Resize left panel" });
    const bounds = await split.boundingBox();
    if (!bounds) throw new Error("Missing splitter");
    for (const direction of [-1, 1]) {
      const before = await split.getAttribute("aria-valuenow");
      const x = bounds.x + direction * 11,
        y = bounds.y + bounds.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + direction * 32, y);
      await page.mouse.up();
      await expect(split).not.toHaveAttribute("aria-valuenow", before ?? "");
      const moved = await split.boundingBox();
      if (!moved) throw new Error("Missing resized splitter");
      bounds.x = moved.x;
    }
    expect(
      await split.evaluate((el) => getComputedStyle(el, "::after").width),
    ).toBe("1px");
    await page.getByRole("button", { name: "Advanced settings" }).click();
    await page.getByRole("button", { name: "Data", exact: true }).click();
    const records = page.getByRole("grid");
    await expect(records).toBeVisible();
    await expect(records.getByRole("columnheader").first()).toHaveText("#");
    await expect(records.getByRole("radio")).toHaveCount(0);
    const first = records.getByRole("row").nth(1);
    const second = records.getByRole("row").nth(2);
    await first.getByRole("gridcell").first().press("Space");
    await expect(first).toHaveAttribute("aria-selected", "true");
    await second.getByRole("gridcell").first().click();
    await expect(second).toHaveAttribute("aria-selected", "true");
    await expect(first).toHaveAttribute("aria-selected", "false");
    const edges = await records.evaluate((el) =>
      [...el.querySelectorAll('[role="row"]')].map((row) =>
        [...row.querySelectorAll('[role="columnheader"],[role="gridcell"]')]
          .filter((cell) => cell.textContent?.trim())
          .map((cell) => {
            const text = document
              .createTreeWalker(cell, NodeFilter.SHOW_TEXT)
              .nextNode();
            if (!text) throw Error("Missing cell text");
            const r = document.createRange();
            r.selectNodeContents(text);
            return r.getBoundingClientRect().right;
          }),
      ),
    );
    for (const row of edges.slice(1))
      for (const [i, value] of row.entries())
        expect(Math.abs(value - edges[0][i])).toBeLessThan(1);
    expect(await accessibilityViolations(page)).toEqual([]);
    await page.getByRole("tab", { name: "Elements" }).click();
    await page
      .getByRole("treeitem", { name: "Title — First figure", exact: true })
      .press("Enter");
    const handle = canvas.locator("[data-node] span").first();
    await expect(handle).toBeVisible();
    await expect(handle).toHaveCSS("border-top-color", "rgb(13, 115, 119)");
    await expect(handle).toHaveCSS("background-color", paper);
    expect(contrast([13, 115, 119], channels(paper))).toBeGreaterThanOrEqual(3);
    await info.attach("contrast", {
      body: JSON.stringify(ratios),
      contentType: "application/json",
    });
  });
}

test("C5.1 C5.2 C7.4 undo and script restore act on the acknowledged figure and survive reload", async ({
  page,
}) => {
  await page.goto("/");
  const ribbon = page.getByRole("toolbar", { name: "Format selection" });
  const width = ribbon.getByLabel("Line width");
  await expect(width).toBeEnabled();
  const before = await width.inputValue();
  const changed = before === "4" ? "3" : "4";
  await width.fill(changed);
  await width.press("Enter");
  const undo = page.getByRole("button", { name: "Undo last edit" });
  await expect(width).toHaveValue(changed);
  await expect(undo).toBeEnabled();
  await page.reload();
  await expect(width).toHaveValue(changed);
  await undo.click();
  await expect(width).toHaveValue(before);
  await expect(
    page.getByRole("button", { name: redoCommand, exact: true }),
  ).toBeEnabled();
  await width.fill(changed);
  await width.press("Enter");
  await expect(undo).toBeEnabled();
  await page.getByRole("button", { name: "Restore script style" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Restore script style" })
    .click();
  await expect(width).toHaveValue("1.5");
  await undo.click();
  await expect(width).toHaveValue(changed);
});

test("C5.1 C9.1 the committed paper width agrees with the canvas and Matplotlib readout", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Elements" }).click();
  await page
    .getByRole("treeitem", { name: "Figure", exact: true })
    .press("Enter");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Figure", exact: true }).click();
  const width = inspector.getByRole("textbox", { name: "Width", exact: true });
  await expect(width).toHaveValue("101.60");
  await width.fill("127");
  await width.press("Enter");
  await expect(inspector.getByText("Matplotlib size: 5 × 3 in")).toBeVisible();
  const caption = page
    .getByRole("application", { name: "Figure canvas" })
    .getByText("127 × 76 mm", { exact: true });
  await expect(caption).toBeVisible();
  await page.reload();
  await expect(caption).toBeVisible();
  await page.getByRole("button", { name: "Undo last edit" }).click();
  await expect(
    page
      .getByRole("application", { name: "Figure canvas" })
      .getByText("102 × 76 mm", { exact: true }),
  ).toBeVisible();
});

test("C7.4 C8.1 disconnect removes editing and reconnect reads the host", async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1291 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const edit = page.getByRole("toolbar", { name: "Format selection" });
  await expect(edit).toBeVisible();
  await page.route("**/api/figures", (r) => r.abort());
  const error = page.getByRole("alert");
  await expect(
    page
      .getByRole("toolbar", { name: "Figure commands" })
      .getByRole("button", { name: "Reconnect to host" }),
  ).toBeVisible();
  await expect(
    error.getByText("The workbench lost its connection to the figure host.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    error.getByRole("button", { name: "Dismiss", exact: true }),
  ).toHaveCount(0);
  await error.getByRole("button", { name: "Details" }).click();
  await expect(
    error.getByText("Failed to fetch", { exact: true }),
  ).toBeVisible();
  await expect(edit.getByLabel("Line width")).toHaveCount(0);
  expect(await accessibilityViolations(page)).toEqual([]);
  await page.unroute("**/api/figures");
  await page
    .getByRole("toolbar", { name: "Figure commands" })
    .getByRole("button", { name: "Reconnect to host" })
    .click();
  await expect(edit.getByLabel("Line width")).toBeEnabled();
  await expect(error).toHaveCount(0);
});
