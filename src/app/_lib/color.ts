const HEX_COLOR_RE = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COMMA_RE =
  /^rgba?\(\s*(?:[\d.]+%?\s*,\s*){2}[\d.]+%?(?:\s*,\s*[\d.]+%?)?\s*\)$/i;
const RGB_SPACE_RE =
  /^rgba?\(\s*(?:[\d.]+%?\s+){2}[\d.]+%?(?:\s*\/\s*[\d.]+%?)?\s*\)$/i;
const HSL_COMMA_RE =
  /^hsla?\(\s*-?[\d.]+(?:deg|rad|grad|turn)?\s*,\s*[\d.]+%\s*,\s*[\d.]+%(?:\s*,\s*[\d.]+%?)?\s*\)$/i;
const HSL_SPACE_RE =
  /^hsla?\(\s*-?[\d.]+(?:deg|rad|grad|turn)?\s+[\d.]+%\s+[\d.]+%(?:\s*\/\s*[\d.]+%?)?\s*\)$/i;
const HWB_RE =
  /^hwb\(\s*-?[\d.]+(?:deg|rad|grad|turn)?\s+[\d.]+%\s+[\d.]+%(?:\s*\/\s*[\d.]+%?)?\s*\)$/i;
const LCH_RE =
  /^(?:ok)?lch\(\s*[\d.]+%?\s+[\d.]+%?\s+-?[\d.]+(?:deg|rad|grad|turn)?(?:\s*\/\s*[\d.]+%?)?\s*\)$/i;
const LAB_RE =
  /^(?:ok)?lab\(\s*[\d.]+%?\s+-?[\d.]+%?\s+-?[\d.]+%?(?:\s*\/\s*[\d.]+%?)?\s*\)$/i;
const COLOR_FN_RE =
  /^color\(\s*(?:srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz|xyz-d50|xyz-d65)(?:\s+-?[\d.]+%?){3}(?:\s*\/\s*[\d.]+%?)?\s*\)$/i;
const COLOR_MIX_RE =
  /^color-mix\(\s*in\s+[a-z0-9\s-]+,\s*[a-z0-9\s.#%-]+,\s*[a-z0-9\s.#%-]+\)$/i;
const CSS_COLOR_VAR_RE = /^var\(\s*--color-[a-z0-9-]+\s*\)$/i;
const CSS_COLOR_TOKEN_RE = /^--color-[a-z0-9-]+$/i;

/**
 * Returns a safe CSS background-color value when `raw` is a recognizable CSS
 * color notation (hex, rgb/rgba, hsl/hsla, hwb, oklch/oklab, lch/lab, color(),
 * color-mix(), or a `--color-*` design token), otherwise `null`.
 */
export function resolveCssColorSwatch(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 96) return null;

  if (CSS_COLOR_TOKEN_RE.test(trimmed)) {
    return `var(${trimmed})`;
  }

  if (
    HEX_COLOR_RE.test(trimmed) ||
    RGB_COMMA_RE.test(trimmed) ||
    RGB_SPACE_RE.test(trimmed) ||
    HSL_COMMA_RE.test(trimmed) ||
    HSL_SPACE_RE.test(trimmed) ||
    HWB_RE.test(trimmed) ||
    LCH_RE.test(trimmed) ||
    LAB_RE.test(trimmed) ||
    COLOR_FN_RE.test(trimmed) ||
    COLOR_MIX_RE.test(trimmed) ||
    CSS_COLOR_VAR_RE.test(trimmed)
  ) {
    return trimmed;
  }

  return null;
}
