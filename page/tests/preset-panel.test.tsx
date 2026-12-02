import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";
import { PresetPanel } from "@/components/workbench/PresetPanel";
import { choose, mount } from "./dom";
import { figure } from "./fixtures";

let view: ReturnType<typeof mount>;
beforeEach(() => {
  view = mount();
});
afterEach(async () => view.cleanup());

describe("C5.1 preset selection", () => {
  it("rolls back the selected source when applying a preset fails", async () => {
    const result = {
      ...figure(),
      style: {
        ...figure().style,
        current: { source: "script", name: "script" },
        sources: [
          {
            id: "script",
            label: "Script",
            available: true,
            hint: null,
            styles: [],
          },
          {
            id: "matplotlib",
            label: "Matplotlib",
            available: true,
            hint: null,
            styles: [{ id: "ggplot", label: "ggplot" }],
          },
        ],
        rc: figure().style.rc,
      },
    };
    const onApplyStyle = rs.fn(async () => false);
    await view.render(
      <PresetPanel
        style={result.style}
        applying={false}
        onApplyStyle={onApplyStyle}
      />,
    );
    const trigger = view.getByRole<HTMLSelectElement>("combobox", {
      name: "Source",
    });
    await choose(trigger, "matplotlib");
    expect(onApplyStyle).toHaveBeenCalledWith({
      type: "style",
      source: "matplotlib",
      name: "ggplot",
    });
    expect(trigger.value).toBe("script");
  });
});
