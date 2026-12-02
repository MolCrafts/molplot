import autoCropIcon from "@fluentui/svg-icons/icons/arrow_autofit_content_20_regular.svg?raw";
import resetIcon from "@fluentui/svg-icons/icons/arrow_reset_20_regular.svg?raw";
import crop from "@fluentui/svg-icons/icons/crop_20_regular.svg?raw";
import closeIcon from "@fluentui/svg-icons/icons/dismiss_20_regular.svg?raw";
import lockIcon from "@fluentui/svg-icons/icons/lock_closed_20_regular.svg?raw";

const icons = { crop, autoCropIcon, resetIcon, closeIcon, lockIcon };
export function iconCommand(
  id: string,
  label: string,
  icon: keyof typeof icons,
  toggle = false,
) {
  const tag = toggle ? "fluent-toggle-button" : "fluent-button";
  return `<${tag} appearance="subtle" icon-only id="${id}" aria-label="${label}">${icons[icon]}</${tag}><fluent-tooltip anchor="${id}">${label}</fluent-tooltip>`;
}
