/**
 * Container width (px) below which inline rails become edge drawers.
 * Measured on the shell, not the viewport — embeds are often narrower.
 */
const INLINE_PANEL_BREAKPOINT = 1280;

/** Coarse-pointer hosts need more canvas; drawers kick in earlier. */
const COARSE_POINTER_INLINE_PANEL_BREAKPOINT = 1580;

export function usesDrawers(width: number, coarse: boolean) {
  return (
    width > 0 &&
    width <
      (coarse
        ? COARSE_POINTER_INLINE_PANEL_BREAKPOINT
        : INLINE_PANEL_BREAKPOINT)
  );
}
