import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTION_TYPES,
  GAME_STATUS,
  PLAYERS,
  SOURCE_TYPES,
  applyAction,
  chooseAiAction,
  createGame,
} from '../src/engine/index.js';

function card(rank, suit = 'spades', id = `c-${rank}-${suit}-${Math.random()}`) {
  return { id, deckIndex: 0, suit, rank };
}

function makeBuildPile(ranks) {
  return ranks.map((r, idx) => ({ card: card(r, 'hearts', `b-${idx}-${r}`), effectiveRank: idx + 1 }));
}

function makeState(overrides = {}) {
  return {
    status: GAME_STATUS.PLAYING,
    winner: null,
    endReason: null,
    activePlayer: PLAYERS.HUMAN,
    turnNumber: 1,
    rngState: 99,
    players: {
      [PLAYERS.HUMAN]: {
        payoff: [card(9), card(8)],
        hand: [card(1), card(2), card(3), card(4), card(5)],
        discards: [[], [], [], []],
      },
      [PLAYERS.AI]: {
        payoff: [card(10), card(7)],
        hand: [card(6), card(7), card(8), card(9), card(10)],
        discards: [[], [], [], []],
      },
    },
    buildPiles: [[], [], [], []],
    drawPile: [card(11), card(12), card(1), card(2), card(3), card(4)],
    completedPile: [],
    log: [],
    ...overrides,
  };
}

describe('State Transitions & Acceptance Criteria (AC1–AC9)', () => {
  it('AC1 (Initial Deal): deals 20 Payoff, 5 Hand, 4 empty Discards each, 4 empty Builds, 54 Draw', () => {
    const state = createGame({ seed: 2026 });

    assert.equal(state.players[PLAYERS.HUMAN].payoff.length, 20);
    assert.equal(state.players[PLAYERS.AI].payoff.length, 20);
    assert.equal(state.players[PLAYERS.HUMAN].hand.length, 5);
    assert.equal(state.players[PLAYERS.AI].hand.length, 5);
    assert.equal(state.players[PLAYERS.HUMAN].discards.length, 4);
    assert.equal(state.players[PLAYERS.AI].discards.length, 4);
    for (let i = 0; i < 4; i += 1) {
      assert.equal(state.players[PLAYERS.HUMAN].discards[i].length, 0);
      assert.equal(state.players[PLAYERS.AI].discards[i].length, 0);
      assert.equal(state.buildPiles[i].length, 0);
    }
    assert.equal(state.drawPile.length, 54);
    assert.equal(state.completedPile.length, 0);
  });

  it('Starting Player: higher top Payoff goes first (K highest, Q–A descending; Human wins ties)', () => {
    // Build a custom 104-card deck where pop() deals Human payoff (20), then AI payoff (20), etc.
    // Top of Human payoff is index 103 - 19 = 84; Top of AI payoff is index 103 - 39 = 64.
    const makeDeckWithTops = (humanTopRank, aiTopRank) => {
      const deck = Array.from({ length: 104 }, (_, i) => card((i % 12) + 1, 'spades', `d-${i}`));
      deck[84] = card(humanTopRank, 'hearts', 'human-top');
      deck[64] = card(aiTopRank, 'clubs', 'ai-top');
      return deck;
    };

    // AI has K (13) vs Human Q (12) -> AI goes first
    const aiFirst = createGame({ shuffleFn: () => makeDeckWithTops(12, 13) });
    assert.equal(aiFirst.activePlayer, PLAYERS.AI);

    // Human has Q (12) vs AI A (1) -> Human goes first
    const humanFirst = createGame({ shuffleFn: () => makeDeckWithTops(12, 1) });
    assert.equal(humanFirst.activePlayer, PLAYERS.HUMAN);

    // Tie: both have 7 -> Human goes first
    const tie = createGame({ shuffleFn: () => makeDeckWithTops(7, 7) });
    assert.equal(tie.activePlayer, PLAYERS.HUMAN);
  });

  it('AC2 (Wild King & Completion): K on rank 11 clears Build Pile into Completed Pile', () => {
    const state = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(9)],
          hand: [card(13), card(5)],
          discards: [[], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10)],
          hand: [card(6)],
          discards: [[], [], [], []],
        },
      },
      buildPiles: [makeBuildPile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), [], [], []],
    });

    const next = applyAction(state, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.HAND, index: 0 },
      buildIndex: 0,
    });

    assert.equal(next.buildPiles[0].length, 0);
    assert.equal(next.completedPile.length, 12);
    assert.equal(next.activePlayer, PLAYERS.HUMAN);
  });

  it('AC3 (Mid-turn Refill): playing last Hand card to Build Pile draws up to 5 and keeps turn', () => {
    const state = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(9)],
          hand: [card(1)],
          discards: [[], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10)],
          hand: [card(6)],
          discards: [[], [], [], []],
        },
      },
      drawPile: [card(2), card(3), card(4), card(5), card(6), card(7)],
    });

    const next = applyAction(state, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.HAND, index: 0 },
      buildIndex: 0,
    });

    assert.equal(next.players[PLAYERS.HUMAN].hand.length, 5);
    assert.equal(next.drawPile.length, 1);
    assert.equal(next.activePlayer, PLAYERS.HUMAN);
  });

  it('AC4 (Turn End): discarding a Hand card places it on top of Discard Pile and switches control', () => {
    const cardToDiscard = card(5, 'diamonds', 'disc-5');
    const state = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(9)],
          hand: [card(2), cardToDiscard],
          discards: [[card(8)], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10)],
          hand: [card(6), card(7), card(8)],
          discards: [[], [], [], []],
        },
      },
      drawPile: [card(1), card(2), card(3)],
    });

    const next = applyAction(state, {
      type: ACTION_TYPES.DISCARD,
      handIndex: 1,
      discardIndex: 0,
    });

    assert.equal(next.players[PLAYERS.HUMAN].hand.length, 1);
    assert.equal(next.players[PLAYERS.HUMAN].discards[0].length, 2);
    assert.equal(next.players[PLAYERS.HUMAN].discards[0][1].id, 'disc-5');
    assert.equal(next.activePlayer, PLAYERS.AI);
    // AI drew 2 cards at start of its turn (from 3 to 5)
    assert.equal(next.players[PLAYERS.AI].hand.length, 5);
    assert.equal(next.drawPile.length, 1);
  });

  it('AC5 (Deck Reshuffle): draws remaining 1 card, reshuffles 12 Completed cards into Draw, draws 2 more', () => {
    const remainingCard = card(12, 'clubs', 'last-draw');
    const completed = Array.from({ length: 12 }, (_, i) => card(i + 1, 'hearts', `comp-${i}`));
    const state = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(9)],
          hand: [card(4), card(5)],
          discards: [[], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10)],
          hand: [card(6), card(7)], // needs 3 cards on turn start
          discards: [[], [], [], []],
        },
      },
      drawPile: [remainingCard],
      completedPile: completed,
    });

    const next = applyAction(
      state,
      { type: ACTION_TYPES.DISCARD, handIndex: 0, discardIndex: 0 },
      { shuffleFn: (cards) => cards.slice() },
    );

    assert.equal(next.activePlayer, PLAYERS.AI);
    assert.equal(next.players[PLAYERS.AI].hand.length, 5);
    assert.equal(next.players[PLAYERS.AI].hand[2].id, 'last-draw');
    assert.equal(next.completedPile.length, 0);
    assert.equal(next.drawPile.length, 10);
  });

  it('AC6 (Immediate Win): playing last Payoff card to Build Pile ends game immediately', () => {
    const state = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(1)],
          hand: [card(4), card(5)],
          discards: [[], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10)],
          hand: [card(6)],
          discards: [[], [], [], []],
        },
      },
    });

    const next = applyAction(state, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.PAYOFF },
      buildIndex: 0,
    });

    assert.equal(next.status, GAME_STATUS.WON);
    assert.equal(next.winner, PLAYERS.HUMAN);
    assert.equal(next.endReason, 'payoff_empty');
    assert.equal(next.players[PLAYERS.HUMAN].payoff.length, 0);
  });

  it('AC7 (Discard Last Hand Card — No Mid-turn Refill): Hand stays 0, Draw unchanged, turn switches, draws 5 next turn', () => {
    const state = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(9)],
          hand: [card(5)], // last card in Hand
          discards: [[], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10)],
          hand: [card(6), card(7), card(8), card(9), card(10)], // already 5 cards
          discards: [[], [], [], []],
        },
      },
      drawPile: [card(1), card(2), card(3), card(4), card(5), card(6)],
    });

    const afterHumanDiscard = applyAction(state, {
      type: ACTION_TYPES.DISCARD,
      handIndex: 0,
      discardIndex: 0,
    });

    assert.equal(afterHumanDiscard.players[PLAYERS.HUMAN].hand.length, 0);
    assert.equal(afterHumanDiscard.drawPile.length, 6); // unchanged!
    assert.equal(afterHumanDiscard.activePlayer, PLAYERS.AI);

    // AI discards -> Human's next turn starts and Human draws 5 cards
    const afterAiDiscard = applyAction(afterHumanDiscard, {
      type: ACTION_TYPES.DISCARD,
      handIndex: 0,
      discardIndex: 0,
    });

    assert.equal(afterAiDiscard.activePlayer, PLAYERS.HUMAN);
    assert.equal(afterAiDiscard.players[PLAYERS.HUMAN].hand.length, 5);
    assert.equal(afterAiDiscard.drawPile.length, 1);
  });

  it('AC8 (Double-Empty Deck Stalemate): declares winner with fewer Payoff cards, or Draw on tie', () => {
    // Case 1: Human has fewer Payoff cards (1 vs 2) -> Human wins on stalemate
    const stateHumanAhead = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(9)],
          hand: [card(5)], // will discard this last card
          discards: [[], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10), card(8)],
          hand: [],
          discards: [[card(7)], [], [], []],
        },
      },
      buildPiles: [[], [], [], []],
      drawPile: [],
      completedPile: [],
    });

    const endedHuman = applyAction(stateHumanAhead, {
      type: ACTION_TYPES.DISCARD,
      handIndex: 0,
      discardIndex: 0,
    });

    assert.equal(endedHuman.status, GAME_STATUS.WON);
    assert.equal(endedHuman.winner, PLAYERS.HUMAN);
    assert.equal(endedHuman.endReason, 'stalemate_fewer_payoff');

    // Case 2: Equal Payoff count (2 vs 2) -> Draw
    const stateTied = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(9), card(6)],
          hand: [card(5)],
          discards: [[], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10), card(8)],
          hand: [],
          discards: [[card(7)], [], [], []],
        },
      },
      buildPiles: [[], [], [], []],
      drawPile: [],
      completedPile: [],
    });

    const endedDraw = applyAction(stateTied, {
      type: ACTION_TYPES.DISCARD,
      handIndex: 0,
      discardIndex: 0,
    });

    assert.equal(endedDraw.status, GAME_STATUS.DRAW);
    assert.equal(endedDraw.winner, null);
    assert.equal(endedDraw.endReason, 'stalemate_draw');

    // Case 3: Opponent STILL has a legal Payoff play -> NOT a stalemate!
    const stateNotStalemate = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(9)],
          hand: [card(5)],
          discards: [[], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10), card(1)], // Ace is playable on empty Build pile!
          hand: [],
          discards: [[], [], [], []],
        },
      },
      buildPiles: [[], [], [], []],
      drawPile: [],
      completedPile: [],
    });

    const continues = applyAction(stateNotStalemate, {
      type: ACTION_TYPES.DISCARD,
      handIndex: 0,
      discardIndex: 0,
    });

    assert.equal(continues.status, GAME_STATUS.PLAYING);
    assert.equal(continues.activePlayer, PLAYERS.AI);
  });

  it('AC9 (Consecutive Wild Kings): K on K (1) advances effective rank to 2 (K (2)), requiring 3 or K next', () => {
    const state = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(9)],
          hand: [card(13), card(3), card(2)],
          discards: [[], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10)],
          hand: [card(6)],
          discards: [[], [], [], []],
        },
      },
      buildPiles: [makeBuildPile([13]), [], [], []], // K (1)
    });

    const afterSecondKing = applyAction(state, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.HAND, index: 0 }, // K
      buildIndex: 0,
    });

    assert.equal(afterSecondKing.buildPiles[0].length, 2);
    assert.equal(afterSecondKing.buildPiles[0][1].effectiveRank, 2);
    assert.equal(afterSecondKing.buildPiles[0][1].card.rank, 13);

    // 2 should be rejected on build 0 now
    assert.throws(() =>
      applyAction(afterSecondKing, {
        type: ACTION_TYPES.PLAY_TO_BUILD,
        source: { type: SOURCE_TYPES.HAND, index: 1 }, // 2
        buildIndex: 0,
      }),
    );

    // 3 should be accepted on build 0 now
    const afterThree = applyAction(afterSecondKing, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.HAND, index: 0 }, // 3
      buildIndex: 0,
    });
    assert.equal(afterThree.buildPiles[0].length, 3);
    assert.equal(afterThree.buildPiles[0][2].effectiveRank, 3);
  });

  it('Auto-ends turn when Hand is empty after playing to Build Pile and Draw+Completed are empty (opponent still has cards)', () => {
    const state = makeState({
      players: {
        [PLAYERS.HUMAN]: {
          payoff: [card(9)],
          hand: [card(1)],
          discards: [[], [], [], []],
        },
        [PLAYERS.AI]: {
          payoff: [card(10)],
          hand: [card(6)],
          discards: [[], [], [], []],
        },
      },
      drawPile: [],
      completedPile: [],
    });

    const next = applyAction(state, {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.HAND, index: 0 },
      buildIndex: 0,
    });

    assert.equal(next.status, GAME_STATUS.PLAYING);
    assert.equal(next.players[PLAYERS.HUMAN].hand.length, 0);
    assert.equal(next.activePlayer, PLAYERS.AI);
  });

  it('Full-game simulation preserves 104 cards on every turn and terminates cleanly', () => {
    const countAllCards = (s) => {
      const pCount = (p) =>
        p.payoff.length +
        p.hand.length +
        p.discards.reduce((sum, pile) => sum + pile.length, 0);
      const builds = s.buildPiles.reduce((sum, pile) => sum + pile.length, 0);
      return (
        pCount(s.players[PLAYERS.HUMAN]) +
        pCount(s.players[PLAYERS.AI]) +
        builds +
        s.drawPile.length +
        s.completedPile.length
      );
    };

    for (let seed = 1; seed <= 10; seed += 1) {
      let state = createGame({ seed });
      let steps = 0;
      while (state.status === GAME_STATUS.PLAYING && steps < 3000) {
        assert.equal(countAllCards(state), 104, `Card count drifted on seed ${seed} step ${steps}`);
        const action = chooseAiAction(state);
        assert.ok(action, `Expected legal action on seed ${seed} step ${steps}`);
        state = applyAction(state, action);
        steps += 1;
      }
      assert.equal(countAllCards(state), 104);
      assert.notEqual(state.status, GAME_STATUS.PLAYING, `Seed ${seed} did not terminate within 3000 steps`);
    }
  });
});
