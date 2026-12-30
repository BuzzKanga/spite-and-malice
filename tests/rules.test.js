import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTION_TYPES,
  PLAYERS,
  SOURCE_TYPES,
  canPlayOnBuild,
  formatBuildEntry,
  getEffectiveBuildRank,
  getLegalTargets,
  validateAction,
} from '../src/engine/index.js';

function card(rank, suit = 'spades', id = `c-${rank}-${suit}`) {
  return { id, deckIndex: 0, suit, rank };
}

function makeBuildPile(ranks) {
  return ranks.map((r, idx) => ({ card: card(r, 'hearts', `b-${idx}`), effectiveRank: idx + 1 }));
}

function makeCustomState(overrides = {}) {
  return {
    status: 'playing',
    winner: null,
    endReason: null,
    activePlayer: PLAYERS.HUMAN,
    turnNumber: 1,
    rngState: 1,
    players: {
      [PLAYERS.HUMAN]: {
        payoff: [card(5)],
        hand: [card(1), card(4), card(13)],
        discards: [[card(2)], [], [], []],
      },
      [PLAYERS.AI]: {
        payoff: [card(6)],
        hand: [card(7)],
        discards: [[], [], [], []],
      },
    },
    buildPiles: [[], makeBuildPile([1]), makeBuildPile([1, 2, 3]), []],
    drawPile: [],
    completedPile: [],
    log: [],
    ...overrides,
  };
}

describe('Rules & Legality Checks', () => {
  it('accepts only A or K on an empty Build Pile', () => {
    const empty = [];
    assert.equal(canPlayOnBuild(card(1), empty), true);
    assert.equal(canPlayOnBuild(card(13), empty), true);
    for (let r = 2; r <= 12; r += 1) {
      assert.equal(canPlayOnBuild(card(r), empty), false);
    }
  });

  it('accepts next sequential rank or K on a non-empty Build Pile regardless of suit', () => {
    const pile = makeBuildPile([1, 2, 13]); // effective rank 3
    assert.equal(getEffectiveBuildRank(pile), 3);
    assert.equal(canPlayOnBuild(card(4, 'clubs'), pile), true);
    assert.equal(canPlayOnBuild(card(4, 'diamonds'), pile), true);
    assert.equal(canPlayOnBuild(card(13, 'hearts'), pile), true);
    assert.equal(canPlayOnBuild(card(3), pile), false);
    assert.equal(canPlayOnBuild(card(5), pile), false);
  });

  it('formats wild Kings with their effective numeric rank (e.g. K (4))', () => {
    assert.equal(formatBuildEntry({ card: card(13), effectiveRank: 1 }), 'K (1)');
    assert.equal(formatBuildEntry({ card: card(13), effectiveRank: 4 }), 'K (4)');
    assert.equal(formatBuildEntry({ card: card(1), effectiveRank: 1 }), 'A');
    assert.equal(formatBuildEntry({ card: card(12), effectiveRank: 12 }), 'Q');
  });

  it('returns legal Build and Discard targets for Hand, but only Build targets for Payoff and Discard', () => {
    const state = makeCustomState();

    // Hand[0] is Ace -> legal on empty builds 0 and 3, and all 4 discards
    assert.deepEqual(getLegalTargets(state, { type: SOURCE_TYPES.HAND, index: 0 }), {
      buildPiles: [0, 3],
      discardPiles: [0, 1, 2, 3],
    });

    // Hand[1] is 4 -> legal on build 2 (rank 3) and all 4 discards
    assert.deepEqual(getLegalTargets(state, { type: SOURCE_TYPES.HAND, index: 1 }), {
      buildPiles: [2],
      discardPiles: [0, 1, 2, 3],
    });

    // Hand[2] is K -> legal on all 4 builds and all 4 discards
    assert.deepEqual(getLegalTargets(state, { type: SOURCE_TYPES.HAND, index: 2 }), {
      buildPiles: [0, 1, 2, 3],
      discardPiles: [0, 1, 2, 3],
    });

    // Payoff top is 5 -> no legal builds, cannot discard
    assert.deepEqual(getLegalTargets(state, { type: SOURCE_TYPES.PAYOFF }), {
      buildPiles: [],
      discardPiles: [],
    });

    // Discard 0 top is 2 -> legal on build 1 (rank 1), cannot discard
    assert.deepEqual(getLegalTargets(state, { type: SOURCE_TYPES.DISCARD, index: 0 }), {
      buildPiles: [1],
      discardPiles: [],
    });
  });

  it('rejects illegal actions cleanly via validateAction', () => {
    const state = makeCustomState();

    // Wrong rank on build pile
    assert.equal(
      validateAction(state, {
        type: ACTION_TYPES.PLAY_TO_BUILD,
        source: { type: SOURCE_TYPES.HAND, index: 1 }, // 4
        buildIndex: 0, // empty
      }).valid,
      false,
    );

    // Out of bounds hand discard
    assert.equal(
      validateAction(state, {
        type: ACTION_TYPES.DISCARD,
        handIndex: 99,
        discardIndex: 0,
      }).valid,
      false,
    );

    // Action when game is over
    const finished = makeCustomState({ status: 'won', winner: PLAYERS.HUMAN });
    assert.equal(
      validateAction(finished, {
        type: ACTION_TYPES.DISCARD,
        handIndex: 0,
        discardIndex: 0,
      }).valid,
      false,
    );
  });
});
