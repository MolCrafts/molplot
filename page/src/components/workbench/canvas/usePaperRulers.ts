import { useLayoutEffect, useRef, useState } from "react";
export function usePaperRulers() {
  const paperRef = useRef<HTMLDivElement>(null);
  const cursorXRef = useRef<HTMLSpanElement>(null);
  const cursorYRef = useRef<HTMLSpanElement>(null);
  const [paperPx, setPaperPx] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const paper = paperRef.current;
    if (!paper) return;
    const sync = () =>
      setPaperPx({ w: paper.clientWidth, h: paper.clientHeight });
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(paper);
    return () => observer.disconnect();
  }, []);

  const syncRulerCursor = (clientX: number, clientY: number) => {
    const paper = paperRef.current;
    const xHair = cursorXRef.current;
    const yHair = cursorYRef.current;
    if (!paper || !xHair || !yHair) return;
    const rect = paper.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      xHair.hidden = true;
      yHair.hidden = true;
      return;
    }
    const t = (clientX - rect.left) / rect.width;
    const u = (clientY - rect.top) / rect.height;
    const inside = t >= 0 && t <= 1 && u >= 0 && u <= 1;
    xHair.hidden = !inside;
    yHair.hidden = !inside;
    if (!inside) return;
    xHair.style.left = `${t * paper.clientWidth}px`;
    yHair.style.top = `${u * paper.clientHeight}px`;
  };

  function hideCursor() {
    if (cursorXRef.current) cursorXRef.current.hidden = true;
    if (cursorYRef.current) cursorYRef.current.hidden = true;
  }
  return {
    paperRef,
    cursorXRef,
    cursorYRef,
    paperPx,
    syncRulerCursor,
    hideCursor,
  };
}
