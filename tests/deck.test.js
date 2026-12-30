import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDoubleDeck,
  createSeededRng,
  fisherYatesShuffle,
  shuffleWithRngState,
  createGame,
} from '../src/engine/index.js';

describe('Deck & Deterministic Shuffling', () => {
  it('creates two standard 52-card decks (104 cards, no Jokers, 8 of each rank)', () => {
    const deck = createDoubleDeck();
    assert.equal(deck.length, 104);

    const ids = new Set(deck.map((c) => c.id));
    assert.equal(ids.size, 104);

    const rankCounts = new Map();
    for (const card of deck) {
      assert.ok(card.rank >= 1 && card.rank <= 13, `Unexpected rank ${card.rank}`);
      rankCounts.set(card.rank, (rankCounts.get(card.rank) ?? 0) + 1);
    }
    assert.equal(rankCounts.size, 13);
    for (let r = 1; r <= 13; r += 1) {
      assert.equal(rankCounts.get(r), 8);
    }
  });

  it('produces identical shuffles for the same seed and different shuffles for different seeds', () => {
    const deck = createDoubleDeck();
    const s1 = shuffleWithRngState(deck, 12345);
    const s2 = shuffleWithRngState(deck, 12345);
    const s3 = shuffleWithRngState(deck, 54321);

    assert.deepEqual(s1.cards, s2.cards);
    assert.equal(s1.nextRngState, s2.nextRngState);
    assert.notDeepEqual(s1.cards, s3.cards);
  });

  it('supports injectable shuffleFn in createGame', () => {
    const identityShuffle = (cards) => cards.slice();
    const g1 = createGame({ shuffleFn: identityShuffle });
    const g2 = createGame({ shuffleFn: identityShuffle });
    assert.deepEqual(g1.players, g2.players);
    assert.deepEqual(g1.drawPile, g2.drawPile);
  });

  it('supports seeded PRNG helper with fisherYatesShuffle', () => {
    const arr = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const a = fisherYatesShuffle(arr, createSeededRng(42));
    const b = fisherYatesShuffle(arr, createSeededRng(42));
    assert.deepEqual(a, b);
    assert.equal(a.length, arr.length);
  });
});
