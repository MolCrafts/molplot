import { exportForm } from "./controls";
import "@fluentui/web-components/tooltip/define.js";
import "@fluentui/web-components/toggle-button/define.js";
import "@fluentui/web-components/text-input/define.js";
import "@fluentui/web-components/switch/define.js";
import "@fluentui/web-components/dropdown/define.js";
import "@fluentui/web-components/listbox/define.js";
import "@fluentui/web-components/option/define.js";
import "@fluentui/web-components/dialog/define.js";
import "@fluentui/web-components/message-bar/define.js";
import "@fluentui/web-components/accordion/define.js";
import "@fluentui/web-components/accordion-item/define.js";
import "@fluentui/web-components/field/define.js";
import type {
  AccordionItem,
  Button,
  Dialog,
  Dropdown,
  Switch,
  TextInput,
  ToggleButton,
} from "@fluentui/web-components";
import { light } from "../brand";
import { diagnosticText } from "../diagnostic-text";
import { downloadBlob } from "../download";
import { type CropBounds, contentBounds, loadImage } from "./crop";
import {
  EXPORT_FORMATS,
  encodeImageExport,
  imageExportFormat,
  inscribeAspect,
} from "./encode";

type Format = keyof typeof EXPORT_FORMATS;
interface Options {
  filename: string;
  capture: () => Promise<{ svg: string; surface: string }>;
}
type Picker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;
const styles = `
fluent-dialog::part(dialog){width:min(47.5rem,calc(100vw - 2rem));max-width:none;min-width:min-content}
.form{display:grid;gap:var(--spacingVerticalM);padding:var(--spacingHorizontalXL);font:var(--fontSizeBase300)/var(--lineHeightBase300) var(--fontFamilyBase)}
header,footer,.commands,.transparent{display:flex;align-items:center;gap:var(--spacingHorizontalS)}
h2{font-size:var(--fontSizeBase500);line-height:var(--lineHeightBase500);font-weight:var(--fontWeightSemibold);margin:0 auto 0 0}
.commands{flex-wrap:wrap}.transparent{margin-inline-start:auto}#size,#status{font-size:var(--fontSizeBase200)}
#preview{display:grid;place-items:center}
#picture{position:relative;touch-action:none;width:min(100%,calc(min(40vh,21rem) * var(--capture-aspect)))}
#picture img{width:100%;height:auto;display:block}
#picture.transparent {
  background-image: repeating-conic-gradient(${light.colorNeutralBackground4} 0% 25%, transparent 0% 50%);
  background-size: var(--spacingHorizontalL) var(--spacingHorizontalL);
}
#frame{position:absolute;box-sizing:border-box;border:var(--strokeWidthThick) solid var(--colorCompoundBrandStroke);cursor:move}
.handle{position:absolute;width:24px;height:24px;display:grid;place-items:center;translate:-50% -50%}
.handle::after{content:"";width:6px;height:6px;background:var(--colorNeutralBackground1);border:var(--strokeWidthThin) solid var(--colorCompoundBrandStroke)}
[data-corner^=s]{top:100%}[data-corner$=e]{left:100%}[data-corner=nw],[data-corner=se]{cursor:nwse-resize}[data-corner=ne],[data-corner=sw]{cursor:nesw-resize}
.fields {
  display:grid;
  grid-template-areas:"width lock height dpi format name";
  grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) minmax(0,.8fr) max-content minmax(0,1.8fr);
  gap:var(--spacingVerticalS) var(--spacingHorizontalS);
  align-items:end;
}
.width{grid-area:width}#lock{grid-area:lock}.height{grid-area:height}.dpi{grid-area:dpi}
.format-field{grid-area:format}#filename{grid-area:name;min-width:0}
.field{display:grid;min-width:0}.field fluent-text-input{min-width:0;width:100%}
.unit{font-size:var(--fontSizeBase300);line-height:var(--lineHeightBase300)}
.field fluent-text-input::part(control){text-align:right;font-variant-numeric:tabular-nums}
/* Anchor the error view to the viewport so disclosing a diagnostic never recenters the modal. */
fluent-dialog:has(#failure:not([hidden]))::part(dialog){
  margin-block: min(12dvh,6rem) auto;
  max-height:calc(100dvh - min(12dvh,6rem) - var(--spacingVerticalM));
}
#failure{
  grid-template:"body actions" auto / minmax(0,1fr) 0;
  padding-block:var(--spacingVerticalXS);
}
.failure-layout{
  display:grid;
  grid-template-columns:auto minmax(0,1fr) auto;
  align-items:first baseline;
  gap:var(--spacingVerticalXS) var(--spacingHorizontalS);
  overflow-wrap:anywhere;
}
.failure-icon{display:flex;color:var(--colorPaletteRedForeground1)}
.failure-layout fluent-accordion,#details{display:contents}
#details::part(heading){grid-column:3;grid-row:1}
#details::part(content){grid-column:2 / -1;margin:0;min-width:0}
#failure-detail{
  display:block;
  font:var(--fontSizeBase200)/var(--lineHeightBase200) var(--fontFamilyMonospace);
  white-space:pre-wrap;
  max-block-size:8lh;
  overflow-y:auto;
  user-select:text;
}
.field [role=alert]{color:var(--colorPaletteRedForeground1)}
svg{fill:currentColor}footer{justify-content:flex-end}#status{margin-inline-end:auto}
[hidden]{display:none}
@media(max-width:42rem){
  .form{padding:var(--spacingHorizontalM)}
  .fields{
    grid-template-areas:"width lock height" "dpi format format" "name name name";
    grid-template-columns:minmax(0,1fr) auto minmax(min-content,1fr);
  }
}
@media(max-width:23rem){
  .fields{
    grid-template-areas:"width lock" "height height" "dpi dpi" "format format" "name name";
    grid-template-columns:minmax(0,1fr) auto;
  }
}
`;
function showImageExportDialog(host: HTMLElement, options: Options) {
  const owner = host.ownerDocument;
  const mount = owner.createElement("div");
  const shadow = mount.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${styles}</style><fluent-dialog id="export-dialog" type="modal" aria-label="Export image"><div class="form">${exportForm}</div></fluent-dialog>`;
  host.append(mount);
  const get = <T extends HTMLElement>(id: string) => {
    const element = shadow.getElementById(id);
    if (!element) throw new Error(`Missing export field ${id}`);
    return element as T;
  };
  const modal = get<Dialog>("export-dialog");
  const dialog = modal.dialog;
  const picture = get("picture");
  const frameElement = get("frame");
  const displayImage = get<HTMLImageElement>("capture");
  const width = get<TextInput>("width");
  const height = get<TextInput>("height");
  const dpi = get<TextInput>("dpi");
  const filename = get<TextInput>("filename");
  const format = get<Dropdown>("format");
  format.open = false;
  // Fluent WC 3.2.5 closes its list on Escape without canceling the modal's
  // native Escape default. Let the list consume that key while it is open.
  format.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && format.open) event.preventDefault();
    },
    true,
  );
  const auto = get<ToggleButton>("auto");
  const manual = get<ToggleButton>("manual");
  const reset = get<Button>("reset");
  const cancel = get<Button>("cancel");
  const alpha = get<Switch>("alpha");
  const lock = get<ToggleButton>("lock");
  const dismiss = get<Button>("dismiss");
  const download = get<Button>("download");
  const status = get("status");
  const size = get("size");
  const failure = get("failure");
  const failureDetail = get("failure-detail");
  const details = get<AccordionItem>("details");
  let image: HTMLImageElement | undefined;
  let source: Awaited<ReturnType<Options["capture"]>> | undefined;
  let mode = "none";
  let crop: CropBounds | null = null;
  let transparent = false;
  let aspectLocked = true;
  let aspect = 1;
  let busy = false;
  let saving = false;
  let drag: {
    id: number;
    start: { x: number; y: number };
    original: CropBounds;
    move: boolean;
    initialMode: string;
    initialCrop: CropBounds | null;
  } | null = null;
  dialog.setAttribute("aria-label", "Export image");
  dpi.value = "96";
  filename.value = options.filename;
  displayImage.hidden = true;
  const dimension = (input: TextInput) => Number(input.value);
  const validate = (input: TextInput, announce: boolean) => {
    const limit = input === dpi ? 2400 : 8192;
    const n = dimension(input);
    const valid = Number.isInteger(n) && n >= 1 && n <= limit;
    const error = get(`${input.id}-error`);
    if (announce || valid) {
      const message = valid ? "" : `Enter a whole number from 1 to ${limit}.`;
      error.textContent = message;
      input.setAttribute("aria-invalid", String(!valid));
      input.setAttribute("aria-describedby", error.id);
    }
    return valid;
  };
  const outputFrame = () => {
    const w = image?.naturalWidth ?? 1;
    const h = image?.naturalHeight ?? 1;
    return (
      crop ?? {
        x: 0,
        y: 0,
        width: w,
        height: h,
      }
    );
  };
  function setSize(bounds: CropBounds) {
    width.value = String(Math.min(8192, Math.max(1, Math.round(bounds.width))));
    height.value = String(
      Math.min(8192, Math.max(1, Math.round(bounds.height))),
    );
    aspect = dimension(width) / dimension(height);
  }
  function refresh() {
    const active = Boolean(image) && !busy;
    for (const button of [auto, manual, download]) button.disabled = !active;
    for (const input of [width, height, filename, format])
      input.disabled = busy || !image;
    reset.disabled = busy;
    cancel.disabled = saving;
    dismiss.disabled = saving;
    alpha.disabled = busy || "jpg" === format.value;
    dpi.disabled = !active || "svg" === format.value || "webp" === format.value;
    lock.disabled = !active;
    auto.pressed = mode === "auto";
    manual.pressed = mode === "manual";
    alpha.checked = transparent && format.value !== "jpg";
    lock.pressed = aspectLocked;
    size.textContent =
      image && [width, height].every((input) => validate(input, false))
        ? `${dimension(width)} × ${dimension(height)} px`
        : "";
    picture.hidden = !image;
    picture.style.backgroundColor = source?.surface ?? "";
    picture.classList.toggle("transparent", alpha.checked);
    frameElement.hidden = !image || !crop;
    if (!image) return;
    const bounds = outputFrame();
    frameElement.style.left = `${(100 * bounds.x) / image.naturalWidth}%`;
    frameElement.style.top = `${(100 * bounds.y) / image.naturalHeight}%`;
    frameElement.style.width = `${(100 * bounds.width) / image.naturalWidth}%`;
    frameElement.style.height = `${(100 * bounds.height) / image.naturalHeight}%`;
  }
  async function autoCrop() {
    if (!image) return;
    crop = await contentBounds(image, {
      padding: 8,
    });
    mode = crop ? "auto" : "none";
    if (crop) setSize(crop);
    else status.textContent = "No visible pixels to crop";
  }
  async function run(
    task: () => void | Promise<void>,
    message: string,
    failureMessage: string,
  ) {
    if (busy) return;
    busy = true;
    failure.hidden = true;
    details.expanded = false;
    status.textContent = message;
    refresh();
    try {
      await task();
      if (status.textContent === message) status.textContent = "";
    } catch (error) {
      status.textContent = "";
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        get("failure-message").textContent = failureMessage;
        failureDetail.textContent = diagnosticText(
          error instanceof Error ? error.message : String(error),
        );
        failure.hidden = false;
      }
    } finally {
      busy = false;
      if (dialog.open) refresh();
    }
  }
  function clearCrop() {
    if (!image) return;
    mode = "none";
    crop = null;
    status.textContent = "";
    setSize({
      x: 0,
      y: 0,
      width: image.naturalWidth,
      height: image.naturalHeight,
    });
    refresh();
  }
  async function capture() {
    const next = await options.capture();
    if (!dialog.open) return;
    const nextUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(next.svg)}`;
    const decoded = await loadImage(nextUrl);
    if (!dialog.open) return;
    image = decoded;
    picture.style.setProperty(
      "--capture-aspect",
      String(decoded.naturalWidth / decoded.naturalHeight),
    );
    source = next;
    displayImage.src = nextUrl;
    displayImage.hidden = false;
    format.value = imageExportFormat(filename.value) ?? "png";
    mode = "none";
    crop = null;
    const w = decoded.naturalWidth;
    const h = decoded.naturalHeight;
    setSize({
      x: 0,
      y: 0,
      width: w,
      height: h,
    });
  }

  auto.onclick = () => {
    if ("auto" === mode) clearCrop();
    else void run(autoCrop, "Cropping…", `Could not crop ${filename.value}.`);
  };
  const capturePreview = () =>
    void run(capture, "Capturing…", `Could not capture ${options.filename}.`);
  reset.onclick = capturePreview;
  manual.onclick = () => {
    if (!image) return;
    const w = image.naturalWidth;
    const h = image.naturalHeight;
    if ("manual" !== mode) {
      mode = "manual";
      crop = {
        ...inscribeAspect(
          0.8 * w,
          0.8 * h,
          dimension(width) / dimension(height),
        ),
      };
      crop.x += 0.1 * w;
      crop.y += 0.1 * h;
      setSize(crop);
    }
    refresh();
    frameElement.focus();
  };
  alpha.onchange = () => {
    transparent = alpha.checked;
    refresh();
  };
  lock.onclick = () => {
    aspect = dimension(width) / dimension(height);
    aspectLocked = !aspectLocked;
    refresh();
  };
  for (const [input, other] of [
    [width, height],
    [height, width],
  ]) {
    input.oninput = () => {
      if (aspectLocked && validate(input, false)) {
        const next = dimension(input) * (input === width ? 1 / aspect : aspect);
        other.value = String(Math.min(8192, Math.max(1, Math.round(next))));
      }
      refresh();
    };
  }
  dpi.oninput = () => validate(dpi, false);

  format.onchange = () => {
    const stem = filename.value.replace(/\.[^./\\]+$/, "") || "image";
    filename.value = `${stem}.${format.value}`;
    refresh();
  };
  filename.oninput = () => {
    const matched = imageExportFormat(filename.value);
    if (matched) format.value = matched;
    refresh();
  };
  function pointerPoint(event: PointerEvent) {
    const box = picture.getBoundingClientRect();
    return {
      x: Math.min(
        image?.naturalWidth ?? 0,
        Math.max(
          0,
          ((event.clientX - box.left) / box.width) * (image?.naturalWidth ?? 0),
        ),
      ),
      y: Math.min(
        image?.naturalHeight ?? 0,
        Math.max(
          0,
          ((event.clientY - box.top) / box.height) *
            (image?.naturalHeight ?? 0),
        ),
      ),
    };
  }
  picture.onpointerdown = (event) => {
    if (!image || busy || 0 !== event.button || drag) return;
    event.preventDefault();
    const start = pointerPoint(event);
    const bounds = outputFrame();
    const corner =
      event.target instanceof HTMLElement
        ? event.target.dataset.corner
        : undefined;
    if (corner) {
      start.x = bounds.x + (corner.endsWith("w") ? bounds.width : 0);
      start.y = bounds.y + (corner.startsWith("n") ? bounds.height : 0);
    }
    const move =
      !corner &&
      !frameElement.hidden &&
      start.x >= bounds.x &&
      start.x <= bounds.x + bounds.width &&
      start.y >= bounds.y &&
      start.y <= bounds.y + bounds.height;
    drag = {
      id: event.pointerId,
      start,
      original: bounds,
      move,
      initialMode: mode,
      initialCrop: crop,
    };
    picture.setPointerCapture(event.pointerId);
  };
  picture.onpointermove = (event) => {
    if (!image || !drag || drag.id !== event.pointerId) return;
    const point = pointerPoint(event);
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    if (Math.hypot(dx, dy) < 1 && "manual" !== mode) return;
    const bounds = drag.original;
    mode = "manual";
    crop = drag.move
      ? {
          ...bounds,
          x: Math.min(
            image.naturalWidth - bounds.width,
            Math.max(0, bounds.x + dx),
          ),
          y: Math.min(
            image.naturalHeight - bounds.height,
            Math.max(0, bounds.y + dy),
          ),
        }
      : {
          x: Math.min(drag.start.x, point.x),
          y: Math.min(drag.start.y, point.y),
          width: Math.abs(dx),
          height: Math.abs(dy),
        };
    refresh();
  };
  function finishDrag(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    if (
      "pointercancel" === event.type ||
      !crop ||
      crop.width < 1 ||
      crop.height < 1
    ) {
      mode = drag.initialMode;
      crop = drag.initialCrop;
    } else if (!drag.move) setSize(crop);
    drag = null;
    refresh();
  }
  picture.onpointerup = finishDrag;
  picture.onpointercancel = finishDrag;
  frameElement.onkeydown = (event) => {
    const deltas: Record<string, number[]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const delta = deltas[event.key];
    if (!image || !delta || busy) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const [dx, dy] = delta.map((d) => d * step);
    const bounds = outputFrame();
    if (event.altKey) {
      bounds.width = Math.min(
        image.naturalWidth - bounds.x,
        Math.max(1, bounds.width + dx),
      );
      bounds.height = Math.min(
        image.naturalHeight - bounds.y,
        Math.max(1, bounds.height + dy),
      );
      setSize(bounds);
    } else {
      bounds.x = Math.min(
        image.naturalWidth - bounds.width,
        Math.max(0, bounds.x + dx),
      );
      bounds.y = Math.min(
        image.naturalHeight - bounds.height,
        Math.max(0, bounds.y + dy),
      );
    }
    crop = bounds;
    mode = "manual";
    refresh();
  };
  download.onclick = () => {
    const snapshot = source;
    const decoded = image;
    if (!snapshot || !decoded || busy) return;
    const invalid = [width, height, dpi].filter(
      (input) => !input.disabled && !validate(input, true),
    );
    if (invalid.length) {
      invalid[0].focus();
      return;
    }
    const chosen = format.value as Format;
    const name = filename.value.trim();
    const stem = name.replace(/\.[^./\\]+$/, "") || "image";
    const named =
      imageExportFormat(name) === chosen ? name : `${stem}.${chosen}`;
    const bounds = outputFrame();
    const settings = {
      width: dimension(width),
      height: dimension(height),
      transparent,
      dpi: dpi.disabled ? 96 : dimension(dpi),
    };
    const encode = (selectedName: string) => {
      const requested = imageExportFormat(selectedName);
      return encodeImageExport(snapshot.svg, decoded, bounds, {
        surface: snapshot.surface,
        ...settings,
        format: requested ?? chosen,
      });
    };
    saving = true;
    run(
      async () => {
        const picker = (window as Window & { showSaveFilePicker?: Picker })
          .showSaveFilePicker;
        if (picker) {
          const handle = await picker.call(window, {
            suggestedName: named,
            types: [
              {
                description: `${chosen.toUpperCase()} image`,
                accept: { [EXPORT_FORMATS[chosen]]: [`.${chosen}`] },
              },
            ],
          });
          const blob = await encode(handle.name);
          const stream = await handle.createWritable();
          await stream.write(blob);
          await stream.close();
        } else downloadBlob(await encode(named), named);
        status.textContent = "Image saved";
      },
      "Saving…",
      `Could not save ${named}.`,
    ).finally(() => {
      saving = false;
      if (dialog.open) refresh();
    });
  };
  dismiss.onclick = cancel.onclick = () => modal.hide();
  dialog.addEventListener(
    "cancel",
    (event) => {
      if (saving) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  dialog.addEventListener(
    "close",
    () => {
      displayImage.removeAttribute("src");
      image = void 0;
      source = void 0;
      mount.remove();
    },
    {
      once: true,
    },
  );
  modal.addEventListener("toggle", capturePreview, {
    once: true,
  });
  modal.show();
  return dialog;
}

export { showImageExportDialog };
