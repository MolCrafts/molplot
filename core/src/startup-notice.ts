import type { Theme } from "@fluentui/tokens";

// Startup errors also render when the Fluent bundles are unavailable.
export function startupNoticeStyles(light: Theme, dark: Theme) {
  const color = (key: keyof Theme) => `light-dark(${light[key]}, ${dark[key]})`;
  return `.molplot-startup-notice {
  display: grid;
  grid-template-columns: auto minmax(0,1fr) auto;
  align-items: first baseline;
  gap: ${light.spacingVerticalXS} ${light.spacingHorizontalS};
  padding: ${light.spacingVerticalXS} ${light.spacingHorizontalM};
  border: ${light.strokeWidthThin} solid ${color("colorPaletteRedBorder1")};
  border-radius: ${light.borderRadiusMedium};
  background: ${color("colorPaletteRedBackground1")};
  color: ${color("colorNeutralForeground1")};
  font: ${light.fontSizeBase300}/${light.lineHeightBase300} ${light.fontFamilyBase};
  overflow-wrap: anywhere;
}
.molplot-startup-notice > svg {color:${color("colorPaletteRedForeground1")}}
.molplot-startup-notice details {display:contents}
.molplot-startup-notice summary {display:flex;align-items:center;gap:${light.spacingHorizontalXS};padding-inline:${light.spacingHorizontalS};min-height:32px;cursor:pointer;font-size:${light.fontSizeBase200}}
.molplot-startup-notice summary svg {width:12px;height:12px}
.molplot-startup-notice details[open] summary svg {transform:rotate(90deg)}
.molplot-startup-notice details:not([open])::details-content {display:none}
.molplot-startup-notice details::details-content {grid-column:2 / -1;min-width:0;max-height:calc(8 * ${light.lineHeightBase200});overflow-y:auto;user-select:text}
.molplot-startup-notice details > span {display:block}
.molplot-startup-notice code {display:block;white-space:pre-wrap;font:${light.fontSizeBase200}/${light.lineHeightBase200} ${light.fontFamilyMonospace}}
`;
}
export function startupNotice(
  message: string,
  content: { explanation: string } | { diagnostic: string },
) {
  const escapeText = (text: string) =>
    text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  return `<section class="molplot-startup-notice" role="alert">
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-.75 3h1.5v5h-1.5zm0 6.5h1.5V12h-1.5z"/></svg>
    <span>${escapeText(message)}</span><details><summary>Details<svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="m6 3 5 5-5 5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>${"explanation" in content ? `<span>${escapeText(content.explanation)}</span>` : `<code>${escapeText(content.diagnostic)}</code>`}</details>
  </section>`;
}
