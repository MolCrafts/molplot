import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

const initial = { x: 0, y: 0, scale: 1 };
export function useCanvasNavigation() {
  const [pan, setPan] = useState(initial);
  const space = useRef(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const release = useCallback(() => {
    space.current = false;
    drag.current = null;
  }, []);
  useEffect(() => {
    window.addEventListener("blur", release);
    return () => window.removeEventListener("blur", release);
  }, [release]);
  function zoom(factor: number) {
    setPan((p) => ({
      ...p,
      scale: Math.min(4, Math.max(0.4, p.scale * factor)),
    }));
  }
  function panBy(x: number, y: number) {
    setPan((p) => ({ ...p, x: p.x + x, y: p.y + y }));
  }
  function fit() {
    setPan(initial);
  }
  const commands = [
    {
      label: "Pan left",
      key: "ArrowLeft",
      hint: "←",
      run: () => panBy(-24, 0),
    },
    {
      label: "Pan right",
      key: "ArrowRight",
      hint: "→",
      run: () => panBy(24, 0),
    },
    { label: "Pan up", key: "ArrowUp", hint: "↑", run: () => panBy(0, -24) },
    { label: "Pan down", key: "ArrowDown", hint: "↓", run: () => panBy(0, 24) },
    { label: "Zoom in", key: "+", hint: "+", run: () => zoom(1.08) },
    { label: "Zoom out", key: "-", hint: "−", run: () => zoom(0.92) },
    { label: "Fit canvas", key: "f", hint: "F", run: fit },
  ];
  function keyDown(event: KeyboardEvent, deselect: () => void) {
    if (event.target !== event.currentTarget) return;
    const command = commands.find(
      (c) => c.key === (event.key === "=" ? "+" : event.key),
    );
    if (command) command.run();
    else if (event.key === "Escape") deselect();
    else if (event.key === " ") space.current = true;
    else return;
    event.preventDefault();
  }
  function start(event: PointerEvent<HTMLElement>) {
    if (!space.current && event.button !== 1) return false;
    drag.current = { x: event.clientX - pan.x, y: event.clientY - pan.y };
    event.currentTarget.setPointerCapture(event.pointerId);
    return true;
  }
  function move(event: PointerEvent) {
    if (!drag.current) return false;
    const x = event.clientX - drag.current.x,
      y = event.clientY - drag.current.y;
    setPan((p) => ({ ...p, x, y }));
    return true;
  }
  return {
    pan,
    zoom,
    keyDown,
    start,
    move,
    release,
    keyUp(event: KeyboardEvent) {
      if (event.key === " ") space.current = false;
    },
    end() {
      drag.current = null;
    },
    fit,
    commands,
  };
}
