import errorIcon from "@fluentui/svg-icons/icons/error_circle_20_filled.svg?raw";
import { iconCommand } from "../native-commands";
import { productMarkUrl } from "../product-mark";

function numberField(id: string, label: string, unit = "") {
  return `<div class="field ${id}"><fluent-text-input id="${id}" appearance="underline" inputmode="numeric">${label}${unit ? `<span slot="end" class="unit">${unit}</span>` : ""}</fluent-text-input><span id="${id}-error" role="alert"></span></div>`;
}
export const exportForm = `
<header><img id="product-mark" tabindex="0" src="${productMarkUrl}" width="20" height="20" alt="MolPlot"><fluent-tooltip anchor="product-mark">MolPlot</fluent-tooltip><h2>Export image</h2>${iconCommand("dismiss", "Close", "closeIcon")}</header>
<div class="commands" role="group" aria-label="Crop and preview">
 ${iconCommand("manual", "Manual crop", "crop", true)}
 ${iconCommand("auto", "Auto crop", "autoCropIcon", true)}
 ${iconCommand("reset", "Reset crop and refresh capture", "resetIcon")}
 <output id="size" aria-live="polite"></output>
 <label class="transparent">Transparent <fluent-switch id="alpha" aria-label="Transparent"></fluent-switch></label>
</div>
<div id="preview" aria-label="Export preview">
 <div id="picture" hidden><img id="capture" alt="Image being exported" draggable="false">
 <div id="frame" role="button" hidden tabindex="0" aria-label="Crop frame. Arrow keys move. Alt and arrow keys resize."
 aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight">
 ${["nw", "ne", "sw", "se"].map((corner) => `<span aria-hidden="true" class="handle" data-corner="${corner}"></span>`).join("")}</div></div>
</div>
<div class="fields">
 ${numberField("width", "Width", "px")}${iconCommand("lock", "Lock aspect ratio", "lockIcon", true)}
 ${numberField("height", "Height", "px")}${numberField("dpi", "DPI")}
 <fluent-field class="format-field"><label slot="label">Format</label><fluent-dropdown id="format" slot="input" appearance="transparent"><fluent-listbox>
 ${["PNG", "SVG", "JPEG", "WebP"].map((label) => `<fluent-option value="${label === "JPEG" ? "jpg" : label.toLowerCase()}" ${label === "PNG" ? "selected" : ""}>${label}</fluent-option>`).join("")}
 </fluent-listbox></fluent-dropdown></fluent-field>
 <fluent-text-input id="filename" appearance="underline">File name</fluent-text-input>
</div>
<fluent-message-bar id="failure" hidden role="alert" intent="error" layout="multiline">
  <div class="failure-layout">
    <span class="failure-icon" aria-hidden="true">${errorIcon}</span>
    <span id="failure-message"></span>
    <fluent-accordion>
      <fluent-accordion-item id="details" size="small" marker-position="end">
        <span slot="heading">Details</span>
        <code id="failure-detail"></code>
      </fluent-accordion-item>
    </fluent-accordion>
  </div>
</fluent-message-bar>
<footer><span id="status" role="status"></span><fluent-button id="cancel">Cancel</fluent-button><fluent-button id="download" appearance="primary">Save</fluent-button></footer>`;
