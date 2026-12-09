/**
 * OC Academic theme — text drawn on a theme colour must stay readable (WCAG AA, 4.5:1).
 */
import { describe, it, expect } from "vitest";
import vuetify from "../src/plugins/vuetify.js";

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe("OC Academic theme contrast", () => {
  const colors = vuetify.theme.themes.value.ocAcademic.colors;

  it.each(["primary", "secondary", "surface", "surface-variant", "background", "error"])(
    "text on %s is readable",
    (name) => {
      expect(contrast(colors[name], colors[`on-${name}`])).toBeGreaterThanOrEqual(4.5);
    },
  );
});
