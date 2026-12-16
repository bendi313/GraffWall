// Les 24 couleurs de base de la palette.
export const PALETTE: readonly string[] = [
  "#ffffff", "#c8c8c8", "#6e6e6e", "#111111",
  "#ffe600", "#ffb000", "#ff6a00", "#e8261b",
  "#a3001b", "#ff4fa3", "#c2187a", "#7b2cbf",
  "#3a0ca3", "#1f4fff", "#00a6ff", "#00e5d0",
  "#00b34a", "#8bdc00", "#1e5c2e", "#f2d7a6",
  "#b5763a", "#6b3b1f", "#ff9e8a", "#b9f3ff",
];

export function hexVersRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m || !m[1]) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
