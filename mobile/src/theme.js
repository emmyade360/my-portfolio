import { useColorScheme } from "react-native";

// Mirrors the portfolio's colour tokens so the app and the site feel like one product.
const light = {
  dark: false,
  page: "#f5f5f0",
  surface: "#fffffc",
  muted: "#eff0ea",
  ink: "#111615",
  soft: "#52605c",
  faint: "#79827f",
  line: "rgba(17, 22, 21, 0.13)",
  accent: "#056b60",
  accentSoft: "#d6ebe5",
  onAccent: "#ffffff",
  warm: "#eea45e",
  danger: "#d0342c",
  success: "#1f8a4c",
};

const dark = {
  dark: true,
  page: "#111514",
  surface: "#19201e",
  muted: "#202925",
  ink: "#f2f3ed",
  soft: "#b4c0bb",
  faint: "#7c8c86",
  line: "rgba(242, 243, 237, 0.13)",
  accent: "#73d1bb",
  accentSoft: "#183d36",
  onAccent: "#111514",
  warm: "#f1b47a",
  danger: "#e5534b",
  success: "#2ea063",
};

export function useTheme() {
  return useColorScheme() === "dark" ? dark : light;
}

export function formatClock(date) {
  if (!date) return "";
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : date.toLocaleDateString([], { day: "numeric", month: "short" });
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
