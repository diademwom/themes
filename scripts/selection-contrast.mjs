// Purpose: An extra readability check Calomir's contract doesn't make yet: text on selected items.
// Public APIs: selectionContrast(theme) → [{ variant, under, ratio }], SELECTION_MINIMUM
// Notes: Calomir paints selected and active items (nav entries, tabs, pills, list rows) with color.accent-soft as
//        the BACKGROUND and color.text-primary on top (frontend/src/styles.css). Calomir's contrast pairs don't
//        include that pair, so a theme can pass every Calomir check and still have unreadable selections. This
//        measures text-primary on accent-soft, with a translucent accent-soft laid over each surface a selected
//        item sits on (surface for tabs, pills and rows; surface-raised for the header and menus), in every mode.
//        WCAG AA for normal text is 4.5:1.

export const SELECTION_MINIMUM = 4.5;
const UNDER = ["color.surface", "color.surface-raised"];

function channelToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]) {
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

/** Lays `top` (with its alpha) over the opaque gamma-encoded `under`, as a browser composites them. */
function over(top, under) {
  const rgb = top.toSrgb();
  return rgb.map((c, i) => top.alpha * c + (1 - top.alpha) * under[i]);
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function selectionContrast(theme) {
  const results = [];
  for (const variant of theme.variants) {
    const tokens = theme.resolve(variant.input);
    const page = tokens["color.background"].toSrgb();
    for (const underPath of UNDER) {
      const surface = over(tokens[underPath], page);
      const fill = over(tokens["color.accent-soft"], surface);
      const text = over(tokens["color.text-primary"], fill);
      results.push({ variant: variant.id, under: underPath, ratio: ratio(text, fill) });
    }
  }
  return results;
}
