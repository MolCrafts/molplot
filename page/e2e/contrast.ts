import type { Page } from "@playwright/test";

/** WCAG relative luminance, with channels in sRGB byte order. */
export function contrast(a: readonly number[], b: readonly number[]) {
  const lum = (rgb: readonly number[]) =>
    rgb.slice(0, 3).reduce((sum, channel, i) => {
      const v = channel / 255;
      return (
        sum +
        [0.2126, 0.7152, 0.0722][i] *
          (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      );
    }, 0);
  const [lo, hi] = [lum(a), lum(b)].sort((x, y) => x - y);
  return (hi + 0.05) / (lo + 0.05);
}

/** Axe cannot resolve every painted backdrop (notably SVG). Sample the browser's
 * actual backdrop under the glyphs with only their ink temporarily transparent. */
export async function measureIncomplete(
  page: Page,
  targets: (string | string[])[][],
) {
  if (!targets.length) return [];
  const measurement = await page.evaluateHandle((selectors) => {
    const restore: (() => void)[] = [];
    const probes = selectors.map((path) => {
      let root: Document | ShadowRoot = document;
      let element: Element | null = null;
      for (const selector of path.flat()) {
        element = root.querySelector(selector);
        if (!element)
          throw new Error(`Missing axe target: ${path.join(" / ")}`);
        if (element.localName === "iframe") {
          const content: Document | null = (element as HTMLIFrameElement)
            .contentDocument;
          if (!content) throw new Error(`Cannot inspect frame: ${selector}`);
          root = content;
        } else if (element.shadowRoot) root = element.shadowRoot;
      }
      const view = element?.ownerDocument.defaultView;
      if (
        !view ||
        !(
          element instanceof view.HTMLElement ||
          element instanceof view.SVGElement
        )
      )
        throw new Error("Unknown text surface");
      const el = element;
      if (!el.textContent?.trim()) return null;
      const style = getComputedStyle(el);
      const svg = el instanceof view.SVGElement;
      const ink = (svg ? style.fill : style.color)
        .match(/[\d.]+/g)
        ?.map(Number);
      if (!ink || ink.length < 3)
        throw new Error(`Cannot measure text paint: ${path}`);
      let opacity = (ink[3] ?? 1) * (svg ? Number(style.fillOpacity) : 1);
      const rect = el.getBoundingClientRect();
      let left = rect.left,
        right = rect.right,
        top = rect.top,
        bottom = rect.bottom;
      for (let ancestor: Element | null = el; ancestor; ) {
        const css = getComputedStyle(ancestor);
        opacity *= Number(css.opacity);
        const box = ancestor.getBoundingClientRect();
        if (css.overflowX !== "visible") {
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
        }
        if (css.overflowY !== "visible") {
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
        }
        const tree = ancestor.getRootNode();
        ancestor =
          ancestor.assignedSlot ??
          ancestor.parentElement ??
          (tree instanceof view.ShadowRoot ? tree.host : null);
      }
      if (right <= left || bottom <= top) return null;
      // A popup can cover a label without changing the label's computed color.
      // Choose a point on the visible text before sampling its painted backdrop.
      const range = el.ownerDocument.createRange();
      range.selectNodeContents(el);
      const originalPointer = el.style.pointerEvents;
      el.style.pointerEvents = "auto";
      const viewport = view;
      function visiblePoint() {
        for (const line of range.getClientRects()) {
          const x1 = Math.max(0, left, line.left),
            x2 = Math.min(viewport.innerWidth, right, line.right);
          const y1 = Math.max(0, top, line.top),
            y2 = Math.min(viewport.innerHeight, bottom, line.bottom);
          if (x2 <= x1 || y2 <= y1) continue;
          for (let y = y1 + 0.5; y < y2; y++) {
            for (let x = x1 + 0.5; x < x2; x++) {
              const hit = root.elementFromPoint(x, y);
              if (!hit || !el.contains(hit)) continue;
              let px = x,
                py = y,
                frame = viewport.frameElement;
              while (frame) {
                const bounds = frame.getBoundingClientRect();
                px += bounds.left + frame.clientLeft;
                py += bounds.top + frame.clientTop;
                const containingRoot = frame.getRootNode() as
                  | Document
                  | ShadowRoot;
                if (containingRoot.elementFromPoint(px, py) !== frame) break;
                frame = frame.ownerDocument.defaultView?.frameElement ?? null;
              }
              if (!frame) return { x: px + scrollX, y: py + scrollY };
            }
          }
        }
        return null;
      }
      const point = visiblePoint();
      el.style.pointerEvents = originalPointer;
      if (!point) return null;
      const limit =
        parseFloat(style.fontSize) >=
        (Number(style.fontWeight) >= 700 ? 18.667 : 24)
          ? 3
          : 4.5;
      const original = el.getAttribute("style");
      restore.push(() =>
        original === null
          ? el.removeAttribute("style")
          : el.setAttribute("style", original),
      );
      el.style.setProperty(
        svg ? "fill" : "-webkit-text-fill-color",
        "transparent",
      );
      return {
        ink,
        opacity,
        limit,
        label: el.textContent.trim(),
        ...point,
      };
    });
    return {
      probes,
      restore: () => {
        for (const fn of restore.reverse()) fn();
      },
    };
  }, targets);
  try {
    const image = await page.screenshot({ fullPage: true, scale: "css" });
    const samples = await measurement.evaluate(async ({ probes }, encoded) => {
      const img = new Image();
      img.src = `data:image/png;base64,${encoded}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw Error("No contrast measurement canvas");
      ctx.drawImage(img, 0, 0);
      return probes.flatMap((p) =>
        p
          ? [
              {
                ...p,
                bg: [
                  ...ctx.getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1)
                    .data,
                ],
              },
            ]
          : [],
      );
    }, image.toString("base64"));
    return samples.flatMap(({ ink, opacity, limit, bg, label }) => {
      const ratio = contrast(
        ink.slice(0, 3).map((v, i) => v * opacity + bg[i] * (1 - opacity)),
        bg,
      );
      return ratio < limit
        ? [
            `color-contrast: ${label} measures ${ratio.toFixed(2)}:1 (requires ${limit}:1)`,
          ]
        : [];
    });
  } finally {
    await measurement.evaluate((m) => m.restore());
    await measurement.dispose();
  }
}
