// Palette tokens from docs/presentation-concept.md section 3. Only these colours are used by the client.
// `edge`, `ink`, `paper` and the person/car tones are derived neutrals (documented, not new hues).
export const P = {
  asphalt: '#8c8781', lane: '#e9e2cf', sidewalk: '#c9bfae', grass: '#9db46a', sand: '#d8c39a',
  roofTerracotta: '#c2693f', roofSand: '#d9b98a', roofGrey: '#a8a49c', pool: '#4fc3c7',
  cruiserBody: '#f4f1ea', cruiserTrim: '#1f2f4a', lightRed: '#ff4d4d', lightBlue: '#4d8dff',
  console: '#163a3f', consoleEdge: '#2b6a70', led: '#ffb347', ledDim: '#7a5a2a', alert: '#ff6b4a', ok: '#7ddc8a',
  // derived
  edge: '#7c776f', ink: '#10282c', paper: '#f4efe2', glass: '#2e4350', shade: '#3a2e22',
  skin: ['#e8b98f', '#c98f66', '#8d5a3b', '#f1cfa8'],
  car: ['#d9534f', '#3f7cc4', '#e0c34a', '#4a9d6a', '#8b6fb3', '#6e7f8c'],
  cloth: ['#c2693f', '#4a7fb5', '#d4a63c', '#7a5aa0'],
} as const;
export const THEME_COLOR = P.console;
