import { expect, type Page, test } from "@playwright/test";
import { bounds } from "./geometry";

interface SceneNode {
  id: string;
  role: string;
  children?: SceneNode[];
  components: {
    geometry?: { bbox?: { x: number; y: number; w: number; h: number } };
  };
}

function find(node: SceneNode, role: string): SceneNode | undefined {
  if (node.role === role) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, role);
    if (hit) return hit;
  }
}

async function centre(page: Page, role: string) {
  const result = await (await page.request.get("/api/result")).json();
  const box = find(result.scene.root, role)?.components.geometry?.bbox;
  if (!box) throw new Error(`No ${role} box`);
  const paper = await bounds(
    page.getByRole("img", { name: "First figure", exact: true }),
  );
  return {
    x: paper.x + (box.x + box.w / 2) * paper.width,
    y: paper.y + (box.y + box.h / 2) * paper.height,
  };
}

async function command(page: Page, body: Record<string, unknown>) {
  const result = await (await page.request.get("/api/result")).json();
  return (
    await page.request.post("/api/commands", {
      data: {
        requestId: crypto.randomUUID(),
        figureId: result.figureId,
        command: { ...body, baseRevision: result.revision },
      },
    })
  ).json();
}

test("C9.1 a preset with a tight save box keeps clicks and drags on their artists", async ({
  page,
}) => {
  // MolPlot presets set savefig.bbox: tight, which once cropped the preview
  // under figure-fraction overlays.
  const styled = await command(page, {
    type: "style",
    source: "molplot",
    name: "molplot",
  });
  expect(styled.ok, JSON.stringify(styled.error)).toBe(true);
  try {
    await page.goto("/");
    const ribbon = page.getByRole("toolbar", { name: "Format selection" });
    await expect(ribbon).toBeVisible();
    const title = await centre(page, "title");
    await page.mouse.click(title.x, title.y);
    await expect(ribbon).toContainText("First figure");

    const legend = await centre(page, "legend");
    await page.mouse.click(legend.x, legend.y);
    await expect(ribbon).toContainText("Legend");
    const drawn = page
      .getByRole("img", { name: "First figure", exact: true })
      .locator('svg g[id^="legend_"]')
      .first();
    const chrome = page.locator('[data-node$="/legend"]').first();
    // The legend box includes its frame padding even when the frame is hidden,
    // so compare the chrome-to-legend offset before and after the drag.
    const offset = async () => {
      const a = await bounds(drawn);
      const b = await bounds(chrome);
      return { x: a.x - b.x, y: a.y - b.y, drawn: a };
    };
    const before = await offset();
    expect(Math.abs(before.x)).toBeLessThan(15);
    expect(Math.abs(before.y)).toBeLessThan(15);
    await page.mouse.move(legend.x, legend.y);
    await page.mouse.down();
    await page.mouse.move(legend.x - 60, legend.y - 40, { steps: 8 });
    await page.mouse.up();
    await expect
      .poll(async () => {
        const after = await offset();
        return Math.max(
          Math.abs(after.x - before.x),
          Math.abs(after.y - before.y),
          Math.abs(after.drawn.x - before.drawn.x + 60),
          Math.abs(after.drawn.y - before.drawn.y + 40),
        );
      })
      .toBeLessThan(2);
  } finally {
    // The e2e host is shared by later files: put the script style back.
    for (let i = 0; i < 2; i++) {
      const result = await (await page.request.get("/api/result")).json();
      if (
        !result.history?.canUndo ||
        result.style?.current?.source === "script"
      )
        break;
      await command(page, { type: "undo" });
    }
  }
});
