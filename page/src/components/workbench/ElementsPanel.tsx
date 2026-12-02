import {
  makeStyles,
  Tree,
  TreeItem,
  TreeItemLayout,
  type TreeItemValue,
  tokens,
} from "@fluentui/react-components";
import type { Node } from "@molcrafts/molplot/semantic";
import { useEffect, useState } from "react";
import type { HostResult } from "@/lib/host";
import { nodePath, nodeTitle } from "@/lib/scene";
import { elementIcon } from "./element-icon";

const useStyles = makeStyles({
  current: { backgroundColor: tokens.colorSubtleBackgroundSelected },
  title: { overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" },
});
interface BranchProps {
  node: Node;
  selectedId: string | null;
  onSelect: (id: string) => void;
}
function ElementBranch({ node, selectedId, onSelect }: BranchProps) {
  const styles = useStyles();
  const Icon = elementIcon(node.role);
  const branch = node.children.length > 0;
  const title = nodeTitle(node);
  const label =
    title.toLowerCase() === node.role
      ? title
      : `${node.role[0].toUpperCase() + node.role.slice(1)} — ${title}`;
  return (
    <TreeItem
      value={node.id}
      itemType={branch ? "branch" : "leaf"}
      aria-label={label}
      aria-selected={node.id === selectedId}
      onClick={() => onSelect(node.id)}
      onKeyDown={(event) => {
        if (event.key === " " && event.target === event.currentTarget) {
          event.preventDefault();
          onSelect(node.id);
        }
      }}
    >
      <TreeItemLayout
        className={node.id === selectedId ? styles.current : undefined}
        iconBefore={<Icon />}
      >
        <span className={styles.title}>
          {node.role === "title"
            ? "Title"
            : node.role === "axis"
              ? node.label
              : title}
        </span>
      </TreeItemLayout>
      {branch && (
        <Tree>
          {node.children.map((child) => (
            <ElementBranch
              key={child.id}
              node={child}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
        </Tree>
      )}
    </TreeItem>
  );
}
export function ElementsPanel({
  result,
  selectedId,
  onSelect,
}: {
  result: HostResult;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const root = result.scene.root;
  const [open, setOpen] = useState<Iterable<TreeItemValue>>([]);
  useEffect(() => {
    setOpen(
      (prev) =>
        new Set([
          ...prev,
          root.id,
          ...nodePath(root, selectedId ?? "")
            .slice(0, -1)
            .map((n) => n.id),
        ]),
    );
  }, [root, selectedId]);
  return (
    <Tree
      aria-label="Scene"
      openItems={open}
      onOpenChange={(_, data) => {
        if (data.type !== "Click") setOpen(data.openItems);
      }}
    >
      <ElementBranch node={root} selectedId={selectedId} onSelect={onSelect} />
    </Tree>
  );
}
