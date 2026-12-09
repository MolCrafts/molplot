import type { CustomRc } from "@/lib/host";

export interface RcSectionProps {
  rc: CustomRc;
  disabled: boolean;
  onCommit: (patch: Partial<CustomRc>) => Promise<boolean>;
}
