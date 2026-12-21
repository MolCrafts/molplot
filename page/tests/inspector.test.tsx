import type { Node } from "@molcrafts/molplot/semantic";
import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";
import { Inspector } from "@/components/workbench/Inspector";
import { blur, click, input, key, mount } from "./dom";
import { figure } from "./fixtures";

let view: ReturnType<typeof mount>;
beforeEach(() => {
  view = mount();
});
afterEach(async () => view.cleanup());
const title = (id: string): Node => ({
  id,
  role: "title",
  children: [],
  components: { text: { content: "Title" } },
  editability: { text: { content: "editable" } },
});

const panelProps = {
  onExample: rs.fn(),
  highlighted: null,
  onHighlight: rs.fn(),
  onSelect: rs.fn(),
  applying: false,
};
const open = async (name: string) => click(view.getByRole("button", { name }));
const content = () =>
  view.getByRole<HTMLInputElement>("textbox", { name: "Content" });
describe("C5.1 inspector drafts", () => {
  it("does not carry an uncommitted text draft to another node with the same text", async () => {
    const onApply = rs.fn(async () => true);
    const props = {
      result: figure([title("a"), title("b")]),
      selectedId: "a",
      onApply,
      ...panelProps,
    };
    await view.render(<Inspector {...props} />);
    await open("Text");
    await input(content(), "Draft for a");
    await view.render(<Inspector {...props} selectedId="b" />);
    await open("Text");
    const field = content();
    expect(field.value).toBe("Title");
    await blur(field);
    expect(onApply).not.toHaveBeenCalled();
  });

  it("commits text once on Enter and blur", async () => {
    const onApply = rs.fn(async () => true);
    await view.render(
      <Inspector
        result={figure([title("a")])}
        selectedId="a"
        onApply={onApply}
        {...panelProps}
      />,
    );
    await open("Text");
    const field = content();
    await input(field, "New title");
    await key(field, "Enter");
    await blur(field);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith({
      type: "set",
      nodeId: "a",
      component: "text",
      property: "content",
      value: "New title",
    });
  });

  it("restores text after the host rejects it", async () => {
    await view.render(
      <Inspector
        result={figure([title("a")])}
        selectedId="a"
        onApply={async () => false}
        {...panelProps}
      />,
    );
    await open("Text");
    const field = content();
    await input(field, "Rejected");
    await blur(field);
    expect(field.value).toBe("Title");
  });

  it("keeps full tick precision and ignores untouched or invalid tick lists", async () => {
    const axis: Node = {
      id: "axis",
      role: "axis",
      children: [],
      components: { axis: { ticks: [0.123456, 0.234567] } },
      editability: { axis: { ticks: "editable" } },
    };
    const onApply = rs.fn(async () => true);
    await view.render(
      <Inspector
        result={figure([axis])}
        selectedId="axis"
        onApply={onApply}
        {...panelProps}
      />,
    );

    const field = view.getByRole<HTMLTextAreaElement>("textbox", {
      name: "Ticks",
    });
    expect(field.value).toBe("0.123456, 0.234567");
    await blur(field);
    expect(onApply).not.toHaveBeenCalled();
    await input(field, "1, nope");
    await blur(field);
    expect(onApply).not.toHaveBeenCalled();
    expect(field.value).toBe("0.123456, 0.234567");
    await input(field, "0.123456, 0.987654");
    await key(field, "Enter");
    expect(onApply).toHaveBeenCalledWith({
      type: "set",
      nodeId: "axis",
      component: "axis",
      property: "ticks",
      value: [0.123456, 0.987654],
    });
  });
});

describe("double-click text editing", () => {
  it("opens Text and focuses Content with the text selected", async () => {
    const props = {
      result: figure([title("a")]),
      selectedId: "a",
      onApply: rs.fn(async () => true),
      ...panelProps,
    };
    await view.render(<Inspector {...props} />);
    expect(view.queryByRole("textbox", { name: "Content" })).toBeNull();
    await view.render(<Inspector {...props} editText={1} />);
    const field = content();
    expect(document.activeElement).toBe(field);
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe("Title".length);
  });
});

describe("axis grid", () => {
  it("turns the major grid off from the axis inspector", async () => {
    const onApply = rs.fn(async () => true);
    const axis: Node = {
      id: "figure/0/panel/0/axis/x",
      role: "axis",
      label: "x axis",
      children: [],
      components: { axis: { scale: "linear", grid: true } },
      editability: { axis: { grid: "editable" } },
    };
    await view.render(
      <Inspector
        result={figure([axis])}
        selectedId={axis.id}
        onApply={onApply}
        {...panelProps}
      />,
    );
    const grid = view.getByRole<HTMLInputElement>("switch", { name: "Grid" });
    expect(grid.checked).toBe(true);
    await click(grid);
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "axis",
        property: "grid",
        value: false,
      }),
    );
  });
});
