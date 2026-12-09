import type { StyleState } from "@/lib/host";
import { AxesSettings } from "./AxesSettings";
import { FigureSettings } from "./FigureSettings";
import { FontSettings } from "./FontSettings";
import { GridSettings } from "./GridSettings";
import { ImageSettings } from "./ImageSettings";
import { LegendSettings } from "./LegendSettings";
import { LinesSettings } from "./LinesSettings";
import type { RcSectionProps } from "./RcSectionProps";
import { SaveSettings } from "./SaveSettings";
import { TextSettings } from "./TextSettings";
import { TicksSettings } from "./TicksSettings";

export function CustomRcForm({
  latex,
  ...props
}: RcSectionProps & Pick<StyleState, "latex">) {
  return (
    <>
      <FigureSettings {...props} />
      <FontSettings {...props} />
      <TextSettings {...props} latex={latex} />
      <AxesSettings {...props} />
      <LinesSettings {...props} />
      <TicksSettings {...props} />
      <GridSettings {...props} />
      <LegendSettings {...props} />
      <ImageSettings {...props} />
      <SaveSettings {...props} />
    </>
  );
}
