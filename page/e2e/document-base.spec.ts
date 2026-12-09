import { expect, type Locator, test } from "@playwright/test";

function themeOf(locator: Locator) {
  return locator.evaluate((element) => {
    const css = getComputedStyle(element);
    return {
      family: css.fontFamily,
      size: css.fontSize,
      weight: css.fontWeight,
      lineHeight: css.lineHeight,
      ink: css.color,
      paper: css.backgroundColor,
      brand: css.getPropertyValue("--colorBrandBackground").trim(),
    };
  });
}

test("C3.7 the document, semantic elements and open portals follow the workbench theme", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const provider = page.locator("#root .fui-FluentProvider");
  const body = page.locator("body");
  for (const mode of ["light", "dark"] as const) {
    await page.setViewportSize(
      mode === "light"
        ? { width: 1440, height: 900 }
        : { width: 2560, height: 1291 },
    );
    await page.emulateMedia({ colorScheme: mode });
    await expect(provider).toHaveCSS("color-scheme", mode);
    const theme = await themeOf(provider);
    expect(theme.family).toContain("Segoe UI");
    expect(theme.paper).toBe(
      mode === "light" ? "rgb(255, 255, 255)" : "rgb(41, 41, 41)",
    );
    expect(theme.brand).toBeTruthy();
    expect(await themeOf(body)).toEqual(theme);
    const reset = await body.evaluate((element) => {
      const probe = element.ownerDocument.createElement("div");
      probe.innerHTML =
        "<ol><li>one</li></ol><ul><li>two</li></ul><menu><li>three</li></menu><fieldset></fieldset><dl><dd>unit</dd></dl><h2>Distance</h2><p>Value</p>";
      element.append(probe);
      const css = (selector: string) => {
        const node = probe.querySelector(selector);
        if (!node) throw new Error(`Missing probe ${selector}`);
        return getComputedStyle(node);
      };
      const result = {
        family: getComputedStyle(probe).fontFamily,
        lists: ["ol", "ul", "menu"].map((tag) => [
          css(`${tag} li`).listStyleType,
          css(tag).margin,
          css(tag).padding,
        ]),
        fieldset: [
          css("fieldset").borderStyle,
          css("fieldset").margin,
          css("fieldset").padding,
        ],
        indents: [css("dl").margin, css("dd").marginInlineStart],
        heading: [css("h2").fontSize, css("h2").fontWeight, css("h2").margin],
        paragraph: css("p").margin,
      };
      probe.remove();
      return result;
    });
    expect(reset).toEqual({
      family: theme.family,
      lists: Array(3).fill(["none", "0px", "0px"]),
      fieldset: ["none", "0px", "0px"],
      indents: ["0px", "0px"],
      heading: [theme.size, theme.weight, "0px"],
      paragraph: "0px",
    });

    await page.setViewportSize({ width: 390, height: 844 });
    const opener = page.getByRole("button", { name: "Open left panel" });
    await expect(opener).toBeVisible();
    const openerTheme = await themeOf(opener);
    await opener.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Figure navigation" });
    await expect(dialog).toBeVisible();
    const plain = await dialog.evaluate((surface) => {
      const text = document.createElement("span");
      text.textContent = "Figure navigation";
      surface.append(text);
      const css = getComputedStyle(text);
      const result = [
        css.fontFamily,
        css.color,
        css.getPropertyValue("--colorBrandBackground").trim(),
      ];
      text.remove();
      return result;
    });
    expect(plain).toEqual([theme.family, theme.ink, openerTheme.brand]);
    expect(openerTheme.family).toBe(theme.family);
    await dialog.press("Escape");
    await expect(dialog).toBeHidden();
  }
});
