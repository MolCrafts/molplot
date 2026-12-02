import type { Theme } from "@fluentui/tokens";

// Startup errors also render when the Fluent bundles are unavailable.
export function startupNoticeStyles(light: Theme, dark: Theme) {
  const color = (key: keyof Theme) => `light-dark(${light[key]}, ${dark[key]})`;
  return `.molplot-startup-notice {
  display: grid;
  grid-template-columns: auto minmax(0,1fr) auto;
  align-items: first baseline;
  row-gap: ${light.spacingVerticalXS};
  padding: ${light.spacingVerticalXS} ${light.spacingHorizontalM};
  border: ${light.strokeWidthThin} solid ${color("colorStatusDangerBorder1")};
  border-radius: ${light.borderRadiusMedium};
  background: ${color("colorStatusDangerBackground1")};
  color: ${color("colorNeutralForeground1")};
  font: ${light.fontSizeBase300}/${light.lineHeightBase300} ${light.fontFamilyBase};
  overflow-wrap: anywhere;
}
.molplot-startup-notice .status-icon {display:grid;place-items:center;align-self:start;height:${light.spacingVerticalXXXL};margin-inline-end:${light.spacingHorizontalS};color:${color("colorStatusDangerForeground1")}}
.molplot-startup-notice svg {fill:currentColor}
.molplot-startup-notice > .sentence {padding-inline-end:${light.spacingHorizontalM}}
.molplot-startup-notice details {display:contents}
.molplot-startup-notice summary {display:flex;align-items:center;gap:${light.spacingHorizontalS};padding-inline:${light.spacingHorizontalM} ${light.spacingHorizontalMNudge};min-height:32px;cursor:pointer;font:${light.fontWeightRegular} ${light.fontSizeBase200}/${light.lineHeightBase300} ${light.fontFamilyBase}}
.molplot-startup-notice summary svg {transform:rotate(90deg)}
.molplot-startup-notice details[open] summary svg {transform:rotate(-90deg)}
.molplot-startup-notice details:not([open])::details-content {display:none}
.molplot-startup-notice details::details-content {grid-column:2 / -1;min-width:0;max-height:calc(8 * ${light.lineHeightBase200});overflow-y:auto;user-select:text}
.molplot-startup-notice details > span {display:block}
.molplot-startup-notice code {display:block;white-space:pre-wrap;font:${light.fontSizeBase200}/${light.lineHeightBase200} ${light.fontFamilyMonospace}}
`;
}
export function startupNotice(
  message: string,
  content: { explanation: string } | { diagnostic: string },
  icons: { status: string; chevron: string },
) {
  const decorative = (svg: string) =>
    svg.replace("<svg ", '<svg aria-hidden="true" ');
  const escapeText = (text: string) =>
    text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  const body =
    "explanation" in content
      ? `<span>${escapeText(content.explanation)}</span>`
      : `<code>${escapeText(
          content.diagnostic
            .split(/\r\n?|\n/)
            .filter((line) => line.trim())
            .join("\n"),
        )}</code>`;
  return `<section class="molplot-startup-notice" role="alert">
    <span class="status-icon">${decorative(icons.status)}</span>
    <span class="sentence">${escapeText(message)}</span><details><summary>Details${decorative(icons.chevron)}</summary>${body}</details>
  </section>`;
}
