import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";
import { NumberField } from "@/components/workbench/NumberField";
import { formatScience } from "@/lib/format";
import { blur, input, key, mount } from "./dom";

let view: ReturnType<typeof mount>;
beforeEach(() => {
  view = mount();
});
afterEach(async () => view.cleanup());

async function field(props = {}) {
  const onChange = rs.fn(async (_value: number) => true);
  await view.render(
    <NumberField
      aria-label="Width"
      value={1.23456}
      format={formatScience}
      step={0.1}
      onChange={onChange}
      {...props}
    />,
  );
  return {
    element: view.getByRole<HTMLInputElement>("textbox", { name: "Width" }),
    onChange,
  };
}

describe("C5.1 NumberField editing", () => {
  it("does not submit or round an untouched displayed value on blur", async () => {
    const { element, onChange } = await field();
    expect(element.value).toBe("1.23");
    await blur(element);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("preserves scientific values smaller than the spinner step", async () => {
    const { element, onChange } = await field();
    await input(element, "0.00123456");
    await blur(element);
    expect(onChange).toHaveBeenCalledWith(0.00123456);
  });

  it("commits Enter followed by blur only once", async () => {
    const { element, onChange } = await field();
    await input(element, "2");
    await key(element, "Enter");
    await blur(element);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it.each([
    "",
    " ",
    "Infinity",
    "1e999",
    "nope",
  ])("rejects invalid input %s", async (value) => {
    const { element, onChange } = await field();
    await input(element, value);
    await blur(element);
    expect(onChange).not.toHaveBeenCalled();
    expect(element.value).toBe("1.23");
  });

  it("cancels a draft on Escape", async () => {
    const { element, onChange } = await field();
    await input(element, "20");
    await key(element, "Escape");
    await blur(element);
    expect(onChange).not.toHaveBeenCalled();
    expect(element.value).toBe("1.23");
  });

  it("clamps to bounds without rounding outside them", async () => {
    const { element, onChange } = await field({ min: 0.15, max: 0.95 });
    await input(element, "5");
    await blur(element);
    expect(onChange).toHaveBeenCalledWith(0.95);
  });

  it("restores the server value after a rejected edit", async () => {
    const onChange = rs.fn(async () => false);
    const { element } = await field({ onChange });
    await input(element, "10");
    await blur(element);
    expect(element.value).toBe("1.23");
  });
});

describe("C5.1 NumberField in-flight edits", () => {
  it("can change back to the original number while its previous edit is in flight", async () => {
    let finish!: (ok: boolean) => void;
    const onChange = rs
      .fn(async (_value: number) => true)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    const { element } = await field({ value: 1, onChange });
    await input(element, "3");
    await key(element, "Enter");
    await input(element, "1");
    await blur(element);
    finish(true);
    expect(onChange.mock.calls.map(([v]) => v)).toEqual([3, 1]);
  });
  it("preserves a draft while an earlier server response changes the value", async () => {
    const onChange = rs.fn(async (_value: number) => true);
    await view.render(
      <NumberField aria-label="Width" value={1} onChange={onChange} />,
    );
    const element = view.getByRole<HTMLInputElement>("textbox", {
      name: "Width",
    });
    await input(element, "3");
    await view.render(
      <NumberField aria-label="Width" value={2} onChange={onChange} />,
    );
    expect(element.value).toBe("3");
    await blur(element);
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it("is a decimal text field, never a browser spinner", async () => {
    await view.render(
      <NumberField aria-label="Width" value={1} onChange={rs.fn()} />,
    );
    const element = view.getByRole<HTMLInputElement>("textbox", {
      name: "Width",
    });
    expect(element.type).toBe("text");
    expect(element.inputMode).toBe("decimal");
    expect(view.queryByRole("spinbutton")).toBeNull();
  });

  it("shows a placeholder, not a dash, when there is no single value", async () => {
    const onChange = rs.fn(async (_value: number) => true);
    await view.render(
      <NumberField aria-label="Width" value={undefined} onChange={onChange} />,
    );
    const element = view.getByRole<HTMLInputElement>("textbox", {
      name: "Width",
    });
    expect(element.value).toBe("");
    expect(element.placeholder).toBe("Mixed");
    await input(element, "\u22122");
    await key(element, "Enter");
    expect(onChange).toHaveBeenCalledWith(-2);
  });
});
