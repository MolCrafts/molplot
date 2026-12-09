import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usesDrawers } from "@/lib/layout";

/** Choose drawers from the available workbench width and pointer type. */
export function useIsNarrow() {
  const ref = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);
  const [query] = useState(() => window.matchMedia("(pointer: coarse)"));
  const [coarse, setCoarse] = useState(query.matches);
  useEffect(() => {
    const update = () => setCoarse(query.matches);
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, [query]);
  useLayoutEffect(() => {
    const shell = ref.current;
    if (!shell) return;
    setWidth(shell.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(shell);
    return () => observer.disconnect();
  }, []);
  return [ref, usesDrawers(width, coarse), width] as const;
}
