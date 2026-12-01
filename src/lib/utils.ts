import { createCn } from "cn/config";

/**
 * Class-name merger for this project.
 *
 * The design-system tokens (text-title-md, p-gutter-md, font-display, ...) are
 * custom theme values. Without registering them, class merging treats
 * `text-title-md` as a colour and silently drops it when `text-foreground`
 * follows, so the tokens are declared here as font sizes, spacing and families.
 */
export const cn = createCn({
  extend: {
    theme: {
      text: [
        "display-lg",
        "display-lg-mobile",
        "headline-lg",
        "headline-md",
        "title-lg",
        "title-md",
        "body-lg",
        "body-md",
        "label-lg",
        "label-md",
        "mono-md",
      ],
      spacing: ["gutter-xs", "gutter-sm", "gutter-md", "gutter-lg", "gutter-xl", "section", "page-margin"],
      font: ["display", "headline", "title", "body", "label", "mono"],
    },
  },
});
