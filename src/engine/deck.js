/**
 * Deck construction and deterministic shuffling utilities.
 * Pure, DOM-free module.
 */

import { RANKS, SUITS } from './constants.js';

/**
 * @typedef {Object} Card
 * @property {string} id
 * @property {number} deckIndex
 * @property {string} suit
 * @property {number} rank
 */

/**
 * Create two standard 52-card decks combined (104 cards total, no Jokers).
 * @returns {Card[]}
 */
export function createDoubleDeck() {
  /** @type {Card[]} */
  const cards = [];
  for (let deckIndex = 0; deckIndex < 2; deckIndex += 1) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({
          id: `d${deckIndex}-${suit}-${rank}`,
          deckIndex,
          suit,
          rank,
        });
      }
    }
  }
  return cards;
}

/**
 * Advance a 32-bit Mulberry32 PRNG state purely.
 * @param {number} state
 * @returns {{ value: number, nextState: number }}
 */
export function nextMulberry32(state) {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

/**
 * Create a stateful seeded PRNG function returning numbers in [0, 1).
 * @param {number} seed
 * @returns {() => number}
 */
export function createSeededRng(seed) {
  let state = seed >>> 0;
  return () => {
    const result = nextMulberry32(state);
    state = result.nextState;
    return result.value;
  };
}

/**
 * Pure Fisher-Yates shuffle using a 32-bit PRNG state.
 * Returns both the shuffled copy and the next PRNG state.
 * @template T
 * @param {T[]} items
 * @param {number} rngState
 * @returns {{ cards: T[], nextRngState: number }}
 */
export function shuffleWithRngState(items, rngState) {
  const copy = items.slice();
  let state = rngState >>> 0;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const step = nextMulberry32(state);
    state = step.nextState;
    const j = Math.floor(step.value * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return { cards: copy, nextRngState: state };
}

/**
 * Fisher-Yates shuffle using an arbitrary rng() function.
 * @template T
 * @param {T[]} items
 * @param {() => number} [rng]
 * @returns {T[]}
 */
export function fisherYatesShuffle(items, rng = Math.random) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}
