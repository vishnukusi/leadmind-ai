import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F8FAFC",
        surface: "#FFFFFF",
        ink: "#172033",
        muted: "#64748B",
        line: "#E2E8F0",
        accent: {
          DEFAULT: "#4355D9",
          hover: "#3545BF",
          soft: "#EEF0FC",
        },
        memory: {
          DEFAULT: "#0D9488",
          ink: "#0F6F67",
          soft: "#EFFAF8",
        },
        success: "#15803D",
        warning: {
          DEFAULT: "#D97706",
          ink: "#A14F04",
        },
        danger: "#DC2626",
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
      },
      fontSize: {
        label: ["12px", "16px"],
        table: ["13px", "18px"],
        body: ["14px", "21px"],
        section: ["15px", "22px"],
        page: ["22px", "28px"],
        metric: ["26px", "32px"],
        display: ["30px", "38px"],
      },
      maxWidth: {
        content: "1440px",
      },
    },
  },
  plugins: [],
};

export default config;
