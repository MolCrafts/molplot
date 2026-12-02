import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";
import { act } from "react";
import { DataPanel } from "@/components/workbench/DataPanel";
import { choose, mount } from "./dom";
import { figure } from "./fixtures";

let view: ReturnType<typeof mount>;
beforeEach(() => {
  view = mount();
});
afterEach(async () => view.cleanup());

describe("C5.5 data panel selection", () => {
  it("follows scene selection after a dataset has been picked manually", async () => {
    const onSelect = rs.fn();
    const props = {
      onExample: rs.fn(),
      result: figure(),
      selectedId: "first",
      highlighted: null,
      onSelect,
      onHighlight: rs.fn(),
    };
    await view.render(<DataPanel {...props} />);
    const trigger = view.getByRole<HTMLSelectElement>("combobox", {
      name: "Dataset",
    });
    await choose(trigger, "second");
    expect(onSelect).toHaveBeenCalledWith("second");
    await view.render(<DataPanel {...props} selectedId="second" />);
    expect(trigger.value).toBe("second");
    await view.render(<DataPanel {...props} selectedId="first" />);
    expect(trigger.value).toBe("first");
  });

  it("renders duplicate points as separate addressable rows", async () => {
    const onHighlight = rs.fn();
    await view.render(
      <DataPanel
        onExample={rs.fn()}
        result={figure()}
        selectedId="first"
        highlighted={null}
        onSelect={rs.fn()}
        onHighlight={onHighlight}
      />,
    );
    const rows = view.getAllByRole("row").slice(1);
    expect(rows.length).toBe(2);
    await act(async () => (rows[1] as HTMLElement).click());
    expect(onHighlight).toHaveBeenCalledWith({ nodeId: "first", index: 1 });
  });
});
