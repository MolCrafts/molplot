import { Image, Tooltip } from "@fluentui/react-components";
import { productMarkUrl } from "../../../../core/src/product-mark";

export function ProductMark() {
  return (
    <Tooltip content="MolPlot" relationship="label">
      <Image
        tabIndex={0}
        src={productMarkUrl}
        width={20}
        height={20}
        alt="MolPlot"
      />
    </Tooltip>
  );
}
