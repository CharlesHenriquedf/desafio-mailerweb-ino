import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      borderRadius: {
        card: "1.5rem",
        input: "1rem",
        modal: "1.25rem",
      },
      boxShadow: {
        card: "0 30px 80px -34px rgba(49, 23, 94, 0.24)",
        glow: "0 18px 40px -22px rgba(249, 115, 22, 0.8)",
        soft: "0 24px 60px -40px rgba(39, 26, 77, 0.28)",
      },
      colors: {
        brand: {
          primary: "#f97316",
          primaryStrong: "#ea580c",
          secondary: "#5b5bd6",
        },
        feedback: {
          error: "#dc2626",
          errorSoft: "#fde7e7",
          success: "#0f9d58",
          successSoft: "#dbf5e7",
          warning: "#d97706",
          warningSoft: "#fff3db",
        },
        night: {
          border: "#2f3551",
          card: "#14192b",
          muted: "#a9aec3",
          soft: "#1c2238",
          text: "#f5f7fb",
        },
        shell: {
          dark: "#0f1220",
          light: "#f6efff",
        },
        surface: {
          border: "#e7defa",
          card: "#ffffff",
          muted: "#625f75",
          soft: "#f4edff",
          text: "#1b1435",
        },
      },
      fontFamily: {
        heading: ["Space Grotesk", "Manrope", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["Manrope", "ui-sans-serif", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
