import { expect, type Locator } from "@playwright/test";
import { bounds } from "./geometry";

export async function expectErrorDisclosure(
  bar: Locator,
  statement: string,
  dismissible = false,
) {
  const details = bar.getByRole("button", { name: "Details", exact: true });
  const controls = bar.getByRole("button");
  const names = dismissible ? ["Details", "Dismiss error"] : ["Details"];
  await expect(controls).toHaveCount(names.length);
  for (const [index, name] of names.entries())
    await expect(controls.nth(index)).toHaveAccessibleName(name);
  await expect(details).toHaveAttribute("aria-expanded", "false");
  const box = await bounds(bar),
    message = await bounds(bar.getByText(statement, { exact: true })),
    trigger = await bounds(details);
  expect(
    Math.abs(message.y + message.height / 2 - trigger.y - trigger.height / 2),
  ).toBeLessThan(12);
  expect(message.x + message.width).toBeLessThanOrEqual(trigger.x + 1);
  const last = await bounds(controls.last());
  const chevron = await bounds(
    details.locator("..").locator("svg:visible").last(),
  );
  expect(
    box.x +
      box.width -
      Math.max(last.x + last.width, chevron.x + chevron.width),
  ).toBeLessThan(48);
  expect(box.height).toBeLessThanOrEqual(64);
  await expectFixedDisclosure(
    bar,
    statement,
    details,
    bar.locator("code"),
    dismissible,
  );
  await expect(details).toHaveAttribute("aria-expanded", "true");
}

async function expectEqualPadding(bar: Locator) {
  const inset = await bar.evaluate((el) => {
    const css = getComputedStyle(el);
    return {
      top: css.paddingTop,
      bottom: css.paddingBottom,
      right: parseFloat(css.borderRightWidth) + parseFloat(css.paddingRight),
    };
  });
  expect(inset.top, "equal top and bottom padding").toBe(inset.bottom);
  return inset;
}

/** C7.4 measures the rendered tracks and the glyph, including across native shadow roots. */
export async function expectFixedDisclosure(
  bar: Locator,
  statement: string,
  trigger: Locator,
  content: Locator,
  dismissible = false,
) {
  const sentence = bar.getByText(statement, { exact: true });
  const icon = bar.locator("svg:visible").first();
  const marker = trigger.locator("..").locator("svg:visible").last();
  const elements = [icon, sentence, trigger];
  if (dismissible)
    elements.push(bar.getByRole("button", { name: "Dismiss error" }));
  const before = await Promise.all(elements.map(bounds));
  const barBox = await bounds(bar);
  await expectEqualPadding(bar);
  const labelRight = await bar
    .getByText("Details", { exact: true })
    .evaluate((label) => {
      const node = Array.from(label.childNodes).find(
        (child) =>
          child.nodeType === Node.TEXT_NODE &&
          child.textContent?.trim() === "Details",
      );
      if (!node) throw new Error("Missing Details text");
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect().right;
    });
  expect((await bounds(marker)).x).toBeGreaterThanOrEqual(labelRight - 1);
  await trigger.press("Enter");
  await expect(trigger).toBeFocused();
  await expect(content).toBeVisible();
  await expect
    .poll(async () => (await bounds(bar)).height)
    .toBeGreaterThan(barBox.height);
  for (const [index, el] of elements.entries()) {
    const after = await bounds(el);
    for (const key of ["x", "y", "width", "height"] as const)
      expect(
        Math.abs(after[key] - before[index][key]),
        `${statement} · first row ${index} ${key}`,
      ).toBeLessThanOrEqual(1);
  }
  await expect
    .poll(async () => Math.abs((await bounds(content)).x - before[1].x))
    .toBeLessThanOrEqual(1);
  const inset = await expectEqualPadding(bar);
  const expanded = await bounds(content);
  expect(
    Math.abs(
      barBox.x + barBox.width - expanded.x - expanded.width - inset.right,
    ),
  ).toBeLessThanOrEqual(1);
  expect(expanded.y).toBeGreaterThanOrEqual(before[1].y + before[1].height);
}

export async function expectScrollableDiagnostic(
  bar: Locator,
  expected: string,
) {
  const diagnostic = bar.locator("code");
  expect(await diagnostic.textContent()).toBe(expected);
  await expect(diagnostic).toHaveCSS("font-size", "12px");
  const viewport = await bar.evaluate((el) => ({
    width: innerWidth,
    right: el.getBoundingClientRect().right,
    scroll: el.scrollWidth - el.clientWidth,
  }));
  expect(viewport.scroll).toBeLessThanOrEqual(1);
  expect(viewport.right).toBeLessThanOrEqual(viewport.width);
  // Measure the fully expanded bar, after Fluent has released its motion tracks.
  await bar.evaluate(async (el) => {
    await Promise.all(
      el.getAnimations({ subtree: true }).map((a) => a.finished),
    );
  });
  const box = await bounds(bar);
  const region = await bounds(diagnostic);
  const bottomInset = await bar.evaluate((el) => {
    const css = getComputedStyle(el);
    return parseFloat(css.paddingBottom) + parseFloat(css.borderBottomWidth);
  });
  const bottom = box.y + box.height - bottomInset;
  const lineHeight = await diagnostic.evaluate((el) =>
    parseFloat(getComputedStyle(el).lineHeight),
  );
  expect(bottom - region.y).toBeLessThanOrEqual(8 * lineHeight + 1);

  // A wheel gesture also exercises the browser's native details scroll area.
  const lastLineBottom = () =>
    diagnostic.evaluate((el) => {
      const text = el.firstChild as Text;
      const range = document.createRange();
      range.setStart(text, text.length - 1);
      range.setEnd(text, text.length);
      return range.getBoundingClientRect().bottom;
    });
  expect(await lastLineBottom()).toBeGreaterThan(bottom);
  const mouse = bar.page().mouse;
  await mouse.move(region.x + 2, region.y + 2);
  await mouse.wheel(0, 10000);
  await expect.poll(lastLineBottom).toBeLessThanOrEqual(bottom + 1);
  expect(await lastLineBottom()).toBeGreaterThan(region.y);
  expect(await bounds(bar)).toEqual(box);
}
