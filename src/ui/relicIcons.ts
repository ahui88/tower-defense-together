// RELIC ICONS: small line drawings, all our own. 24 × 24, drawn in the text color.

import type { RelicId } from "../config/gameData";

const SHAPES: Record<RelicId, string> = {
  hunter: '<path d="M2 12c3-5 6.5-7 10-7s7 2 10 7c-3 5-6.5 7-10 7s-7-2-10-7z"/><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3"/>',
  powder: '<path d="M7 8h10l2 4v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-6z"/><path d="M5 14h14M12 8V5c0-2 3-1 3-3"/><path d="M17 1.5l1.5 1.5M18.5 1.5L17 3"/>',
  falcon: '<path d="M2 6c5 0 7 2 10 6 3-4 5-6 10-6-1 5-4 8-7 9l-3 5-3-5C6 14 3 11 2 6z"/>',
  oil: '<path d="M3 14h12c2 0 3-3 6-4-1 6-5 9-9 9H8c-3 0-5-2-5-5z"/><path d="M7 14c0-2 6-2 6 0M21 9c-1.5-1.5 0-3 0-5 2 1.5 2 4 0 5z"/>',
  winter: '<path d="M12 21C5 16 2 12.5 2 8.5A4.7 4.7 0 0 1 12 6a4.7 4.7 0 0 1 10 2.5c0 4-3 7.5-10 12.5z"/><path d="M12 9v8M8.5 11l7 4M15.5 11l-7 4"/>',
  glass: '<path d="M8 2h8M9 2v5l-5 9a3.5 3.5 0 0 0 3 5h10a3.5 3.5 0 0 0 3-5l-5-9V2"/><path d="M13 9l-3 4.5h4L11 18"/>',
  stone: '<path d="M12 2l8 6-3 12H7L4 8z"/><path d="M4 8h16M12 2L9 8l3 12 3-12z"/>',
  horn: '<path d="M3 9c0 7 7 11 16 9l2-4c-7 1-11-2-12-7z"/><path d="M3 9l6-2M8 16l3-4M13.5 18.5l2-4.5"/>',
  laurel: '<path d="M9 21C3 18 2 10 6 4M15 21c6-3 7-11 3-17"/><path d="M4 9l4 1M3.5 14l4.5-1M6 18.5l3.5-2.5M20 9l-4 1M20.5 14l-4.5-1M18 18.5L14.5 16"/>',
  purse: '<path d="M8 7c-4 3-6 7-6 10 0 3 2 4 5 4h10c3 0 5-1 5-4 0-3-2-7-6-10z"/><path d="M8 7L6 2.5l4 1.5 2-2 2 2 4-1.5L16 7zM8 7h8"/><circle cx="12" cy="14.5" r="2.5"/>',
  coin: '<circle cx="12" cy="12" r="9.5"/><path d="M7.5 16v-5a4.5 4.5 0 0 1 9 0v5M6 16h12M12 7v9"/>',
  seal: '<path d="M4 20l8-8M10 6l8 8M8.5 7.5l4-4 8 8-4 4z"/><path d="M14 21h7M3 21h4"/>',
};

export const relicIcon = (id: RelicId) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${SHAPES[id]}</svg>`;
