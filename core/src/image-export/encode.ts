import { type CropBounds, clampCropBounds } from "./crop";

const EXPORT_FORMATS = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};
type Format = keyof typeof EXPORT_FORMATS;
function imageExportFormat(filename: string): Format | undefined {
  const extension = filename.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  if ("jpeg" === extension) return "jpg";
  if (
    "png" === extension ||
    "jpg" === extension ||
    "webp" === extension ||
    "svg" === extension
  )
    return extension;
}
function inscribeAspect(viewW: number, viewH: number, targetAspect: number) {
  if (!(targetAspect > 0) || !Number.isFinite(targetAspect))
    return {
      x: 0,
      y: 0,
      width: viewW,
      height: viewH,
    };
  const viewAspect = viewW / viewH;
  if (targetAspect >= viewAspect) {
    const w = viewW;
    const h = w / targetAspect;
    return {
      x: 0,
      y: (viewH - h) / 2,
      width: w,
      height: h,
    };
  }
  const h = viewH;
  const w = h * targetAspect;
  return {
    x: (viewW - w) / 2,
    y: 0,
    width: w,
    height: h,
  };
}
function vectorImageExport(
  markup: string,
  frame: CropBounds,
  width: number,
  height: number,
  transparent: boolean,
  surface: string,
) {
  const { x, y, width: cropWidth, height: cropHeight } = frame;
  const paper = transparent
    ? ""
    : `<rect x="${x}" y="${y}" width="${cropWidth}" height="${cropHeight}" fill="${surface}"/>`;
  return new Blob(
    [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${cropWidth} ${cropHeight}" preserveAspectRatio="none">${paper}${markup}</svg>`,
    ],
    {
      type: EXPORT_FORMATS.svg,
    },
  );
}
async function encodeImageExport(
  markup: string,
  image: HTMLImageElement,
  bounds: CropBounds,
  settings: {
    width: number;
    height: number;
    format: Format;
    transparent: boolean;
    surface: string;
    dpi: number;
  },
) {
  const { width, height, format, transparent, dpi, surface } = settings;
  const mime = EXPORT_FORMATS[format];
  const frame = clampCropBounds(
    bounds,
    image.naturalWidth,
    image.naturalHeight,
  );
  if ("svg" === format) {
    return vectorImageExport(
      markup,
      frame,
      width,
      height,
      transparent,
      surface,
    );
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable for image export");
  if (!transparent || "jpg" === format) {
    ctx.fillStyle = surface;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(
    image,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    0,
    0,
    width,
    height,
  );
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (value) => {
        if (value?.type === mime) resolve(value);
        else
          reject(
            new Error(`Image encoding failed for ${format.toUpperCase()}`),
          );
      },
      mime,
      0.92,
    );
  });
  return embedDpi(blob, mime, dpi);
}
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = 1 & c ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++)
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (0xffffffff ^ c) >>> 0;
}
function embedPngDpi(png: Uint8Array<ArrayBuffer>, dpi: number) {
  const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) if (png[i] !== SIG[i]) return png;
  const ppm = Math.round(39.3701 * dpi);
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk[4] = 0x70;
  chunk[5] = 0x48;
  chunk[6] = 0x59;
  chunk[7] = 0x73;
  view.setUint32(8, ppm);
  view.setUint32(12, ppm);
  chunk[16] = 1;
  view.setUint32(17, crc32(chunk.subarray(4, 17)));
  const insertPos = 33;
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, insertPos), 0);
  out.set(chunk, insertPos);
  out.set(png.subarray(insertPos), insertPos + chunk.length);
  return out;
}
function embedJpegDpi(jpeg: Uint8Array<ArrayBuffer>, dpi: number) {
  if (jpeg.length < 20 || 0xff !== jpeg[0] || 0xd8 !== jpeg[1]) return jpeg;
  for (let i = 2; i + 18 < jpeg.length; i++)
    if (
      0xff === jpeg[i] &&
      0xe0 === jpeg[i + 1] &&
      0x4a === jpeg[i + 4] &&
      0x46 === jpeg[i + 5] &&
      0x49 === jpeg[i + 6] &&
      0x46 === jpeg[i + 7] &&
      0x00 === jpeg[i + 8]
    ) {
      const out = new Uint8Array(jpeg);
      out[i + 11] = 1;
      out[i + 12] = (dpi >> 8) & 0xff;
      out[i + 13] = 0xff & dpi;
      out[i + 14] = (dpi >> 8) & 0xff;
      out[i + 15] = 0xff & dpi;
      return out;
    }
  return jpeg;
}
async function embedDpi(blob: Blob, mime: string, dpi: number) {
  if (!(dpi > 0) || !Number.isFinite(dpi)) return blob;
  if (96 === Math.round(dpi)) return blob;
  const buf = new Uint8Array(await blob.arrayBuffer());
  if ("image/png" === mime)
    return new Blob([embedPngDpi(buf, dpi)], {
      type: mime,
    });
  if ("image/jpeg" === mime)
    return new Blob([embedJpegDpi(buf, dpi)], {
      type: mime,
    });
  return blob;
}

export { EXPORT_FORMATS, encodeImageExport, imageExportFormat, inscribeAspect };
