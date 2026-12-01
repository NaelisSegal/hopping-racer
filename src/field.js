// Who races, and how good the rivals are. Shared by the game and the node checks, so both race the same field.
// Rivals were far too easy at first (25 Nov): they cornered at 7.5 to 11 m/s^2 when the machine can take about 20,
// and their top speed was 90 to 97% of yours. Now the best ones corner near the limit at your top speed.
export const NAMES = ['You', 'Bramble', 'Pip', 'Tarn', 'Marrow', 'Skye', 'Fennel', 'Odo'];
export const LANES = [0, -4, 4, -1.5, 1.5, -5, 5, 3];
export function rival(k) {                 // k = 1..7, higher is stronger
  const u = (k - 1) / 6;
  return { skill: 0.55 + 0.45 * u, top: 0.97 + 0.04 * u, aLat: 14 + 7 * u };
}
