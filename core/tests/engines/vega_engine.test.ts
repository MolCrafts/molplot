import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@rstest/core";
import { VegaEngine } from "../../src/engines/vega/vega_engine";
import { findByRole, findNode } from "../../src/semantic/engine";
import type { Command } from "../../src/semantic/generated";

const fixture = JSON.parse(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      "../../../tests/fixtures/editor/set-stroke-color.json",
    ),
    "utf8",
  ),
) as {
  select: { role: "series"; index: number };
  command: {
    type: "set";
    component: "stroke";
    property: "color";
    value: string;
  };
};

const constantLine = {
  $schema: "https://vega.github.io/schema/vega-lite/v6.json",
  mark: { type: "line", color: "#0c5da5", strokeWidth: 2 },
  data: {
    values: [
      { x: 0, y: 1 },
      { x: 1, y: 2 },
    ],
  },
  encoding: {
    x: { field: "x", type: "quantitative" },
    y: { field: "y", type: "quantitative" },
  },
  title: "Energy",
};

const mappedColor = {
  $schema: "https://vega.github.io/schema/vega-lite/v6.json",
  mark: "line",
  data: {
    values: [
      { x: 0, y: 1, k: "a" },
      { x: 1, y: 2, k: "b" },
    ],
  },
  encoding: {
    x: { field: "x", type: "quantitative" },
    y: { field: "y", type: "quantitative" },
    color: { field: "k", type: "nominal" },
  },
};

describe("VegaEngine", () => {
  it("reflects figure / panel / series / title without using the scenegraph as Scene", async () => {
    const engine = new VegaEngine(constantLine);
    const scene = engine.reflect();
    expect(scene.engineId).toBe("vega");
    expect(scene.root.role).toBe("figure");
    expect(findByRole(scene.root, "panel")).toHaveLength(1);
    expect(findByRole(scene.root, "series").length).toBeGreaterThanOrEqual(1);
    expect(findByRole(scene.root, "title")[0].components.text?.content).toBe(
      "Energy",
    );
    const view = await engine.render();
    expect(view.kind).toBe("svg");
    expect(view.svg).toContain("<svg");
  });

  it("applies the shared set-stroke-color fixture", async () => {
    const engine = new VegaEngine(constantLine);
    const node = findByRole(engine.reflect().root, fixture.select.role)[
      fixture.select.index
    ];
    expect(node.editability.stroke?.color).toBe("editable");
    const command: Command = {
      type: "set",
      nodeId: node.id,
      component: fixture.command.component,
      property: fixture.command.property,
      value: fixture.command.value,
      baseRevision: engine.revision(),
    };
    const result = await engine.apply(command, "vega-set-color");
    expect(result.ok).toBe(true);
    const updated = findNode(result.result!.scene.root, node.id);
    expect(updated?.components.stroke?.color).toBe("#cc0000");
    expect(result.result!.revision).toBe(
      result.result!.scene.root ? engine.revision() : -1,
    );
    expect(result.result!.view.svg).toContain("<svg");
  });

  it("marks data-driven color readonly and refuses Set", async () => {
    const engine = new VegaEngine(mappedColor);
    const series = findByRole(engine.reflect().root, "series")[0];
    expect(series.editability.stroke?.color).toBe("readonly");
    const result = await engine.apply(
      {
        type: "set",
        nodeId: series.id,
        component: "stroke",
        property: "color",
        value: "#cc0000",
        baseRevision: engine.revision(),
      },
      "vega-mapped",
    );
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("not_editable");
    expect(engine.revision()).toBe(1);
  });

  it("sets title content", async () => {
    const engine = new VegaEngine(constantLine);
    const title = findByRole(engine.reflect().root, "title")[0];
    const result = await engine.apply(
      {
        type: "set",
        nodeId: title.id,
        component: "text",
        property: "content",
        value: "Kinetic energy",
        baseRevision: engine.revision(),
      },
      "vega-title",
    );
    expect(result.ok).toBe(true);
    expect(
      findByRole(result.result!.scene.root, "title")[0].components.text
        ?.content,
    ).toBe("Kinetic energy");
  });

  it("edits one layer without copying the parent spec onto it", async () => {
    const spec = {
      data: {
        values: [
          { x: 0, y: 1 },
          { x: 1, y: 2 },
        ],
      },
      encoding: {
        x: { field: "x", type: "quantitative" },
        y: { field: "y", type: "quantitative" },
      },
      layer: [
        { mark: { type: "line", color: "#0c5da5" } },
        { mark: { type: "point", color: "#111111" } },
      ],
    };
    const engine = new VegaEngine(spec);
    const scene = engine.reflect();
    expect(scene.root.components.geometry).toBeUndefined();
    expect(
      findByRole(scene.root, "panel")[0].components.geometry,
    ).toBeUndefined();
    const series = findByRole(scene.root, "series");
    const result = await engine.apply(
      {
        type: "set",
        nodeId: series[0].id,
        component: "stroke",
        property: "color",
        value: "#cc0000",
        baseRevision: engine.revision(),
      },
      "vega-layer",
    );
    expect(result.ok).toBe(true);
    const stored = engine as unknown as {
      spec: {
        data?: unknown;
        layer: Array<{
          data?: unknown;
          encoding?: unknown;
          mark?: { color?: string };
        }>;
      };
    };
    expect(stored.spec.layer[0].data).toBeUndefined();
    expect(stored.spec.layer[0].encoding).toBeUndefined();
    expect(stored.spec.data).toBeDefined();
    expect(stored.spec.layer[0].mark?.color).toBe("#cc0000");
    expect(stored.spec.layer[1].mark?.color).toBe("#111111");
  });

  it("keeps Scene when facet is unsupported", () => {
    const engine = new VegaEngine({
      ...constantLine,
      facet: { field: "k" },
    });
    const scene = engine.reflect();
    expect(scene.root.role).toBe("figure");
    expect(
      engine
        .diagnostics()
        .traversal.some((row) => row.status === "unsupported"),
    ).toBe(true);
  });
});

it("publishes one concurrent write per revision and drops redo on a new branch", async () => {
  const engine = new VegaEngine(constantLine);
  const node = findByRole(engine.reflect().root, "series")[0];
  const set = {
    type: "set" as const,
    nodeId: node.id,
    component: "stroke" as const,
    property: "color",
    value: "#ab0011",
    baseRevision: engine.revision(),
  };
  const results = await Promise.all([
    engine.apply(set, "one"),
    engine.apply({ ...set, value: "#cc1234" }, "two"),
  ]);
  expect(results.filter((r) => r.ok)).toHaveLength(1);
  expect(results.find((r) => !r.ok)?.error?.code).toBe("stale_revision");
  const undo = await engine.apply(
    { type: "undo", baseRevision: engine.revision() },
    "undo",
  );
  expect(undo.ok).toBe(true);
  expect(JSON.parse(engine.source(engine.revision()))).toEqual(constantLine);
  expect(engine.historyState.canRedo).toBe(true);
  expect(
    (await engine.apply({ ...set, baseRevision: engine.revision() }, "branch"))
      .ok,
  ).toBe(true);
  expect(engine.historyState.canRedo).toBe(false);
  expect((await engine.apply(set, "one")).error?.code).toBe("stale_revision");
});

it("restores the mounted source when capturing a staged edit fails", async () => {
  const original = structuredClone(constantLine);
  let source = original;
  let captures = 0;
  const engine = new VegaEngine(
    {},
    {
      source: () => source,
      snapshot: () => source,
      marks: () => [],
      draw: async (project) => {
        source = project(original) as typeof original;
      },
      capture: async () => {
        if (++captures === 1) throw new Error("Capture failed");
        return "<svg/>";
      },
    },
  );
  const command = {
    type: "set" as const,
    component: "stroke" as const,
    property: "color",
    value: "#0aaabb",
    nodeId: "figure/0/panel/0/series/0",
    baseRevision: 1,
  };
  expect((await engine.apply(command, "first")).error?.code).toBe(
    "apply_failed",
  );
  expect(source).toEqual(original);
  expect(engine.revision()).toBe(1);
  expect(engine.historyState.canUndo).toBe(false);
  expect((await engine.apply(command, "retry")).ok).toBe(true);
});
