import { afterEach, beforeEach, describe, expect, it } from "@rstest/core";
import { LineChart } from "../src/line_chart";
import { __setVegaEmbedForTesting } from "../src/vega_loader";
import {
  type FakeContainer,
  type FakeVega,
  makeFakeContainer,
  makeFakeVega,
} from "./_fake_vega";

let container: FakeContainer;
let fake: FakeVega;

beforeEach(() => {
  container = makeFakeContainer();
  fake = makeFakeVega();
  __setVegaEmbedForTesting(fake.embed);
});
afterEach(() => __setVegaEmbedForTesting(null));

describe("LineChart", () => {
  it("embeds a spec and seeds initial points into the table dataset", async () => {
    const chart = new LineChart(container, {
      series: [{ id: "a", label: "A", initialPoints: [{ x: 0, y: 1 }] }],
    });
    await chart.ready();
    expect(fake.specs.length).toBe(1);
    expect(fake.data.table).toEqual([{ s: "a", key: "A", i: 0, x: 0, y: 1 }]);
    chart.dispose();
  });

  it("embeds the rows in the spec, so the first run has data", async () => {
    const chart = new LineChart(container, {
      series: [
        { id: "a", label: "A", initialPoints: [{ x: 0, y: 1 }] },
        { id: "b" },
      ],
    });
    await chart.ready();
    expect(fake.specs[0].datasets).toEqual({
      table: [{ s: "a", key: "A", i: 0, x: 0, y: 1 }],
    });
    chart.dispose();
  });

  it("embeds no dataset while every series is empty", async () => {
    const chart = new LineChart(container, { series: [{ id: "a" }] });
    await chart.ready();
    expect(fake.specs[0].datasets).toBeUndefined();
    chart.dispose();
  });

  it("appendPoints pushes a cheap data update (no re-embed)", async () => {
    const chart = new LineChart(container, { series: [{ id: "a" }] });
    await chart.ready();
    await chart.appendPoints("a", [
      { x: 1, y: 2 },
      { x: 2, y: 4 },
    ]);
    expect(fake.specs.length).toBe(1); // still a single embed
    expect(fake.data.table).toHaveLength(2);
    expect(fake.data.table[1]).toMatchObject({ x: 2, y: 4 });
    chart.dispose();
  });

  it("keeps streamed rows and edits on the mounted chart across resize and undo", async () => {
    const chart = new LineChart(container, { series: [{ id: "a" }] });
    const reader = await chart.figureSession();
    await chart.appendPoint("a", { x: 1, y: 2 });
    const writer = await chart.figureSession("edit");
    expect(writer.id).toBe(reader.id);
    const start = await reader.read();
    const command = {
      type: "set" as const,
      component: "stroke" as const,
      nodeId: "figure/0/panel/0/series/0",
      property: "width",
      value: 5,
      baseRevision: start.revision,
    };
    expect((await reader.apply(command, "readonly")).error?.code).toBe(
      "not_editable",
    );
    expect((await writer.apply(command, "width")).ok).toBe(true);
    await chart.appendPoint("a", { x: 2, y: 4 });
    await chart.resize();
    expect(fake.specs.at(-1)).toMatchObject({
      layer: expect.arrayContaining([
        expect.objectContaining({
          mark: expect.objectContaining({ strokeWidth: 5 }),
        }),
      ]),
    });
    expect(fake.data.table).toHaveLength(2);
    const result = await reader.read();
    expect(result.revision).toBe(start.revision + 2);
    expect(
      (
        await writer.apply(
          { type: "undo", baseRevision: result.revision },
          "undo",
        )
      ).ok,
    ).toBe(true);
    expect(fake.data.table).toHaveLength(2);
    chart.dispose();
    await expect(reader.read()).rejects.toThrow("closed");
  });

  it("enforces the sliding window", async () => {
    const chart = new LineChart(container, {
      series: [{ id: "a" }],
      windowSize: 2,
    });
    await chart.ready();
    await chart.appendPoints("a", [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ]);
    expect(fake.data.table).toHaveLength(2);
    expect(fake.data.table[0]).toMatchObject({ x: 1 });
    chart.dispose();
  });

  it("routes clicks to onPointClick with the series id", async () => {
    const chart = new LineChart(container, {
      series: [{ id: "a", label: "A" }],
    });
    await chart.ready();
    const seen: unknown[] = [];
    chart.onPointClick((e) => seen.push(e));
    fake.click({ s: "a", i: 3, x: 5, y: 6 });
    expect(seen).toEqual([{ seriesId: "a", index: 3, x: 5, y: 6 }]);
    chart.dispose();
  });

  it("throws on an unknown series id", async () => {
    const chart = new LineChart(container, { series: [{ id: "a" }] });
    await chart.ready();
    await expect(chart.appendPoints("zzz", [{ x: 0, y: 0 }])).rejects.toThrow(
      /unknown series/,
    );
    chart.dispose();
  });

  it("pins the host to display:block so ResizeObserver tracks the layout box", async () => {
    const chart = new LineChart(container, { series: [{ id: "a" }] });
    await chart.ready();
    // Survives embed: vega-embed would otherwise set display:inline-block via
    // its injected stylesheet and freeze the chart at the first SVG size.
    expect(container.style.display).toBe("block");
    expect(container.style.overflow).toBe("hidden");
    expect(container.style.boxSizing).toBe("border-box");
    chart.dispose();
  });

  it("finalizes the view on dispose", async () => {
    const chart = new LineChart(container, { series: [{ id: "a" }] });
    await chart.ready();
    chart.dispose();
    expect(fake.finalized).toBe(1);
  });

  it("binds one axis-hover wheel listener and drops it on dispose", async () => {
    // The listener lives on the container, which survives every re-embed, so
    // setAxisRange (which re-embeds) must not add a second one.
    const chart = new LineChart(container, { series: [{ id: "a" }] });
    await chart.ready();
    await chart.setAxisRange("x", [0, 1]);
    expect(container.listenerCount()).toBe(1);
    chart.dispose();
    expect(container.listenerCount()).toBe(0);
  });
});
