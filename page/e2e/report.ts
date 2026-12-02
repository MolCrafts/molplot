import { join } from "node:path";
import type { Page } from "@playwright/test";
import { root } from "./runtime";
export async function openReport(
  page: Page,
  spec: object | string,
  attrs: string,
) {
  await page.context().route("**/bundle/**", (route) =>
    route.fulfill({
      path: join(
        root,
        "docs/assets/molplot",
        new URL(route.request().url()).pathname.slice("/bundle/".length),
      ),
    }),
  );
  await page.route("**/preview", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><title>Chart report</title><style>:root{color-scheme:light dark}molplot-chart{height:320px}</style><molplot-chart ${attrs}><script type="application/json">${typeof spec === "string" ? spec : JSON.stringify(spec)}</script></molplot-chart><script type="module" src="/bundle/elements.js"></script></html>`,
    }),
  );
  await page.goto("/preview");
}
