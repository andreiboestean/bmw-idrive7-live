export type UiStyle = "glass" | "bmw-pad";

export const DEFAULT_UI_STYLE: UiStyle = "glass";

export function normalizeUiStyle(raw: unknown): UiStyle {
  if (typeof raw === "string") {
    const s = raw.trim().toLowerCase();
    if (s === "bmw-pad" || s === "pad" || s === "ipad" || s === "bmw_pad") {
      return "bmw-pad";
    }
    if (s === "glass" || s === "ios" || s === "default") {
      return "glass";
    }
  }
  return DEFAULT_UI_STYLE;
}
