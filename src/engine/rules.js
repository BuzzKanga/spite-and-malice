/**
 * Pure game rules, legality checks, and move enumeration.
 * Pure, DOM-free module.
 */

import {
  ACTION_TYPES,
  BUILD_PILE_COUNT,
  COMPLETE_RANK,
  DISCARD_PILE_COUNT,
  GAME_STATUS,
  PLAYERS,
  SOURCE_TYPES,
  WILD_RANK,
} from './constants.js';

/**
 * @param {{ rank: number } | null | undefined} card
 * @returns {boolean}
 */
export function isWild(card) {
  return Boolean(card && card.rank === WILD_RANK);
}

/**
 * A Build Pile's effective rank is its card count (0 when empty, 1–12 when populated).
 * @param {Array<{ card: any, effectiveRank: number }>} buildPile
 * @returns {number}
 */
export function getEffectiveBuildRank(buildPile) {
  return buildPile.length;
}

/**
 * Check whether a card can legally be placed on a Build Pile.
 * - Empty Build Pile accepts only A (1) or K (13, acting as A).
 * - Non-empty Build Pile accepts currentRank + 1 or K (acting as currentRank + 1).
 * - Consecutive Kings are allowed.
 * @param {{ rank: number } | null | undefined} card
 * @param {Array<{ card: any, effectiveRank: number }>} buildPile
 * @returns {boolean}
 */
export function canPlayOnBuild(card, buildPile) {
  if (!card || !Array.isArray(buildPile)) {
    return false;
  }
  const currentRank = getEffectiveBuildRank(buildPile);
  if (currentRank >= COMPLETE_RANK) {
    return false;
  }
  if (isWild(card)) {
    return true;
  }
  return card.rank === currentRank + 1;
}

/**
 * Retrieve the currently playable card for a given source descriptor.
 * @param {any} playerState
 * @param {{ type: string, index?: number }} source
 * @returns {any | null}
 */
export function getCardAtSource(playerState, source) {
  if (!playerState || !source) {
    return null;
  }
  if (source.type === SOURCE_TYPES.HAND) {
    if (!Number.isInteger(source.index) || source.index < 0 || source.index >= playerState.hand.length) {
      return null;
    }
    return playerState.hand[source.index];
  }
  if (source.type === SOURCE_TYPES.PAYOFF) {
    return playerState.payoff.length > 0
      ? playerState.payoff[playerState.payoff.length - 1]
      : null;
  }
  if (source.type === SOURCE_TYPES.DISCARD) {
    if (!Number.isInteger(source.index) || source.index < 0 || source.index >= playerState.discards.length) {
      return null;
    }
    const pile = playerState.discards[source.index];
    return pile.length > 0 ? pile[pile.length - 1] : null;
  }
  return null;
}

/**
 * Return all legal target pile indices for a selected source of the active player.
 * Used by both engine validation and the UI to highlight legal targets without
 * duplicating legality checks in UI code.
 * @param {any} state
 * @param {{ type: string, index?: number } | null} source
 * @returns {{ buildPiles: number[], discardPiles: number[] }}
 */
export function getLegalTargets(state, source) {
  if (!state || state.status !== GAME_STATUS.PLAYING || !source) {
    return { buildPiles: [], discardPiles: [] };
  }
  const playerState = state.players[state.activePlayer];
  const card = getCardAtSource(playerState, source);
  if (!card) {
    return { buildPiles: [], discardPiles: [] };
  }

  /** @type {number[]} */
  const buildPiles = [];
  for (let i = 0; i < BUILD_PILE_COUNT; i += 1) {
    if (canPlayOnBuild(card, state.buildPiles[i])) {
      buildPiles.push(i);
    }
  }

  /** @type {number[]} */
  const discardPiles = [];
  if (source.type === SOURCE_TYPES.HAND) {
    for (let i = 0; i < DISCARD_PILE_COUNT; i += 1) {
      discardPiles.push(i);
    }
  }

  return { buildPiles, discardPiles };
}

/**
 * Validate whether a specific action is legal in the current state.
 * @param {any} state
 * @param {any} action
 * @returns {{ valid: boolean, reason?: string }}
 */
export function validateAction(state, action) {
  if (!state || state.status !== GAME_STATUS.PLAYING) {
    return { valid: false, reason: 'Game is already over.' };
  }
  if (!action || typeof action !== 'object') {
    return { valid: false, reason: 'Invalid action.' };
  }

  const playerState = state.players[state.activePlayer];

  if (action.type === ACTION_TYPES.PLAY_TO_BUILD) {
    const { source, buildIndex } = action;
    if (!Number.isInteger(buildIndex) || buildIndex < 0 || buildIndex >= BUILD_PILE_COUNT) {
      return { valid: false, reason: 'Invalid build pile index.' };
    }
    const card = getCardAtSource(playerState, source);
    if (!card) {
      return { valid: false, reason: 'No playable card at selected source.' };
    }
    if (!canPlayOnBuild(card, state.buildPiles[buildIndex])) {
      return { valid: false, reason: 'Card cannot be played on that build pile.' };
    }
    return { valid: true };
  }

  if (action.type === ACTION_TYPES.DISCARD) {
    const { handIndex, discardIndex } = action;
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= playerState.hand.length) {
      return { valid: false, reason: 'Must discard a valid card from Hand.' };
    }
    if (!Number.isInteger(discardIndex) || discardIndex < 0 || discardIndex >= DISCARD_PILE_COUNT) {
      return { valid: false, reason: 'Invalid discard pile index.' };
    }
    return { valid: true };
  }

  return { valid: false, reason: `Unknown action type: ${action.type}` };
}

/**
 * Enumerate all legal PLAY_TO_BUILD moves for a given player.
 * @param {any} state
 * @param {'human' | 'ai'} [playerId]
 * @returns {Array<{ type: string, source: { type: string, index?: number }, buildIndex: number, card: any }>}
 */
export function getAllLegalBuildMoves(state, playerId = state.activePlayer) {
  const playerState = state.players[playerId];
  const moves = [];

  // Payoff top
  const payoffCard = getCardAtSource(playerState, { type: SOURCE_TYPES.PAYOFF });
  if (payoffCard) {
    for (let b = 0; b < BUILD_PILE_COUNT; b += 1) {
      if (canPlayOnBuild(payoffCard, state.buildPiles[b])) {
        moves.push({
          type: ACTION_TYPES.PLAY_TO_BUILD,
          source: { type: SOURCE_TYPES.PAYOFF },
          buildIndex: b,
          card: payoffCard,
        });
      }
    }
  }

  // Hand cards
  for (let h = 0; h < playerState.hand.length; h += 1) {
    const card = playerState.hand[h];
    for (let b = 0; b < BUILD_PILE_COUNT; b += 1) {
      if (canPlayOnBuild(card, state.buildPiles[b])) {
        moves.push({
          type: ACTION_TYPES.PLAY_TO_BUILD,
          source: { type: SOURCE_TYPES.HAND, index: h },
          buildIndex: b,
          card,
        });
      }
    }
  }

  // Discard tops
  for (let d = 0; d < DISCARD_PILE_COUNT; d += 1) {
    const card = getCardAtSource(playerState, { type: SOURCE_TYPES.DISCARD, index: d });
    if (!card) {
      continue;
    }
    for (let b = 0; b < BUILD_PILE_COUNT; b += 1) {
      if (canPlayOnBuild(card, state.buildPiles[b])) {
        moves.push({
          type: ACTION_TYPES.PLAY_TO_BUILD,
          source: { type: SOURCE_TYPES.DISCARD, index: d },
          buildIndex: b,
          card,
        });
      }
    }
  }

  return moves;
}

/**
 * Check whether a player has any legal Payoff or Discard play onto a Build Pile.
 * @param {any} state
 * @param {'human' | 'ai'} playerId
 * @returns {boolean}
 */
export function hasPayoffOrDiscardBuildMove(state, playerId) {
  const playerState = state.players[playerId];
  const payoffCard = getCardAtSource(playerState, { type: SOURCE_TYPES.PAYOFF });
  if (payoffCard) {
    for (let b = 0; b < BUILD_PILE_COUNT; b += 1) {
      if (canPlayOnBuild(payoffCard, state.buildPiles[b])) {
        return true;
      }
    }
  }
  for (let d = 0; d < DISCARD_PILE_COUNT; d += 1) {
    const card = getCardAtSource(playerState, { type: SOURCE_TYPES.DISCARD, index: d });
    if (card) {
      for (let b = 0; b < BUILD_PILE_COUNT; b += 1) {
        if (canPlayOnBuild(card, state.buildPiles[b])) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Check for Double-Empty Deck Stalemate per spec.md Section 4 & AC8:
 * Draw Pile and Completed Pile are both empty, both players have 0 cards in Hand,
 * and neither player has a legal Payoff or Discard play onto a Build Pile.
 * @param {any} state
 * @returns {boolean}
 */
export function isStalemate(state) {
  if (state.drawPile.length > 0 || state.completedPile.length > 0) {
    return false;
  }
  if (state.players[PLAYERS.HUMAN].hand.length > 0 || state.players[PLAYERS.AI].hand.length > 0) {
    return false;
  }
  return (
    !hasPayoffOrDiscardBuildMove(state, PLAYERS.HUMAN) &&
    !hasPayoffOrDiscardBuildMove(state, PLAYERS.AI)
  );
}
