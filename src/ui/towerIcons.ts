// TOWER ICONS: small ink drawings for the scroll that opens when you pick a tower, all our own. 24 × 24, drawn in the text color.

import type { PathId, TowerKind } from "../config/gameData";

export type FactIcon = "damage" | "range" | "every" | "burn" | "slow" | "burst" | "jumps" | "great" | "shield" | "heart" | "faster";

const line = (d: string) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
const solid = (d: string) => `<path d="${d}" fill="currentColor" fill-rule="evenodd"/>`;

const FLAME = solid("M12.5 1.5c.8 4 6.5 6.5 6.5 13a7 7 0 0 1-14 0c0-3 1.5-4.8 3-6.5.3 1.7 1 2.6 2 3 .2-3.5.6-6.5 2.5-9.5zM12 21c2 0 3.3-1.4 3.3-3.3 0-2-1.8-2.8-2.6-4.7-1.6 1.5-4 2.8-4 4.9C8.7 19.7 10 21 12 21z");
const FLAKE = line("M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3.5 10.3l3.4-.9-.9-3.4M20.5 13.7l-3.4.9.9 3.4M3.5 13.7l3.4.9-.9 3.4M20.5 10.3l-3.4-.9.9-3.4");
const BOLT = solid("M14.5 1L4.5 13.5h6L8.5 23l11-13.5h-6.3z");
const STAR = solid("M12 1l2.3 6.3L20.5 4l-2.8 6 6 2-6 2.3 2.8 5.7-6.2-3L12 23l-2.3-6-6.2 3 2.8-5.7-6-2.3 6-2-2.8-6 6.2 3.3z");

const FACTS: Record<FactIcon, string> = {
  damage: STAR,
  range: `${line("M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16zM12 1v5M12 18v5M1 12h5M18 12h5")}<circle cx="12" cy="12" r="2.5" fill="currentColor"/>`,
  every: `${line("M12 6a8 8 0 1 0 0 16 8 8 0 1 0 0-16zM9.5 2h5M12 2v4M18.5 6.5L20 5")}${solid("M12 9a5 5 0 0 1 5 5h-5z")}`,
  burn: FLAME,
  slow: FLAKE,
  burst: STAR,
  jumps: BOLT,
  great: `${solid("M15.5 9.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13z")}${line("M2 2l6.5 7.5M8.5 1.5l4.5 5M1.5 9l4.5 5")}`,
  shield: solid("M12 1.5l9 3v7c0 5.5-4 9-9 11-5-2-9-5.5-9-11v-7zM12 4.5v14.7c3.5-1.7 6-4.2 6-8V6.5z"),
  heart: solid("M12 21.5C5 16.5 2 13 2 8.7A5.2 5.2 0 0 1 12 6.3a5.2 5.2 0 0 1 10 2.4c0 4.3-3 7.8-10 12.8z"),
  faster: line("M4 12l8-8 8 8M4 20l8-8 8 8"),
};

const CHOICES: Partial<Record<TowerKind | PathId, string>> = {
  fire: FLAME,
  ice: FLAKE,
  storm: BOLT,
  pierce: line("M2 12h19M15.5 6.5L21 12l-5.5 5.5M2 8.5L5.5 12 2 15.5M6 8.5L9.5 12 6 15.5"),
  volley: line("M12 21V4M8.5 7.5L12 4l3.5 3.5M10 21L3.5 7M3 11.5L3.5 7l4 2M14 21l6.5-14M21 11.5L20.5 7l-4 2"),
  bolt: line("M5 2c9 3 14 8 17 17M5 2c-1 8 7 17 17 17M3 21L15 9M10 8.5l5.5 0v5.5"),
  cannon: `${solid("M10 9a7 7 0 1 0 0 14 7 7 0 1 0 0-14z")}${line("M14.5 10.5L17 8c1.5-1.5 1-3 3-4M20 1v1.5M22.5 6.5H21M23 2l-1 1")}`,
  mage: `${solid("M12 1l2.2 4.8L19 8l-4.8 2.2L12 15 9.8 10.2 5 8l4.8-2.2z")}${line("M12 17v5")}`,
};

const svg = (shape: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${shape}</svg>`;

export const factIcon = (id: FactIcon) => svg(FACTS[id]);
export const choiceIcon = (id: TowerKind | PathId) => svg(CHOICES[id] ?? "");
export const COIN = '<svg class="coin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#f3bd3a" stroke="#7a4d12" stroke-width="2"/><circle cx="12" cy="12" r="6.8" fill="#ffdb73" stroke="#c98d1f" stroke-width="1.6"/><path d="M6.5 8.5A7 7 0 0 1 11 5" fill="none" stroke="#fff6d0" stroke-width="1.8" stroke-linecap="round"/></svg>';
