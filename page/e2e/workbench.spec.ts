import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { expect, type FrameLocator, type Page, test } from "@playwright/test";
import type { VegaFigureSession } from "../../core/src/figure_session";
import { accessibilityViolations } from "./axe";
import { clickCurve, expectClearQuickPanel } from "./geometry";
import { openReport } from "./report";
import { port, python, root } from "./runtime";

async function setLineColor(
  scope: Page | FrameLocator,
  value: string,
  surface = "Format selection",
) {
  await scope
    .getByRole("toolbar", { name: surface })
    .getByRole("button", { name: "Line color", exact: true })
    .click();
  const picker = scope.getByRole("dialog", { name: "Line color", exact: true });
  await picker.getByLabel("Hex color").fill(value);
  await picker.getByRole("button", { name: "Apply", exact: true }).click();
}
async function chooseFile(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
) {
  const choosing = page.waitForEvent("filechooser");
  await page
    .getByRole("button", { name: "Open Vega-Lite file", exact: true })
    .click();
  await (await choosing).setFiles(file);
}
const run = promisify(execFile);

function appendFixture() {
  return run(
    python,
    [
      "-m",
      "molplot",
      "serve",
      "page/e2e/fixtures/second.py",
      "--port",
      String(port),
      "--no-open",
    ],
    { cwd: root },
  );
}

test("C5.1 C5.2 one workbench retains independent edits, adds plots live, and exports the selected figure", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const figures = page.getByRole("navigation", {
    name: "Figures",
    exact: true,
  });
  const toolbar = page.getByRole("toolbar", { name: "Format selection" });
  await expect(figures.getByRole("button")).toHaveCount(1);
  const firstCatalog = await (await request.get("/api/figures")).json();
  await expect(toolbar.getByLabel("Line width")).toBeEnabled();
  await clickCurve(page);
  await expect(
    page.getByRole("toolbar", { name: "Quick line adjustments" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("complementary", { name: "Inspector" })
      .getByRole("button", { expanded: true }),
  ).toHaveText(["Line", "Markers"]);

  await page
    .getByRole("toolbar", { name: "Quick line adjustments" })
    .getByLabel("Line width")
    .fill("3.5");
  await page
    .getByRole("toolbar", { name: "Quick line adjustments" })
    .getByLabel("Line width")
    .press("Tab");
  await expect(
    page
      .getByRole("toolbar", { name: "Quick line adjustments" })
      .getByLabel("Line width"),
  ).toHaveValue("3.5");
  await expect
    .poll(
      async () =>
        (
          await (
            await request.get(
              `/api/result?figure=${firstCatalog.figures[0].id}`,
            )
          ).json()
        ).revision,
    )
    .toBeGreaterThan(1);

  const appended = await appendFixture();
  expect(appended.stdout).toContain("existing workbench");
  await expect(figures.getByRole("button")).toHaveCount(3);
  // New plots appear without stealing the selection or resetting the edit.
  await expect(
    figures.getByRole("button", { name: "1 First figure" }),
  ).toHaveAttribute("aria-current", "page");
  const catalog = await (await request.get("/api/figures")).json();
  expect(catalog.instanceId).toBe(firstCatalog.instanceId);

  await figures.getByRole("button", { name: "2 New figure 1" }).click();
  await expect
    .poll(async () =>
      Number(await toolbar.getByLabel("Line width").inputValue()),
    )
    .toBeCloseTo(1.5, 3);
  await figures.getByRole("button", { name: "1 First figure" }).click();
  await expect(toolbar.getByLabel("Line width")).toHaveValue("3.5");

  await page.getByRole("tab", { name: "Elements", exact: true }).click();
  const tree = page.getByRole("tree", { name: "Scene", exact: true });
  await tree
    .getByRole("treeitem", { name: "Title — First figure", exact: true })
    .click();
  await expect(toolbar.getByLabel("Font size")).toBeEnabled();
  await expect(toolbar.getByLabel("Line width")).toHaveCount(0);
  await expect(
    page.getByRole("toolbar", { name: "Quick line adjustments" }),
  ).toHaveCount(0);
  await expect(page.getByText("Markers", { exact: true })).toHaveCount(0);
  await toolbar.getByLabel("Font size").fill("16");
  await toolbar.getByLabel("Font size").press("Tab");
  await expect(toolbar.getByLabel("Font size")).toHaveValue("16");
  await toolbar.getByRole("button", { name: "Bold", exact: true }).click();
  await expect(
    toolbar.getByRole("button", { name: "Bold", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "Advanced settings", exact: true })
    .click();
  await expect(
    page.getByText("Presets and global style", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Advanced settings", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Advanced settings", expanded: true }),
  ).toHaveCount(0);

  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/^first(?:-1)?\.pdf$/);
  await page.reload();
  await expect(
    page
      .getByRole("navigation", { name: "Figures", exact: true })
      .getByRole("button"),
  ).toHaveCount(3);
  await expect(
    page
      .getByRole("toolbar", { name: "Format selection" })
      .getByLabel("Line width"),
  ).toHaveValue("3.5");
});

test("C5.1 a delayed edit response cannot replace a newly selected figure", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const catalog = await (await request.get("/api/figures")).json();
  if (catalog.figures.length === 1) await appendFixture();
  const figures = page.getByRole("navigation", {
    name: "Figures",
    exact: true,
  });
  const toolbar = page.getByRole("toolbar", { name: "Format selection" });
  await expect(toolbar.getByLabel("Line width")).toBeEnabled();
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let received: () => void = () => {};
  const responseReady = new Promise<void>((resolve) => {
    received = resolve;
  });
  await page.route("**/api/commands", async (route) => {
    const response = await route.fetch();
    received();
    await held;
    await route.fulfill({ response });
  });
  await toolbar.getByLabel("Line width").fill("4");
  await toolbar.getByLabel("Line width").press("Tab");
  await responseReady;
  try {
    await figures.getByRole("button", { name: "2 New figure 1" }).click();
    await expect
      .poll(async () =>
        Number(await toolbar.getByLabel("Line width").inputValue()),
      )
      .toBeCloseTo(1.5, 3);
  } finally {
    release();
  }
  // The delayed reply updates the first figure's queue while the second stays selected.
  await expect
    .poll(
      async () =>
        (
          await (
            await request.get(`/api/result?figure=${catalog.figures[0].id}`)
          ).json()
        ).revision,
    )
    .toBeGreaterThan(catalog.figures[0].revision);
  await expect(
    figures.getByRole("button", { name: "2 New figure 1" }),
  ).toHaveAttribute("aria-current", "page");
  await expect
    .poll(async () =>
      Number(await toolbar.getByLabel("Line width").inputValue()),
    )
    .toBeCloseTo(1.5, 3);
  await figures.getByRole("button", { name: "1 First figure" }).click();
  await expect(toolbar.getByLabel("Line width")).toHaveValue("4");
});

test("C4.3 C5.7 the compact layout keeps both side panels usable on a narrow window", async ({
  page,
}) => {
  const narrowViewport = { width: 390, height: 844 };
  const catalog = await (await page.request.get("/api/figures")).json();
  await page.setViewportSize(narrowViewport);
  await page.goto("/");
  await expect(
    page
      .getByRole("toolbar", { name: "Format selection" })
      .getByLabel("Line width"),
  ).toBeEnabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Open left panel", exact: true })
    .click();
  await expect(
    page
      .getByRole("navigation", { name: "Figures", exact: true })
      .getByRole("button"),
  ).toHaveCount(catalog.figures.length);
  await page
    .getByRole("button", { name: "Close side panel", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open right panel", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Advanced settings", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Advanced settings", expanded: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Advanced settings", exact: true })
    .click();
  await expect(
    page.getByText("Presets and global style", { exact: true }),
  ).toBeVisible();
});

test("C5.1 C9.1 a clicked curve opens a working quick panel that follows zoom and dismisses on Escape", async ({
  page,
}) => {
  await page.goto("/");
  const quick = page.getByRole("toolbar", { name: "Quick line adjustments" });
  await expect(quick).toHaveCount(0);
  const at = await clickCurve(page);
  await expect(quick).toBeVisible();
  await expectClearQuickPanel(page);
  const near = await quick.boundingBox();
  if (!near) throw new Error("Quick panel is missing");
  expect(
    Math.hypot(
      Math.max(near.x - at.x, at.x - near.x - near.width, 0),
      Math.max(near.y - at.y, at.y - near.y - near.height, 0),
    ),
  ).toBeLessThanOrEqual(18);
  // Blank paper dismisses without changing the plot. The same line reopens it.
  const paper = await page
    .locator('[aria-label="Figure canvas"] svg')
    .first()
    .boundingBox();
  if (!paper) throw new Error("Figure is missing");
  await page.mouse.click(paper.x + 8, paper.y + 8);
  await expect(quick).toHaveCount(0);
  await page.mouse.move(at.x, at.y);
  await expect(quick).toHaveCount(0);
  await page.mouse.click(at.x, at.y);
  await expect(quick).toBeVisible();
  await quick.getByLabel("Line width").click();
  await expect(quick).toBeVisible();
  await setLineColor(page, "#cc0000", "Quick line adjustments");
  await expect(
    page
      .getByRole("toolbar", { name: "Format selection" })
      .getByLabel("Line color")
      .locator("span[style]"),
  ).toHaveCSS("background-color", "rgb(204, 0, 0)");
  await quick.getByLabel("Line style").selectOption("dashed");
  await expect(
    page
      .getByRole("toolbar", { name: "Format selection" })
      .getByLabel("Line style"),
  ).toHaveValue("dashed");
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, -100);
  await expect(quick).toBeVisible();
  const box = await quick.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error("Quick panel is not visible");
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  await quick.getByLabel("Line width").press("Escape");
  await expect(quick).toHaveCount(0);
  await page.getByRole("tab", { name: "Elements", exact: true }).click();
  await page
    .getByRole("treeitem", { name: "Title — First figure", exact: true })
    .click();
  await expect(quick).toHaveCount(0);
  await page
    .getByRole("treeitem", { name: "Series — First curve", exact: true })
    .click();
  await expect(quick).toBeVisible();
});

test("C5.1 C9.1 browser-only Vega edit exports the selected layer and preserves its sibling", async ({
  page,
}) => {
  const apiCalls: string[] = [];
  await page.route("**/api/**", (route) => {
    apiCalls.push(route.request().url());
    return route.abort();
  });
  let dataReads = 0;
  await page.route("**/experiment.csv", (route) => {
    dataReads++;
    return route.fulfill({
      contentType: "text/csv",
      body: "x,y,z\n0,1,2\n1,2,1",
    });
  });
  await page.goto("/?local");
  await chooseFile(page, {
    name: "experiment.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        data: { url: "/experiment.csv" },
        encoding: {
          x: { field: "x", type: "quantitative" },
          color: { value: "#112233" },
        },
        layer: ["y", "z"].map((field, i) => ({
          name: i ? "Control" : "Experiment",
          mark: "line",
          encoding: { y: { field, type: "quantitative" } },
        })),
      }),
    ),
  });
  await page.getByRole("tab", { name: "Elements" }).click();
  await page
    .getByRole("treeitem", { name: "Series — Experiment", exact: true })
    .press("Enter");
  await setLineColor(page, "#cc3344");
  const canvas = page.getByLabel("Figure canvas", { exact: true });
  await expect(canvas.locator('path[stroke="#cc3344"]')).toHaveCount(1);
  await expect(canvas.locator('path[stroke="#112233"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(
    page.getByRole("menuitem", { name: "PDF", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("menuitem", { name: "PNG", exact: true }),
  ).toBeDisabled();
  const pending = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "SVG", exact: true }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("experiment.svg");
  const stream = await download.createReadStream();
  if (!stream) throw new Error("Missing SVG download");
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  const strokes = await page.evaluate(
    (svg) =>
      Array.from(
        new DOMParser()
          .parseFromString(svg, "image/svg+xml")
          .querySelectorAll("path[stroke]"),
        (path) => path.getAttribute("stroke"),
      ),
    Buffer.concat(chunks).toString(),
  );
  expect(strokes).toContain("#cc3344");
  expect(strokes).toContain("#112233");
  await page
    .getByRole("button", { name: "Undo last edit (Ctrl+Z)", exact: true })
    .click();
  await expect(canvas.locator('path[stroke="#112233"]')).toHaveCount(2);
  await page
    .getByRole("button", { name: "Redo (Ctrl+Y)", exact: true })
    .click();
  await expect(canvas.locator('path[stroke="#cc3344"]')).toHaveCount(1);
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save editable figure" }).click();
  const saved = await saving;
  const path = await saved.path();
  if (!path) throw new Error("Missing saved figure");
  const bytes = await readFile(path);
  expect(JSON.parse(bytes.toString()).data.values).toHaveLength(2);
  await page.reload();
  await chooseFile(page, {
    name: saved.suggestedFilename(),
    mimeType: "application/json",
    buffer: bytes,
  });
  await expect(canvas.locator('path[stroke="#cc3344"]')).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Undo last edit (Ctrl+Z)", exact: true }),
  ).toBeDisabled();
  await setLineColor(page, "#990077");
  await expect(canvas.locator('path[stroke="#990077"]')).toHaveCount(1);
  await expect(canvas.locator('path[stroke="#112233"]')).toHaveCount(1);
  expect(dataReads).toBe(1);
  expect(apiCalls).toEqual([]);
});

test("C5.1 C9.1 Matplotlib edit exports the changed curve alongside its original control", async ({
  page,
  request,
}, testInfo) => {
  await run(
    python,
    [
      "-m",
      "molplot",
      "serve",
      "examples/figures/kinetics.py",
      "--port",
      String(port),
      "--no-open",
    ],
    { cwd: root },
  );
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Figures", exact: true })
    .getByRole("button", { name: /Reaction kinetics/ })
    .click();
  await page.getByRole("tab", { name: "Elements" }).click();
  await page
    .getByRole("treeitem", { name: "Series — Catalyst A", exact: true })
    .press("Enter");
  const toolbar = page.getByRole("toolbar", { name: "Format selection" });
  const selected = page.getByLabel("Figure canvas", { exact: true });
  const control = selected
    .locator("#molplot-figure-0-panel-0-series-1 path")
    .first();
  const controlStroke = await control.evaluate(
    (el) => getComputedStyle(el).stroke,
  );
  await setLineColor(page, "#cc3344");
  await expect(
    selected.locator("#molplot-figure-0-panel-0-series-0 path").first(),
  ).toHaveCSS("stroke", "rgb(204, 51, 68)");
  await expect(control).toHaveCSS("stroke", controlStroke);
  const catalog = await (await request.get("/api/figures")).json();
  const figure = catalog.figures.find(
    (item: { title: string }) => item.title === "Reaction kinetics",
  );
  const svg = await request.get(
    `/api/export/svg?figure=${figure.id}&r=${figure.revision}`,
  );
  expect(svg.ok()).toBe(true);
  const strokes = await page.evaluate(
    (source) => {
      const doc = new DOMParser().parseFromString(source, "image/svg+xml");
      return [0, 1].map(
        (index) =>
          doc.querySelector<SVGPathElement>(
            `#molplot-figure-0-panel-0-series-${index} path`,
          )?.style.stroke,
      );
    },
    await svg.text(),
  );
  expect(strokes).toEqual(["rgb(204, 51, 68)", controlStroke]);
  await page
    .getByRole("button", { name: "Undo last edit (Ctrl+Z)", exact: true })
    .click();
  await expect(
    selected.locator("#molplot-figure-0-panel-0-series-0 path").first(),
  ).not.toHaveCSS("stroke", "rgb(204, 51, 68)");
  const undoneStroke = await selected
    .locator("#molplot-figure-0-panel-0-series-0 path")
    .first()
    .evaluate((el) => getComputedStyle(el).stroke);
  const latest = await (await request.get("/api/figures")).json();
  const revision = latest.figures.find(
    (item: { id: string }) => item.id === figure.id,
  ).revision;
  const undoExport = await request.get(
    `/api/export/svg?figure=${figure.id}&r=${revision}`,
  );
  expect(undoExport.ok()).toBe(true);
  const exportedStroke = await page.evaluate(
    (source) =>
      new DOMParser()
        .parseFromString(source, "image/svg+xml")
        .querySelector<SVGPathElement>(
          "#molplot-figure-0-panel-0-series-0 path",
        )?.style.stroke,
    await undoExport.text(),
  );
  expect(exportedStroke).toBe(undoneStroke);
  await page
    .getByRole("button", { name: "Redo (Ctrl+Y)", exact: true })
    .click();
  await expect(
    selected.locator("#molplot-figure-0-panel-0-series-0 path").first(),
  ).toHaveCSS("stroke", "rgb(204, 51, 68)");
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save editable figure" }).click();
  const saved = await saving;
  const path = testInfo.outputPath(saved.suggestedFilename());
  await saved.saveAs(path);
  await run(
    python,
    ["-m", "molplot", "serve", path, "--port", String(port), "--no-open"],
    { cwd: root },
  );
  await page.getByRole("tab", { name: "Figures", exact: true }).click();
  const reopened = page
    .getByRole("navigation", { name: "Figures", exact: true })
    .getByRole("button", { name: /Reaction kinetics/ });
  await expect(reopened).toHaveCount(2);
  await reopened.last().click();
  await expect(
    toolbar.getByLabel("Line color").locator("span[style]"),
  ).toHaveCSS("background-color", "rgb(204, 51, 68)");
  await setLineColor(page, "#990077");
  await expect(
    selected.locator("#molplot-figure-0-panel-0-series-0 path").first(),
  ).toHaveCSS("stroke", "rgb(153, 0, 119)");
  await expect(control).toHaveCSS("stroke", controlStroke);
});

test("C5.1 a second observer follows edits to its active hosted figure", async ({
  page,
  context,
}) => {
  await page.goto("/");
  const observer = await context.newPage();
  await observer.goto("/");
  const control = (tab: typeof page) =>
    tab
      .getByRole("toolbar", { name: "Format selection" })
      .getByLabel("Line width");
  await expect(control(observer)).toBeEnabled();
  await control(page).fill("6.5");
  await control(page).press("Tab");
  await expect(control(observer)).toHaveValue("6.5");
});

test("C5.1 an agent edits the selected object and an observer retains read-only access", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Elements", exact: true }).click();
  await page
    .getByRole("treeitem", { name: "Title — First figure", exact: true })
    .press("Enter");
  const command = await page.evaluate(() => {
    const context = window.molplot?.getSelection();
    if (context?.node?.role !== "title")
      throw new Error("Expected a selected title.");
    return {
      figureId: context.figureId,
      requestId: "agent-edit-title",
      command: {
        type: "set" as const,
        baseRevision: context.revision,
        nodeId: context.node.id,
        component: "text" as const,
        property: "content",
        value: "Agent title",
      },
    };
  });
  const changed = await page.evaluate(
    async (req) => (await window.molplot?.apply(req))?.ok,
    command,
  );
  expect(changed).toBe(true);
  await expect(
    page.getByRole("treeitem", {
      name: "Title — Agent title",
      exact: true,
      selected: true,
    }),
  ).toBeVisible();
  const replay = await page.evaluate(
    async (req) => (await window.molplot?.apply(req))?.error?.code,
    command,
  );
  expect(replay).toBe("stale_revision");

  const readonly = await context.newPage();
  await readonly.goto("/?mode=readonly");
  await readonly.getByRole("tab", { name: "Elements", exact: true }).click();
  await readonly
    .getByRole("treeitem", { name: "Title — Agent title", exact: true })
    .press("Enter");
  const denied = await readonly.evaluate(async (req) => {
    const api = window.molplot;
    const selection = api?.getSelection();
    if (!api || !selection) throw new Error("Missing observed figure");
    const result = await api.apply({
      ...req,
      command: {
        ...req.command,
        baseRevision: selection.revision,
        value: "Observer edit",
      },
    });
    return { error: result.error?.code, selection };
  }, command);
  expect(denied.error).toBe("not_editable");
  expect(denied.selection.readonly).toBe(true);
  expect(denied.selection.node?.components.text?.content).toBe("Agent title");
  await expect(
    readonly
      .getByRole("toolbar", { name: "Format selection" })
      .getByLabel("Font size"),
  ).toBeDisabled();
});

test("C5.1 C8.3 C9.1 a packaged report opens its mounted figure in the workbench", async ({
  page,
}) => {
  const spec = {
    title: "Report curve",
    data: { url: "/report-data.csv" },
    mark: { type: "line", color: "#123456" },
    encoding: {
      x: { field: "x", type: "quantitative" },
      y: { field: "y", type: "quantitative" },
    },
  };
  let reads = 0;
  await page.route("**/report-data.csv", (route) => {
    reads++;
    return route.fulfill({ contentType: "text/csv", body: "x,y\n0,1\n1,2" });
  });
  await openReport(page, spec, 'mode="edit"');
  const chart = page.locator("molplot-chart");
  await chart.getByRole("button", { name: "Edit figure" }).click();
  const editor = page.frameLocator('iframe[title="MolPlot figure editor"]');
  const canvas = editor.getByLabel("Figure canvas", { exact: true });
  await expect(
    canvas.locator('#molplot-figure-0-panel-0-series-0 path[stroke="#123456"]'),
  ).toHaveCount(1);
  await setLineColor(editor, "#cc3344");
  await expect(canvas.locator('path[stroke="#cc3344"]')).toHaveCount(1);
  await page
    .getByRole("dialog", { name: "Figure editor" })
    .getByLabel("Close editor", { exact: true })
    .click();
  const saved = await chart.evaluate(async (el) => {
    const session = await (
      el as HTMLElement & { figureSession(): Promise<VegaFigureSession> }
    ).figureSession();
    return session.read();
  });
  expect(saved.view.svg).toContain("#cc3344");
  const modes = await chart.evaluate(async (el) => {
    const element = el as HTMLElement & {
      figureSession(): Promise<VegaFigureSession>;
    };
    const editor = await element.figureSession();
    element.setAttribute("mode", "readonly");
    element.setAttribute("width", "90%");
    const reader = await element.figureSession();
    const state = await reader.read();
    const denied = await editor.apply(
      { type: "undo", baseRevision: state.revision },
      "revoked",
    );
    element.setAttribute("mode", "edit");
    return {
      id: reader.id,
      readonly: state.readonly,
      error: denied.error?.code,
      svg: state.view.svg,
    };
  });
  expect(modes).toMatchObject({
    id: saved.figureId,
    readonly: true,
    error: "not_editable",
  });
  expect(modes.svg).toContain("#cc3344");
  await chart.getByRole("button", { name: "Edit figure" }).click();
  await editor
    .getByRole("button", { name: "Undo last edit (Ctrl+Z)", exact: true })
    .click();
  await expect(canvas.locator('path[stroke="#123456"]')).toHaveCount(1);
  await editor.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await editor.getByRole("menuitem", { name: "SVG", exact: true }).click();
  const file = await (await download).path();
  expect(await readFile(file as string, "utf8")).toContain('stroke="#123456"');
  expect(reads).toBe(1);
});

for (const mode of ["light", "dark"] as const) {
  test(`C5.5 C9.1 C9.3 report data and cropped image export in ${mode}`, async ({
    page,
  }) => {
    await page.setViewportSize(
      mode === "light"
        ? { width: 1440, height: 900 }
        : { width: 2560, height: 1291 },
    );
    await page.emulateMedia({ colorScheme: mode });
    // Exercise the browser download branch on hosts without a filesystem picker.
    await page.addInitScript(() =>
      Object.defineProperty(window, "showSaveFilePicker", { value: undefined }),
    );
    await openReport(
      page,
      {
        title: "Reaction rates",
        mark: "bar",
        data: {
          values: [
            { sample: "Control", rate: 3 },
            { sample: "Experiment", rate: 6 },
          ],
        },
        encoding: {
          x: { field: "sample", type: "nominal" },
          y: { field: "rate", type: "quantitative" },
        },
      },
      `mode="edit" theme="${mode}"`,
    );
    const chart = page.locator("molplot-chart");
    await expect(chart).toHaveAttribute("data-state", "ready");
    await chart.getByRole("button", { name: "Data table" }).click();
    const table = chart.getByRole("table");
    await expect(table.getByRole("cell", { name: "6", exact: true })).toHaveCSS(
      "text-align",
      "right",
    );
    await chart.getByRole("button", { name: "Data table" }).click();
    const surface = chart.locator(".molplot-chart__surface");
    const paper = await surface.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    expect(paper).not.toBe("rgba(0, 0, 0, 0)");
    await chart
      .getByRole("button", { name: "Fullscreen", exact: true })
      .click();
    await expect(surface).toHaveCSS("background-color", paper);
    await expect(chart).toHaveCSS(
      "background-color",
      mode === "dark" ? "rgb(41, 41, 41)" : paper,
    );
    await chart
      .getByRole("button", { name: "Exit fullscreen", exact: true })
      .click();
    await chart.getByRole("button", { name: "Edit figure" }).click();
    const editor = page.frameLocator('iframe[title="MolPlot figure editor"]');
    const drawing = editor
      .getByRole("application", { name: "Figure canvas" })
      .getByRole("img", { name: "Reaction rates", exact: true });
    await expect(drawing).toBeVisible();
    await expect(
      drawing.locator("svg text").filter({ hasText: "Reaction rates" }).first(),
    ).toBeVisible();
    expect(await accessibilityViolations(page)).toEqual([]);
    expect(
      await drawing.evaluate((el) => {
        for (let node: Element | null = el; node; node = node.parentElement) {
          const color = getComputedStyle(node).backgroundColor;
          if (color !== "rgba(0, 0, 0, 0)") return color;
        }
      }),
    ).toBe(paper);
    await page
      .getByRole("dialog", { name: "Figure editor" })
      .getByLabel("Close editor", { exact: true })
      .click();
    await chart.getByRole("button", { name: "Export", exact: true }).click();
    await expect(
      page.getByRole("dialog", { name: "Export image" }),
    ).toBeVisible();
    const dialog = page.locator("fluent-dialog");
    await expect(dialog.getByAltText("Image being exported")).toBeVisible();
    await dialog.getByLabel("Transparent", { exact: true }).click();
    const backdrop = dialog.getByAltText("Image being exported").locator("..");
    await expect(backdrop).toHaveCSS("background-color", paper);
    await expect(backdrop).not.toHaveCSS("background-image", "none");
    await dialog.getByLabel("Manual crop", { exact: true }).click();
    const frame = dialog.getByRole("button", { name: /Crop frame/ });
    const initial = await frame.boundingBox();
    if (!initial) throw new Error("Missing crop frame");
    await frame.press("ArrowRight");
    expect((await frame.boundingBox())?.x).toBeGreaterThan(initial.x);
    await dialog.getByRole("combobox").click();
    await dialog
      .locator("fluent-listbox")
      .getByText("SVG", { exact: true })
      .click();
    const download = page.waitForEvent("download");
    await dialog.getByText("Save", { exact: true }).click();
    const saved = await download;
    expect(saved.suggestedFilename()).toBe("reaction-rates.svg");
    const path = await saved.path();
    if (!path) throw new Error("Missing export");
    const markup = await readFile(path, "utf8");
    const output = await page.evaluate((xml) => {
      const svg = new DOMParser().parseFromString(
        xml,
        "image/svg+xml",
      ).documentElement;
      return {
        bounds: svg.getAttribute("viewBox")?.split(" ").map(Number),
        marks: svg.querySelectorAll(".role-mark path").length,
      };
    }, markup);
    expect(output.bounds?.[0]).toBeGreaterThan(0);
    expect(output.marks).toBe(2);
    await dialog
      .getByLabel("Reset crop and refresh capture", { exact: true })
      .click();
    await dialog.getByRole("combobox").click();
    await dialog
      .locator("fluent-listbox")
      .getByText("JPEG", { exact: true })
      .click();
    const raster = page.waitForEvent("download");
    await dialog.getByText("Save", { exact: true }).click();
    const jpeg = await (await raster).path();
    if (!jpeg) throw new Error("Missing JPEG export");
    const corner = await page.evaluate(
      async (data) => {
        const image = new Image();
        image.src = `data:image/jpeg;base64,${data}`;
        await image.decode();
        const context = document.createElement("canvas").getContext("2d");
        if (!context) throw new Error("Missing 2D context");
        context.drawImage(image, 0, 0);
        return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
      },
      (await readFile(jpeg)).toString("base64"),
    );
    const expected = Array.from(paper.matchAll(/\d+/g), ([channel]) =>
      Number(channel),
    );
    expect(expected).toHaveLength(3);
    for (const [channel, value] of corner.entries())
      expect(Math.abs(value - expected[channel])).toBeLessThanOrEqual(2);
  });
}

test("Frame 06 · C7.4 · file errors identify the object and recover the same operation", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByLabel("Line width").first()).toBeEnabled();
  await page.route("**/api/export/pdf?*", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  const notice = page.getByRole("alert");
  await expect(notice).toContainText("Could not export First figure as PDF.");
  await notice.getByRole("button", { name: "Details" }).click();
  await expect(notice.locator("code")).toContainText("503");
  await page.unroute("**/api/export/pdf?*");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  await expect(notice).toHaveCount(0);
  await chooseFile(page, {
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("?"),
  });
  await expect(notice).toContainText("Could not open invalid.json.");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open Vega-Lite file" }).click();
  await (await chooser).setFiles({
    name: "recovered.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        mark: "point",
        data: { values: [{ x: 1 }] },
        encoding: { x: { field: "x", type: "quantitative" } },
      }),
    ),
  });
  await expect(
    page.getByRole("toolbar", { name: "Figure commands" }),
  ).toContainText("recovered.json");
  await expect(notice).toHaveCount(0);
});
