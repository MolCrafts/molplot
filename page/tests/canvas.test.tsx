import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";
import { act } from "react";
import { FigureCanvas } from "@/components/workbench/FigureCanvas";
import { mount } from "./dom";
import { figure, legend } from "./fixtures";

let view: ReturnType<typeof mount>;
beforeEach(() => {
  view = mount();
});
afterEach(async () => {
  await view.cleanup();
  rs.restoreAllMocks();
});

async function setup() {
  const onApply = rs.fn(async () => true);
  const onSelect = rs.fn();
  await view.render(
    <FigureCanvas
      result={figure()}
      selectedId={legend.id}
      highlighted={null}
      grid={false}
      fitRef={{ current: null }}
      onSelect={onSelect}
      onApply={onApply}
      applying={false}
    />,
  );
  const canvas = view.getByRole("application", { name: "Figure canvas" });
  Object.assign(canvas, {
    setPointerCapture: () => {},
    hasPointerCapture: () => false,
  });
  const svg = view.getByRole("img", { name: "Figure" }).querySelector("svg")!;
  const host = svg.parentElement!;
  rs.spyOn(host, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 1000, 500),
  );
  Object.assign(svg, { getScreenCTM: () => null });
  return { canvas, onApply, onSelect };
}
async function pointer(
  el: Element,
  type: string,
  x = 300,
  y = 180,
  button = 0,
) {
  await act(async () => {
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        button,
        clientX: x,
        clientY: y,
      }),
    );
  });
}

describe("C9.1 canvas pointer lifecycle", () => {
  it("does not mutate geometry for a click or a tiny pointer wobble", async () => {
    const { canvas, onApply } = await setup();
    await pointer(canvas, "pointerdown");
    await pointer(canvas, "pointermove", 301, 181);
    await pointer(canvas, "pointerup", 301, 181);
    expect(onApply).not.toHaveBeenCalled();
  });

  it("restores preview geometry and does not submit a cancelled drag", async () => {
    const { canvas, onApply } = await setup();
    await pointer(canvas, "pointerdown");
    await pointer(canvas, "pointermove", 350, 200);
    const chrome = view.container.querySelector<HTMLElement>("[data-node]")!;
    expect(chrome.style.left).toBe("25%");
    await pointer(canvas, "pointercancel", 350, 200);
    expect(chrome.style.left).toBe("20%");
    await pointer(canvas, "pointerup", 350, 200);
    expect(onApply).not.toHaveBeenCalled();
  });

  it("commits one completed drag with normalized coordinates", async () => {
    const { canvas, onApply } = await setup();
    await pointer(canvas, "pointerdown");
    await pointer(canvas, "pointermove", 350, 230);
    await pointer(canvas, "pointerup", 350, 230);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith({
      type: "set",
      nodeId: legend.id,
      component: "geometry",
      property: "bbox",
      value: {
        x: 0.25,
        y: 0.2 + 0.1,
        w: 0.3,
        h: 0.3,
      },
    });
  });

  it("blurs an inspector input before selecting a canvas element", async () => {
    const { canvas } = await setup();
    const field = document.createElement("input");
    document.body.append(field);
    const onBlur = rs.fn();
    field.addEventListener("blur", onBlur);
    field.focus();
    await pointer(canvas, "pointerdown");
    expect(onBlur).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(canvas);
    field.remove();
  });

  it("ignores right clicks", async () => {
    const { canvas, onSelect } = await setup();
    await pointer(canvas, "pointerdown", 300, 180, 2);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("releases Space after the window loses focus", async () => {
    const { canvas, onSelect } = await setup();
    await act(async () => {
      canvas.focus();
      canvas.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: " ",
          code: "Space",
          bubbles: true,
        }),
      );
      window.dispatchEvent(new Event("blur"));
    });
    await pointer(canvas, "pointerdown");
    expect(onSelect).toHaveBeenCalledWith(legend.id);
  });
});

describe("double-click on canvas text", () => {
  it("asks to edit the text under the pointer", async () => {
    const onEditText = rs.fn();
    const annotation = {
      id: "figure/0/annotation/0",
      role: "annotation" as const,
      label: "Annotation",
      children: [],
      components: {
        text: { content: "Peak" },
        geometry: { bbox: { x: 0.6, y: 0.6, w: 0.2, h: 0.1 } },
      },
      editability: { text: { content: "editable" as const } },
    };
    await view.render(
      <FigureCanvas
        result={figure([legend, annotation])}
        selectedId={null}
        highlighted={null}
        grid={false}
        fitRef={{ current: null }}
        onSelect={rs.fn()}
        onEditText={onEditText}
        onApply={rs.fn(async () => true)}
        applying={false}
      />,
    );
    const svg = view.getByRole("img", { name: "Figure" }).querySelector("svg")!;
    rs.spyOn(svg.parentElement!, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 1000, 500),
    );
    const canvas = view.getByRole("application", { name: "Figure canvas" });
    const dbl = async (x: number, y: number) =>
      act(async () => {
        canvas.dispatchEvent(
          new MouseEvent("dblclick", { bubbles: true, clientX: x, clientY: y }),
        );
      });
    await dbl(700, 325);
    expect(onEditText).toHaveBeenCalledWith("figure/0/annotation/0");
    await dbl(300, 180);
    expect(onEditText).toHaveBeenCalledTimes(1);
  });
});
