import {
  DataLineRegular,
  ImageRegular,
  ListRegular,
  RulerRegular,
  SquareRegular,
  TextTRegular,
} from "@fluentui/react-icons";

const roleIcons: Record<string, typeof ImageRegular> = {
  figure: ImageRegular,
  panel: SquareRegular,
  series: DataLineRegular,
  axis: RulerRegular,
  title: TextTRegular,
  legend: ListRegular,
};

export function elementIcon(role: string) {
  return roleIcons[role] ?? SquareRegular;
}
