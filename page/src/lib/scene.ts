import type {
  BBox,
  ComponentName,
  EditState,
  Node,
  Role,
} from "@molcrafts/molplot/semantic";
import type { HostResult } from "./host";

export function walk(node: Node): Node[] {
  return [node, ...node.children.flatMap(walk)];
}

export function findNode(root: Node, id: string): Node | undefined {
  if (root.id === id) return root;
  for (const child of root.children) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return undefined;
}

/** Root-to-leaf path that includes `id`. Empty if the id is missing. */
export function nodePath(root: Node, id: string): Node[] {
  const path: Node[] = [];
  const visit = (node: Node): boolean => {
    path.push(node);
    if (node.id === id) return true;
    for (const child of node.children) {
      if (visit(child)) return true;
    }
    path.pop();
    return false;
  };
  return visit(root) ? path : [];
}

export function findByRole(root: Node, role: Role): Node[] {
  return walk(root).filter((node) => node.role === role);
}

export function bboxOf(node: Node): BBox | undefined {
  return node.components.geometry?.bbox;
}

export function canMove(node: Node): boolean {
  return editState(node, "geometry", "bbox") === "editable";
}

export function editState(
  node: Node,
  component: ComponentName,
  property: string,
): EditState | undefined {
  return node.editability[component]?.[property];
}

export function nodeTitle(node: Node): string {
  return node.components.text?.content || node.label || node.id;
}

export function defaultSelection(root: Node): string {
  const series = findByRole(root, "series");
  if (series[0]) return series[0].id;
  const legend = findByRole(root, "legend");
  if (legend[0]) return legend[0].id;
  return root.id;
}

export function scriptStem(script: string | null): string {
  if (!script) return "figure";
  return script.replace(/^.*[/\\]/, "").replace(/\.py$/i, "");
}

export function nodeDpi(result: HostResult, nodeId: string): number {
  if (result.scene.engineId === "vega") return 96; // Vega lengths are CSS pixels.
  for (const ancestor of nodePath(result.scene.root, nodeId).reverse()) {
    const dpi = result.figureDpi?.[ancestor.id];
    if (dpi !== undefined) return dpi;
  }
  throw new Error(`Missing figure DPI for artist ${nodeId}`);
}
