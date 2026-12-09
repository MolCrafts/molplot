import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { MotionBehaviourProvider } from "@fluentui/react-motion";
import { within } from "@testing-library/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

// React uses this flag to report updates outside act().
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

export function mount() {
  const container = document.createElement("div");
  document.body.append(container);
  const root: Root = createRoot(container);
  return {
    container,
    ...within(container),
    render: async (node: ReactNode) => {
      await act(async () =>
        root.render(
          <FluentProvider theme={webLightTheme}>
            <MotionBehaviourProvider value="skip">
              {node}
            </MotionBehaviourProvider>
          </FluentProvider>,
        ),
      );
    },
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

export async function input(
  element: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export async function key(element: Element, value: string) {
  await act(async () => {
    element.dispatchEvent(
      new KeyboardEvent("keydown", { key: value, bubbles: true }),
    );
  });
}

export async function blur(element: Element) {
  await act(async () => {
    element.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

export async function choose(select: HTMLElement, value: string) {
  await act(async () => {
    (select as HTMLSelectElement).value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
export async function click(control: HTMLElement) {
  await act(async () => control.click());
}
