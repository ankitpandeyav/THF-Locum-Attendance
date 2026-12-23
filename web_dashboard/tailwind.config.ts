/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        thf: {
          blue: "#0B4F9C",
          "blue-dark": "#083A73",
          "blue-light": "#EFF6FF",
          "blue-mid": "#1D6EC7",
          surface: "#F4F6FA",
          border: "#E2E8F0",
          success: "#15803D",
          warning: "#B45309",
          danger: "#B91C1C",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
      },
    },
  },
  plugins: [],
};
