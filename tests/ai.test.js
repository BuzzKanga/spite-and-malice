import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTION_TYPES,
  GAME_STATUS,
  PLAYERS,
  SOURCE_TYPES,
  chooseAiAction,
} from '../src/engine/index.js';

function card(rank, suit = 'spades', id = `c-${rank}-${suit}-${Math.random()}`) {
  return { id, deckIndex: 0, suit, rank };
}

function makeBuildPile(ranks) {
  return ranks.map((r, idx) => ({ card: card(r, 'hearts', `b-${idx}-${r}`), effectiveRank: idx + 1 }));
}

function makeAiState({ aiPayoff, aiHand, aiDiscards = [[], [], [], []], buildPiles = [[], [], [], []] }) {
  return {
    status: GAME_STATUS.PLAYING,
    winner: null,
    endReason: null,
    activePlayer: PLAYERS.AI,
    turnNumber: 2,
    rngState: 7,
    players: {
      [PLAYERS.HUMAN]: {
        payoff: [card(10)],
        hand: [card(5)],
        discards: [[], [], [], []],
      },
      [PLAYERS.AI]: {
        payoff: aiPayoff,
        hand: aiHand,
        discards: aiDiscards,
      },
    },
    buildPiles,
    drawPile: [card(8), card(9)],
    completedPile: [],
    log: [],
  };
}

describe('Simple AI Policy (spec.md Section 5)', () => {
  it('Priority 1: plays AI Payoff card to a Build Pile when legal', () => {
    const state = makeAiState({
      aiPayoff: [card(9), card(3)], // top is 3
      aiHand: [card(1), card(2)],
      buildPiles: [[], makeBuildPile([1, 2]), [], []],
    });

    const action = chooseAiAction(state);
    assert.deepEqual(action, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.PAYOFF },
      buildIndex: 1,
    });
  });

  it('Priority 2: advances a Build Pile toward unlocking AI Payoff when bridgeable', () => {
    // Payoff is 4; Build 0 is empty, Build 1 is at 1; Hand has 2 and 3, plus a 6 playable on Build 2 (at 5)
    // Bridge 2 -> 3 unlocks Payoff 4 on Build 1, taking priority over playing 6 on Build 2
    const state = makeAiState({
      aiPayoff: [card(4)],
      aiHand: [card(6), card(2), card(3)],
      buildPiles: [[], makeBuildPile([1]), makeBuildPile([1, 2, 3, 4, 5]), []],
    });

    const action = chooseAiAction(state);
    assert.deepEqual(action, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.HAND, index: 1 }, // 2
      buildIndex: 1,
    });
  });

  it('Priority 2 (via Discard): uses a visible Discard card to bridge toward Payoff', () => {
    // Payoff is 4; Build 0 is at 1; Discard 2 top is 2, Hand has 3
    const state = makeAiState({
      aiPayoff: [card(4)],
      aiHand: [card(3), card(9)],
      aiDiscards: [[], [], [card(2)], []],
      buildPiles: [makeBuildPile([1]), [], [], []],
    });

    const action = chooseAiAction(state);
    assert.deepEqual(action, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.DISCARD, index: 2 },
      buildIndex: 0,
    });
  });

  it('Priority 3: plays non-wild Hand card to Build Pile, preferring lowest effective rank', () => {
    // Payoff is 11 (unbridgeable); Hand has 6 (playable on build 0 at 5) and A (playable on empty build 1)
    const state = makeAiState({
      aiPayoff: [card(11)],
      aiHand: [card(6), card(1), card(9)],
      buildPiles: [makeBuildPile([1, 2, 3, 4, 5]), [], [], []],
    });

    const action = chooseAiAction(state);
    assert.deepEqual(action, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.HAND, index: 1 }, // Ace (effective rank 1 < 6)
      buildIndex: 1,
    });
  });

  it('Priority 4: plays non-wild Discard card to Build Pile when no Hand build move exists', () => {
    const state = makeAiState({
      aiPayoff: [card(11)],
      aiHand: [card(8), card(9)],
      aiDiscards: [[], [card(2)], [], []],
      buildPiles: [makeBuildPile([1]), [], [], []],
    });

    const action = chooseAiAction(state);
    assert.deepEqual(action, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.DISCARD, index: 1 },
      buildIndex: 0,
    });
  });

  it('Priority 5a: plays a wild King if doing so unlocks the Payoff card this turn', () => {
    // Payoff is 4; Build 0 is at 2; Hand has K (bridges rank 3 to unlock 4) and 9
    const state = makeAiState({
      aiPayoff: [card(4)],
      aiHand: [card(13), card(9)],
      buildPiles: [makeBuildPile([1, 2]), [], [], []],
    });

    const action = chooseAiAction(state);
    assert.deepEqual(action, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.HAND, index: 0 },
      buildIndex: 0,
    });
  });

  it('Priority 5b: does NOT play a single wild King if it does not unlock Payoff', () => {
    // Payoff is 10; Build 0 is at 2; Hand has 1 King and a 7 -> should discard 7, not waste K
    const state = makeAiState({
      aiPayoff: [card(10)],
      aiHand: [card(13), card(7)],
      buildPiles: [makeBuildPile([1, 2]), [], [], []],
    });

    const action = chooseAiAction(state);
    assert.equal(action.type, ACTION_TYPES.DISCARD);
    assert.equal(action.handIndex, 1); // discards 7, preserves K
  });

  it('Priority 5c: plays a wild King when no other Build move exists and Hand has 2+ Kings', () => {
    const state = makeAiState({
      aiPayoff: [card(10)],
      aiHand: [card(13), card(13), card(7)],
      buildPiles: [makeBuildPile([1, 2]), [], [], []],
    });

    const action = chooseAiAction(state);
    assert.deepEqual(action, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.HAND, index: 0 },
      buildIndex: 0, // highest effective rank build pile
    });
  });

  it('Priority 6: discards avoiding A and K unless forced, preferring matching/descending/empty slots', () => {
    // Hand has A, K, 6; Discard 0 has 7 (descending for 6), Discard 1 has 6 (matching for 6)
    const state = makeAiState({
      aiPayoff: [card(12)],
      aiHand: [card(1), card(13), card(6)],
      aiDiscards: [[card(7)], [card(6)], [], []],
      buildPiles: [makeBuildPile([1, 2]), makeBuildPile([1, 2]), makeBuildPile([1, 2]), makeBuildPile([1, 2])],
    });

    const action = chooseAiAction(state);
    assert.deepEqual(action, {
      type: ACTION_TYPES.DISCARD,
      handIndex: 2, // 6 (avoids A and K)
      discardIndex: 1, // matching rank 6
    });

    // Forced to discard A or K when Hand has only A and K (and no empty builds for A, only 1 K)
    const forcedState = makeAiState({
      aiPayoff: [card(12)],
      aiHand: [card(13), card(1)],
      aiDiscards: [[card(5)], [], [], []],
      buildPiles: [makeBuildPile([1, 2]), makeBuildPile([1, 2]), makeBuildPile([1, 2]), makeBuildPile([1, 2])],
    });

    const forcedAction = chooseAiAction(forcedState);
    assert.equal(forcedAction.type, ACTION_TYPES.DISCARD);
    assert.equal(forcedAction.handIndex, 1); // prefers discarding A before K
  });
});
