/**
 * Core game constants and formatting helpers for Spite and Malice.
 * Pure, DOM-free module.
 */

export const PLAYERS = Object.freeze({
  HUMAN: 'human',
  AI: 'ai',
});

export const SUITS = Object.freeze(['spades', 'hearts', 'diamonds', 'clubs']);

export const SUIT_SYMBOLS = Object.freeze({
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
});

/** Sequential ranks 1 (A) through 12 (Q), plus 13 (K, wild). */
export const RANKS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);

export const RANK_LABELS = Object.freeze({
  1: 'A',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
});

export const WILD_RANK = 13;
export const COMPLETE_RANK = 12;

export const PAYOFF_SIZE = 20;
export const HAND_SIZE = 5;
export const DISCARD_PILE_COUNT = 4;
export const BUILD_PILE_COUNT = 4;

export const SOURCE_TYPES = Object.freeze({
  HAND: 'hand',
  PAYOFF: 'payoff',
  DISCARD: 'discard',
});

export const ACTION_TYPES = Object.freeze({
  PLAY_TO_BUILD: 'PLAY_TO_BUILD',
  DISCARD: 'DISCARD',
});

export const GAME_STATUS = Object.freeze({
  PLAYING: 'playing',
  WON: 'won',
  DRAW: 'draw',
});

/**
 * @param {number} rank
 * @returns {string}
 */
export function formatRank(rank) {
  return RANK_LABELS[rank] ?? String(rank);
}

/**
 * @param {{ rank: number, suit: string }} card
 * @returns {string}
 */
export function formatCard(card) {
  return `${formatRank(card.rank)}${SUIT_SYMBOLS[card.suit] ?? ''}`;
}

/**
 * Format a Build Pile entry for display.
 * Wild Kings display both K and their effective numeric rank (e.g. "K (4)").
 * @param {{ card: { rank: number, suit: string }, effectiveRank: number }} entry
 * @returns {string}
 */
export function formatBuildEntry(entry) {
  if (entry.card.rank === WILD_RANK) {
    return `K (${entry.effectiveRank})`;
  }
  return formatRank(entry.card.rank);
}

/**
 * @param {'human' | 'ai'} playerId
 * @returns {'human' | 'ai'}
 */
export function getOpponent(playerId) {
  return playerId === PLAYERS.HUMAN ? PLAYERS.AI : PLAYERS.HUMAN;
}
