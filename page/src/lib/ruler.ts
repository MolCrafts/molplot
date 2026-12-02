interface RulerTick {
  mm: number;
  major: boolean;
  label: boolean;
}

/** Choose a 1/2/5 division in millimetres with room for its longest label. */
export function rulerTicks(lengthMm: number, lengthPx: number): RulerTick[] {
  if (!(lengthMm > 0 && lengthPx > 0) || !Number.isFinite(lengthMm)) return [];
  const labelWidth = String(Math.floor(lengthMm)).length * 8;
  const minStep = Math.max(5, ((labelWidth + 8) * lengthMm) / lengthPx);
  const power = 10 ** Math.floor(Math.log10(minStep));
  const step = ([1, 2, 5, 10].find((n) => n * power >= minStep) ?? 10) * power;
  const minor = Math.max(1, step / 5);
  const ticks: RulerTick[] = [];
  for (let mm = 0; mm <= lengthMm; mm += minor) {
    const major = mm % step === 0;
    const pos = mmToPx(mm, lengthMm, lengthPx);
    const halfWidth = String(mm).length * 4;
    ticks.push({
      mm,
      major,
      label: major && mm > 0 && pos >= halfWidth && pos + halfWidth <= lengthPx,
    });
  }
  return ticks;
}

export function mmToPx(mm: number, lengthMm: number, lengthPx: number): number {
  if (lengthMm <= 0) return 0;
  return (mm / lengthMm) * lengthPx;
}
