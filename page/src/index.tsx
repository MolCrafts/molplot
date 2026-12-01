import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { remoteFigure } from "../../core/src/figure_bridge";
import type { VegaFigureSession } from "../../core/src/figure_session";
import { App } from "./App";
import "@molcrafts/ui/styles.css";
import "@/styles/tailwind.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("MolPlot workbench needs #root");
}

const app = createRoot(root);
function mount(initialFigure?: VegaFigureSession) {
  app.render(
    <StrictMode>
      <App initialFigure={initialFigure} />
    </StrictMode>,
  );
}

if (
  window.parent !== window &&
  new URLSearchParams(location.search).has("embed")
) {
  function receive(event: MessageEvent) {
    if (
      event.source !== window.parent ||
      event.data?.type !== "molplot:connect" ||
      !event.ports[0]
    )
      return;
    window.removeEventListener("message", receive);
    mount(remoteFigure(event.ports[0], event.data.result));
  }
  window.addEventListener("message", receive);
} else mount();
