/**
 * Pure state initialization and state transition reducer for Spite and Malice.
 * Pure, DOM-free module.
 */

import {
  ACTION_TYPES,
  BUILD_PILE_COUNT,
  COMPLETE_RANK,
  DISCARD_PILE_COUNT,
  GAME_STATUS,
  HAND_SIZE,
  PAYOFF_SIZE,
  PLAYERS,
  SOURCE_TYPES,
  formatBuildEntry,
  formatCard,
  getOpponent,
} from './constants.js';
import { createDoubleDeck, shuffleWithRngState } from './deck.js';
import { hasPayoffOrDiscardBuildMove, isStalemate, validateAction } from './rules.js';

/**
 * Deep-clone game state so all transitions remain pure and immutable.
 * @param {any} state
 * @returns {any}
 */
function cloneState(state) {
  return {
    status: state.status,
    winner: state.winner,
    endReason: state.endReason,
    activePlayer: state.activePlayer,
    turnNumber: state.turnNumber,
    rngState: state.rngState,
    players: {
      [PLAYERS.HUMAN]: {
        payoff: state.players[PLAYERS.HUMAN].payoff.slice(),
        hand: state.players[PLAYERS.HUMAN].hand.slice(),
        discards: state.players[PLAYERS.HUMAN].discards.map((p) => p.slice()),
      },
      [PLAYERS.AI]: {
        payoff: state.players[PLAYERS.AI].payoff.slice(),
        hand: state.players[PLAYERS.AI].hand.slice(),
        discards: state.players[PLAYERS.AI].discards.map((p) => p.slice()),
      },
    },
    buildPiles: state.buildPiles.map((p) => p.map((entry) => ({ ...entry }))),
    drawPile: state.drawPile.slice(),
    completedPile: state.completedPile.slice(),
    log: state.log.slice(),
  };
}

/**
 * @param {'human' | 'ai'} playerId
 * @returns {string}
 */
function playerName(playerId) {
  return playerId === PLAYERS.HUMAN ? 'You' : 'AI';
}

/**
 * Shuffle cards using either an injected shuffleFn or the state's deterministic rngState.
 * @param {any[]} cards
 * @param {any} nextState
 * @param {((cards: any[]) => any[]) | undefined} shuffleFn
 * @returns {any[]}
 */
function performShuffle(cards, nextState, shuffleFn) {
  if (typeof shuffleFn === 'function') {
    return shuffleFn(cards.slice());
  }
  const result = shuffleWithRngState(cards, nextState.rngState);
  nextState.rngState = result.nextRngState;
  return result.cards;
}

/**
 * Draw cards into player's hand up to `targetCount`, reshuffling Completed into Draw if needed.
 * @param {any} nextState
 * @param {'human' | 'ai'} playerId
 * @param {number} targetCount
 * @param {((cards: any[]) => any[]) | undefined} shuffleFn
 * @returns {number} Number of cards actually drawn
 */
function drawUpTo(nextState, playerId, targetCount, shuffleFn) {
  const player = nextState.players[playerId];
  let drawn = 0;

  while (player.hand.length < targetCount) {
    if (nextState.drawPile.length === 0) {
      if (nextState.completedPile.length === 0) {
        break;
      }
      const reshuffled = performShuffle(nextState.completedPile, nextState, shuffleFn);
      nextState.drawPile = reshuffled;
      nextState.completedPile = [];
      nextState.log.push({
        type: 'reshuffle',
        player: playerId,
        text: `Reshuffled ${reshuffled.length} completed cards into Draw pile.`,
      });
    }

    const card = nextState.drawPile.pop();
    if (!card) {
      break;
    }
    player.hand.push(card);
    drawn += 1;
  }

  return drawn;
}

/**
 * Evaluate stalemate and terminate the game if both players are deadlocked.
 * @param {any} nextState
 * @returns {boolean} True if game ended in stalemate
 */
function checkAndApplyStalemate(nextState) {
  if (!isStalemate(nextState)) {
    return false;
  }

  const humanLeft = nextState.players[PLAYERS.HUMAN].payoff.length;
  const aiLeft = nextState.players[PLAYERS.AI].payoff.length;

  if (humanLeft < aiLeft) {
    nextState.status = GAME_STATUS.WON;
    nextState.winner = PLAYERS.HUMAN;
    nextState.endReason = 'stalemate_fewer_payoff';
    nextState.log.push({
      type: 'game_over',
      player: PLAYERS.HUMAN,
      text: `Stalemate! You win with fewer Payoff cards remaining (${humanLeft} vs ${aiLeft}).`,
    });
  } else if (aiLeft < humanLeft) {
    nextState.status = GAME_STATUS.WON;
    nextState.winner = PLAYERS.AI;
    nextState.endReason = 'stalemate_fewer_payoff';
    nextState.log.push({
      type: 'game_over',
      player: PLAYERS.AI,
      text: `Stalemate! AI wins with fewer Payoff cards remaining (${aiLeft} vs ${humanLeft}).`,
    });
  } else {
    nextState.status = GAME_STATUS.DRAW;
    nextState.winner = null;
    nextState.endReason = 'stalemate_draw';
    nextState.log.push({
      type: 'game_over',
      player: null,
      text: `Stalemate! Both players have ${humanLeft} Payoff cards left — Draw.`,
    });
  }

  return true;
}

/**
 * If the active player has 0 cards in Hand, cannot refill (Draw & Completed empty),
 * and has no legal Payoff/Discard Build moves, either end in stalemate or auto-end the turn.
 * @param {any} nextState
 * @param {((cards: any[]) => any[]) | undefined} shuffleFn
 */
function resolveAutoEndOrStalemate(nextState, shuffleFn) {
  if (nextState.status !== GAME_STATUS.PLAYING) {
    return;
  }

  const active = nextState.activePlayer;
  const player = nextState.players[active];
  const canRefill = nextState.drawPile.length > 0 || nextState.completedPile.length > 0;

  if (player.hand.length > 0 || canRefill) {
    return;
  }

  if (hasPayoffOrDiscardBuildMove(nextState, active)) {
    return;
  }

  if (checkAndApplyStalemate(nextState)) {
    return;
  }

  // Auto-end turn because Hand is empty and cannot be refilled, and no Payoff/Discard move exists.
  const opponent = getOpponent(active);
  nextState.log.push({
    type: 'auto_end_turn',
    player: active,
    text: `${playerName(active)} has no cards to play or discard — turn ends automatically.`,
  });

  nextState.activePlayer = opponent;
  nextState.turnNumber += 1;
  const drawn = drawUpTo(nextState, opponent, HAND_SIZE, shuffleFn);
  if (drawn > 0) {
    nextState.log.push({
      type: 'draw',
      player: opponent,
      text: `${playerName(opponent)} drew ${drawn} card${drawn === 1 ? '' : 's'}.`,
    });
  }

  // Check if opponent is also deadlocked (at most one check needed, no infinite loop).
  checkAndApplyStalemate(nextState);
}

/**
 * Create a brand-new Spite and Malice game state.
 * @param {{ seed?: number, shuffleFn?: (cards: any[]) => any[] }} [options]
 * @returns {any}
 */
export function createGame(options = {}) {
  const seed =
    typeof options.seed === 'number'
      ? options.seed >>> 0
      : Math.floor(Math.random() * 0xffffffff) >>> 0;

  const baseState = {
    status: GAME_STATUS.PLAYING,
    winner: null,
    endReason: null,
    activePlayer: PLAYERS.HUMAN,
    turnNumber: 1,
    rngState: seed,
    players: {
      [PLAYERS.HUMAN]: {
        payoff: [],
        hand: [],
        discards: Array.from({ length: DISCARD_PILE_COUNT }, () => []),
      },
      [PLAYERS.AI]: {
        payoff: [],
        hand: [],
        discards: Array.from({ length: DISCARD_PILE_COUNT }, () => []),
      },
    },
    buildPiles: Array.from({ length: BUILD_PILE_COUNT }, () => []),
    drawPile: [],
    completedPile: [],
    log: [],
  };

  const deck = performShuffle(createDoubleDeck(), baseState, options.shuffleFn);

  // Deal 20 Payoff cards each (pop from top of deck)
  for (let i = 0; i < PAYOFF_SIZE; i += 1) {
    baseState.players[PLAYERS.HUMAN].payoff.push(deck.pop());
  }
  for (let i = 0; i < PAYOFF_SIZE; i += 1) {
    baseState.players[PLAYERS.AI].payoff.push(deck.pop());
  }

  // Deal 5 Hand cards each
  for (let i = 0; i < HAND_SIZE; i += 1) {
    baseState.players[PLAYERS.HUMAN].hand.push(deck.pop());
  }
  for (let i = 0; i < HAND_SIZE; i += 1) {
    baseState.players[PLAYERS.AI].hand.push(deck.pop());
  }

  // Remaining 54 cards form the Draw Pile
  baseState.drawPile = deck;

  // Starting player: higher top Payoff card goes first (K highest, Q–A descending; Human wins ties)
  const humanTop = baseState.players[PLAYERS.HUMAN].payoff[PAYOFF_SIZE - 1];
  const aiTop = baseState.players[PLAYERS.AI].payoff[PAYOFF_SIZE - 1];
  baseState.activePlayer = aiTop.rank > humanTop.rank ? PLAYERS.AI : PLAYERS.HUMAN;

  const starterText =
    baseState.activePlayer === PLAYERS.HUMAN ? 'You go first.' : 'AI goes first.';
  baseState.log.push({
    type: 'start',
    player: baseState.activePlayer,
    text: `New game! Payoff tops: You ${formatCard(humanTop)} vs AI ${formatCard(aiTop)}. ${starterText}`,
  });

  return baseState;
}

/**
 * Pure state transition function. Applies a legal action and returns the next state.
 * Throws an Error if the action is illegal.
 * @param {any} state
 * @param {any} action
 * @param {{ shuffleFn?: (cards: any[]) => any[] }} [options]
 * @returns {any}
 */
export function applyAction(state, action, options = {}) {
  const validation = validateAction(state, action);
  if (!validation.valid) {
    throw new Error(validation.reason ?? 'Illegal move.');
  }

  const nextState = cloneState(state);
  const active = nextState.activePlayer;
  const player = nextState.players[active];

  if (action.type === ACTION_TYPES.PLAY_TO_BUILD) {
    const { source, buildIndex } = action;
    let card;
    let sourceLabel;

    if (source.type === SOURCE_TYPES.HAND) {
      [card] = player.hand.splice(source.index, 1);
      sourceLabel = 'Hand';
    } else if (source.type === SOURCE_TYPES.PAYOFF) {
      card = player.payoff.pop();
      sourceLabel = 'Payoff';
    } else {
      card = player.discards[source.index].pop();
      sourceLabel = `Discard ${source.index + 1}`;
    }

    const buildPile = nextState.buildPiles[buildIndex];
    const effectiveRank = buildPile.length + 1;
    const entry = { card, effectiveRank };
    buildPile.push(entry);

    nextState.log.push({
      type: 'play_to_build',
      player: active,
      text: `${playerName(active)} played ${formatBuildEntry(entry)} from ${sourceLabel} to Build ${buildIndex + 1}.`,
    });

    // AC6: Immediate Win if last Payoff card was placed
    if (source.type === SOURCE_TYPES.PAYOFF && player.payoff.length === 0) {
      nextState.status = GAME_STATUS.WON;
      nextState.winner = active;
      nextState.endReason = 'payoff_empty';
      nextState.log.push({
        type: 'game_over',
        player: active,
        text: `${playerName(active)} emptied their Payoff pile and won!`,
      });
      return nextState;
    }

    // AC2: Complete Build Pile immediately when it reaches effective rank 12
    if (effectiveRank === COMPLETE_RANK) {
      const completedCards = buildPile.map((e) => e.card);
      nextState.completedPile.push(...completedCards);
      nextState.buildPiles[buildIndex] = [];
      nextState.log.push({
        type: 'complete_build',
        player: active,
        text: `Build ${buildIndex + 1} completed (12 cards moved to Completed pile).`,
      });
    }

    // AC3: Mid-turn Refill triggers ONLY when the last card in Hand is played onto a Build Pile
    if (source.type === SOURCE_TYPES.HAND && player.hand.length === 0) {
      const drawn = drawUpTo(nextState, active, HAND_SIZE, options.shuffleFn);
      if (drawn > 0) {
        nextState.log.push({
          type: 'mid_turn_refill',
          player: active,
          text: `${playerName(active)} emptied Hand and drew ${drawn} card${drawn === 1 ? '' : 's'}.`,
        });
      }
    }

    // Check auto-end turn or stalemate if Hand is empty and cannot be refilled
    resolveAutoEndOrStalemate(nextState, options.shuffleFn);
    return nextState;
  }

  if (action.type === ACTION_TYPES.DISCARD) {
    const { handIndex, discardIndex } = action;
    const [card] = player.hand.splice(handIndex, 1);
    player.discards[discardIndex].push(card);

    nextState.log.push({
      type: 'discard',
      player: active,
      text: `${playerName(active)} discarded ${formatCard(card)} to Discard ${discardIndex + 1}.`,
    });

    // AC4 & AC7: Switch control immediately (NO mid-turn refill on discard)
    const opponent = getOpponent(active);
    nextState.activePlayer = opponent;
    nextState.turnNumber += 1;

    // Start of opponent's turn: draw up to 5 cards
    const drawn = drawUpTo(nextState, opponent, HAND_SIZE, options.shuffleFn);
    if (drawn > 0) {
      nextState.log.push({
        type: 'draw',
        player: opponent,
        text: `${playerName(opponent)} drew ${drawn} card${drawn === 1 ? '' : 's'}.`,
      });
    }

    // If opponent has 0 cards after draw and cannot play, handle auto-end or stalemate
    resolveAutoEndOrStalemate(nextState, options.shuffleFn);
    return nextState;
  }

  return nextState;
}
