import { afterEach, beforeEach, describe, expect, it } from "@rstest/core";
import { screen, within } from "@testing-library/dom";
import { WorkbenchSidePanel } from "@/components/blocks/workbench-side-panel";
import { mount } from "./dom";

let view: ReturnType<typeof mount>;
beforeEach(() => {
  view = mount();
});
afterEach(async () => view.cleanup());

describe("C5.7 side panel presentation", () => {
  it("uses the split width inline and an independent modal drawer on narrow screens", async () => {
    const panel = (drawer: boolean) => (
      <WorkbenchSidePanel label="Inspector" side="right" open drawer={drawer}>
        <button type="button">Inside</button>
      </WorkbenchSidePanel>
    );
    await view.render(panel(false));
    expect(
      within(view.getByRole("complementary", { name: "Inspector" })).getByRole(
        "button",
        { name: "Inside" },
      ),
    ).toBeTruthy();
    await view.render(panel(true));
    const dialog = screen.getByRole("dialog", { name: "Inspector" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.style.width).toBe("");
    expect(within(dialog).getByRole("button", { name: "Inside" })).toBeTruthy();
    await view.render(panel(false));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(view.getByRole("complementary", { name: "Inspector" })).toBeTruthy();
  });
});
// C8.2 focus containment (including reverse Tab) is exercised in Chromium.
