import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        idrive: {
          bg: "#0B0E14",
          surface: "#151A23",
          surfaceHover: "#1E2532",
          border: "#232B38",
          borderLight: "#333E50",
          text: "#E2E8F0",
          textMuted: "#8A99AD",
          cyan: "#00A3E0", // BMW PHEV Turquoise / eDrive
          mblue: "#1C69D2", // BMW M Blue
          navy: "#0E1726",
          darkred: "#E11D48",
          amber: "#F59E0B",
          emerald: "#10B981",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Inter", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "monospace"],
      },
      boxShadow: {
        idrive: "0 4px 20px -2px rgba(0, 0, 0, 0.5), 0 0 1px 1px rgba(0, 163, 224, 0.08)",
        glowCyan: "0 0 15px -3px rgba(0, 163, 224, 0.4)",
        glowBlue: "0 0 15px -3px rgba(28, 105, 210, 0.4)",
      },
    },
  },
  plugins: [],
};
export default config;
