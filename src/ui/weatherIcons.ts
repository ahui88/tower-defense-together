// WEATHER ICONS: tiny line drawings for the forecast. 16 × 16, drawn in the text color.

import type { WeatherId } from "../config/gameData";

const CLOUD = '<path d="M4 10a2.5 2.5 0 0 1 .3-5A3.8 3.8 0 0 1 11.5 4.5 2.8 2.8 0 0 1 12 10z"/>';
const SHAPES: Record<WeatherId, string> = {
  clear: '<circle cx="8" cy="8" r="2"/>',
  sun: '<circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"/>',
  rain: `${CLOUD}<path d="M5 12l-.8 2.5M8.3 12l-.8 2.5M11.6 12l-.8 2.5"/>`,
  snow: '<path d="M8 1.5v13M2.4 4.7l11.2 6.6M2.4 11.3l11.2-6.6M6.2 2.6L8 4.2l1.8-1.6M6.2 13.4L8 11.8l1.8 1.6"/>',
  wind: '<path d="M1.5 6h8.5a2 2 0 1 0-2-2M1.5 9h11a2 2 0 1 1-2 2M1.5 12h5"/>',
  fog: '<path d="M2 4h9M5 7h9M2 10h10M4.5 13h8"/>',
};

export const weatherIcon = (id: WeatherId) =>
  `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round">${SHAPES[id]}</svg>`;
