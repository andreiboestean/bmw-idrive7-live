export interface VehicleLook {
  plate: string;
  plateCountry: string;
  color: string;
  wheels: string;
}

export interface BmwColorOption {
  id: string;
  code: string;
  swatch: string;
  swatch2: string;
  name: { ro: string; ru: string; en: string };
  /** Recoloring recipe applied strictly inside /x5-body-mask.png */
  mode: "native" | "light" | "dark" | "tint";
  filter?: string;
  tintHex?: string;
  tintAlpha?: number;
  softHex?: string;
  softAlpha?: number;
}

export interface BmwWheelOption {
  id: string;
  style: string;
  size: string;
  name: { ro: string; ru: string; en: string };
  finish: "bicolor" | "black" | "silver" | "cerium";
  /** Transparent 1100x551 studio wheel overlay PNG aligned to /x5-hero.png (null = native 741M on base image) */
  overlayUrl: string | null;
  /** Real BMW OEM wheel circular studio thumbnail for the Settings selector */
  thumbUrl: string;
}

export const BMW_COLORS: BmwColorOption[] = [
  {
    id: "sophisto_grey",
    code: "A90",
    swatch: "#3E454E",
    swatch2: "#242A32",
    name: { ro: "Sophisto Grey", ru: "Sophisto Grey (серый)", en: "Sophisto Grey" },
    mode: "native",
  },
  {
    id: "black_sapphire",
    code: "475",
    swatch: "#16191F",
    swatch2: "#050608",
    name: { ro: "Black Sapphire", ru: "Black Sapphire (чёрный)", en: "Black Sapphire" },
    mode: "dark",
    filter: "brightness(0.56) contrast(1.24) saturate(0.4)",
  },
  {
    id: "carbon_black",
    code: "416",
    swatch: "#131C2D",
    swatch2: "#060A14",
    name: { ro: "Carbon Black", ru: "Carbon Black (тёмно-синий)", en: "Carbon Black" },
    mode: "tint",
    filter: "brightness(0.68) contrast(1.18) saturate(0.75)",
    tintHex: "#122B5C",
    tintAlpha: 0.72,
    softHex: "#1A3F8A",
    softAlpha: 0.34,
  },
  {
    id: "alpine_white",
    code: "300",
    swatch: "#F1F4F8",
    swatch2: "#D1D7E0",
    name: { ro: "Alpine White", ru: "Alpine White (белый)", en: "Alpine White" },
    mode: "light",
    filter: "grayscale(1) brightness(2.05) contrast(1.04)",
    softHex: "#FFFFFF",
    softAlpha: 0.38,
  },
  {
    id: "mineral_white",
    code: "A96",
    swatch: "#E4E7EC",
    swatch2: "#BCC4CE",
    name: { ro: "Mineral White", ru: "Mineral White (перламутр)", en: "Mineral White" },
    mode: "light",
    filter: "grayscale(0.95) brightness(1.88) contrast(1.06)",
    softHex: "#F4F6FA",
    softAlpha: 0.30,
  },
  {
    id: "arctic_grey",
    code: "C27",
    swatch: "#636E7A",
    swatch2: "#3B434E",
    name: { ro: "Arctic Grey", ru: "Arctic Grey (стальной)", en: "Arctic Grey" },
    mode: "light",
    filter: "grayscale(0.5) brightness(1.28) contrast(1.05)",
    tintHex: "#7A8C9E",
    tintAlpha: 0.35,
  },
  {
    id: "dravit_grey",
    code: "C36",
    swatch: "#59574F",
    swatch2: "#33312B",
    name: { ro: "Dravit Grey", ru: "Dravit Grey (графит)", en: "Dravit Grey" },
    mode: "tint",
    filter: "brightness(1.06) contrast(1.04)",
    tintHex: "#7A735C",
    tintAlpha: 0.45,
    softHex: "#B5A577",
    softAlpha: 0.14,
  },
  {
    id: "phytonic_blue",
    code: "C1M",
    swatch: "#1C538E",
    swatch2: "#0D2B52",
    name: { ro: "Phytonic Blue", ru: "Phytonic Blue (синий)", en: "Phytonic Blue" },
    mode: "tint",
    filter: "brightness(1.08) contrast(1.06)",
    tintHex: "#1D67BA",
    tintAlpha: 0.88,
    softHex: "#2B84FF",
    softAlpha: 0.34,
  },
  {
    id: "tanzanite_blue",
    code: "C3Z",
    swatch: "#132952",
    swatch2: "#081228",
    name: { ro: "Tanzanite Blue II", ru: "Tanzanite Blue (глубокий синий)", en: "Tanzanite Blue II" },
    mode: "tint",
    filter: "brightness(0.84) contrast(1.14)",
    tintHex: "#163B8C",
    tintAlpha: 0.90,
    softHex: "#2358CC",
    softAlpha: 0.30,
  },
  {
    id: "manhattan_green",
    code: "C3D",
    swatch: "#3C4C42",
    swatch2: "#1F2A23",
    name: { ro: "Manhattan Green", ru: "Manhattan Green (оливковый)", en: "Manhattan Green" },
    mode: "tint",
    filter: "brightness(1.04) contrast(1.05)",
    tintHex: "#4D6E58",
    tintAlpha: 0.78,
    softHex: "#628A6D",
    softAlpha: 0.24,
  },
  {
    id: "ametrin",
    code: "X1B",
    swatch: "#5D2433",
    swatch2: "#2F1018",
    name: { ro: "Ametrin Metallic", ru: "Ametrin (бордовый)", en: "Ametrin Metallic" },
    mode: "tint",
    filter: "brightness(0.96) contrast(1.08)",
    tintHex: "#8C2942",
    tintAlpha: 0.86,
    softHex: "#B53656",
    softAlpha: 0.28,
  },
];

export const BMW_WHEELS: BmwWheelOption[] = [
  {
    id: "741m_bicolor",
    style: "741M",
    size: '21″',
    name: { ro: '741M 21″ Bicolor', ru: '741M 21″ Двухцветные', en: '741M 21″ Bicolor' },
    finish: "bicolor",
    overlayUrl: null,
    thumbUrl: "/wheels/thumbs/741m_bicolor.png",
  },
  {
    id: "741m_black",
    style: "741M",
    size: '21″',
    name: { ro: '741M 21″ Jet Black', ru: '741M 21″ Чёрные', en: '741M 21″ Jet Black' },
    finish: "black",
    overlayUrl: "/wheels/741m_black.png",
    thumbUrl: "/wheels/thumbs/741m_black.png",
  },
  {
    id: "742m_black",
    style: "742M",
    size: '22″',
    name: { ro: '742M 22″ Jet Black', ru: '742M 22″ Чёрные M', en: '742M 22″ Jet Black' },
    finish: "black",
    overlayUrl: "/wheels/742m_black.png",
    thumbUrl: "/wheels/thumbs/742m_black.png",
  },
  {
    id: "742m_bicolor",
    style: "742M",
    size: '22″',
    name: { ro: '742M 22″ Bicolor', ru: '742M 22″ Двухцветные', en: '742M 22″ Bicolor' },
    finish: "bicolor",
    overlayUrl: "/wheels/742m_bicolor.png",
    thumbUrl: "/wheels/thumbs/742m_bicolor.png",
  },
  {
    id: "740m_bicolor",
    style: "740M",
    size: '20″',
    name: { ro: '740M 20″ Star-Spoke', ru: '740M 20″ Звезда M', en: '740M 20″ Star-Spoke' },
    finish: "bicolor",
    overlayUrl: "/wheels/740m_bicolor.png",
    thumbUrl: "/wheels/thumbs/740m_bicolor.png",
  },
  {
    id: "747m_cerium",
    style: "747M",
    size: '22″',
    name: { ro: '747M 22″ Cerium Grey', ru: '747M 22″ Титан Cerium', en: '747M 22″ Cerium Grey' },
    finish: "cerium",
    overlayUrl: "/wheels/747m_cerium.png",
    thumbUrl: "/wheels/thumbs/747m_cerium.png",
  },
];

export const PLATE_COUNTRIES = ["", "MD", "RO", "EU", "DE", "UA", "GB"] as const;

export const DEFAULT_VEHICLE_LOOK: VehicleLook = {
  plate: "",
  plateCountry: "",
  color: "sophisto_grey",
  wheels: "741m_bicolor",
};

const COLOR_IDS = new Set(BMW_COLORS.map((c) => c.id));
const WHEEL_IDS = new Set(BMW_WHEELS.map((w) => w.id));
const COUNTRY_IDS = new Set<string>(PLATE_COUNTRIES);

export function sanitizeVehicleLook(raw: unknown, fallback: VehicleLook = DEFAULT_VEHICLE_LOOK): VehicleLook {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const r = raw as Record<string, unknown>;
  let plate = fallback.plate;
  if (typeof r.plate === "string") {
    plate = r.plate
      .toUpperCase()
      .replace(/[^A-Z0-9\u0410-\u042F\u0401 \-\.]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 14);
  }
  const plateCountry =
    typeof r.plateCountry === "string" && COUNTRY_IDS.has(r.plateCountry.toUpperCase())
      ? r.plateCountry.toUpperCase()
      : fallback.plateCountry;
  const color = typeof r.color === "string" && COLOR_IDS.has(r.color) ? r.color : fallback.color;
  const wheels = typeof r.wheels === "string" && WHEEL_IDS.has(r.wheels) ? r.wheels : fallback.wheels;
  return { plate, plateCountry, color, wheels };
}

export function getColorOption(id: string): BmwColorOption {
  return BMW_COLORS.find((c) => c.id === id) || BMW_COLORS[0];
}

export function getWheelOption(id: string): BmwWheelOption {
  return BMW_WHEELS.find((w) => w.id === id) || BMW_WHEELS[0];
}
