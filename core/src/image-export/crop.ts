export interface CropBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
function findAlphaBounds(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold = 0,
) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const rowStart = y * width * 4;
    for (let x = 0; x < width; x++) {
      const alpha = pixels[rowStart + 4 * x + 3];
      if (alpha > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}
function applyPadding(
  bounds: CropBounds,
  width: number,
  height: number,
  padding: number,
) {
  const x = Math.max(0, bounds.x - padding);
  const y = Math.max(0, bounds.y - padding);
  const right = Math.min(width, bounds.x + bounds.width + padding);
  const bottom = Math.min(height, bounds.y + bounds.height + padding);
  return {
    x,
    y,
    width: right - x,
    height: bottom - y,
  };
}
export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode image"));
    img.src = src;
  });
}
export function clampCropBounds(
  bounds: CropBounds,
  width: number,
  height: number,
) {
  const x = Math.max(0, Math.min(width, Math.floor(bounds.x)));
  const y = Math.max(0, Math.min(height, Math.floor(bounds.y)));
  const right = Math.max(
    x,
    Math.min(width, Math.floor(bounds.x + bounds.width)),
  );
  const bottom = Math.max(
    y,
    Math.min(height, Math.floor(bounds.y + bounds.height)),
  );
  const w = right - x;
  const h = bottom - y;
  if (w <= 0 || h <= 0) throw new Error("Crop bounds have zero area");
  return {
    x,
    y,
    width: w,
    height: h,
  };
}
export async function contentBounds(
  image: HTMLImageElement,
  options: { padding?: number; alphaThreshold?: number } = {},
) {
  const { padding = 8, alphaThreshold = 0 } = options;
  const img = image;
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const sourceCtx = source.getContext("2d", {
    willReadFrequently: true,
  });
  if (!sourceCtx) throw new Error("Failed to acquire 2D context for crop");
  sourceCtx.drawImage(img, 0, 0);
  const imageData = sourceCtx.getImageData(0, 0, width, height);
  const raw = findAlphaBounds(imageData.data, width, height, alphaThreshold);
  return raw ? applyPadding(raw, width, height, padding) : null;
}
