import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../..", import.meta.url));
const localPython = [
  path.join(root, "python", ".venv", "bin", "python"),
  path.join(root, ".venv", "bin", "python"),
].find(existsSync);
export const python = process.env.MOLPLOT_PYTHON ?? localPython ?? "python3";
export const port = Number(process.env.MOLPLOT_PORT ?? 18877);
