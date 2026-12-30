/**
 * Deterministic Simple AI Policy per spec.md Section 5.
 * Pure, DOM-free module.
 */

import {
  ACTION_TYPES,
  BUILD_PILE_COUNT,
  DISCARD_PILE_COUNT,
  GAME_STATUS,
  SOURCE_TYPES,
  WILD_RANK,
} from './constants.js';
import {
  canPlayOnBuild,
  getCardAtSource,
  getEffectiveBuildRank,
  isWild,
} from './rules.js';

/**
 * Pick the preferred Build Pile index among legal candidates:
 * highest effective rank first, tie-breaking by lowest slot index (0–3).
 * @param {any} state
 * @param {number[]} buildIndices
 * @returns {number}
 */
function pickPreferredBuildIndex(state, buildIndices) {
  return buildIndices
    .slice()
    .sort((a, b) => {
      const rankDiff = getEffectiveBuildRank(state.buildPiles[b]) - getEffectiveBuildRank(state.buildPiles[a]);
      return rankDiff !== 0 ? rankDiff : a - b;
    })[0];
}

/**
 * Find a bridge plan from a Build Pile's current effective rank up to `targetRank - 1`
 * using the AI's Hand and visible Discard piles (respecting Discard LIFO order).
 * Returns the first move of the bridge if bridgeable, or null otherwise.
 *
 * @param {any} playerState
 * @param {number} startRank Current effective rank of the Build Pile (0..11)
 * @param {number} targetRank Rank of the AI's Payoff top card (1..12)
 * @param {boolean} allowWilds Whether wild Kings may be used in the bridge
 * @returns {{ source: { type: string, index: number }, usesWildFirst: boolean, wildCount: number } | null}
 */
function findBridgeFirstMove(playerState, startRank, targetRank, allowWilds) {
  if (startRank >= targetRank - 1) {
    return null;
  }

  // Clone mutable copies of available hand and discard piles for simulation
  const handUsed = new Array(playerState.hand.length).fill(false);
  const discardTopIdx = playerState.discards.map((pile) => pile.length - 1);

  /** @type {{ type: string, index: number } | null} */
  let firstSource = null;
  let usesWildFirst = false;
  let wildCount = 0;

  for (let neededRank = startRank + 1; neededRank < targetRank; neededRank += 1) {
    /** @type {{ type: string, index: number } | null} */
    let chosen = null;
    let chosenWild = false;

    // 1. Prefer exact non-wild match in Hand (lowest index)
    for (let h = 0; h < playerState.hand.length; h += 1) {
      if (!handUsed[h] && playerState.hand[h].rank === neededRank) {
        chosen = { type: SOURCE_TYPES.HAND, index: h };
        handUsed[h] = true;
        break;
      }
    }

    // 2. Otherwise exact non-wild match on top of any Discard pile (lowest index)
    if (!chosen) {
      for (let d = 0; d < DISCARD_PILE_COUNT; d += 1) {
        const topIdx = discardTopIdx[d];
        if (topIdx >= 0 && playerState.discards[d][topIdx].rank === neededRank) {
          chosen = { type: SOURCE_TYPES.DISCARD, index: d };
          discardTopIdx[d] -= 1;
          break;
        }
      }
    }

    // 3. Otherwise, if wilds are allowed, use a King from Hand or Discard top
    if (!chosen && allowWilds) {
      for (let h = 0; h < playerState.hand.length; h += 1) {
        if (!handUsed[h] && isWild(playerState.hand[h])) {
          chosen = { type: SOURCE_TYPES.HAND, index: h };
          handUsed[h] = true;
          chosenWild = true;
          wildCount += 1;
          break;
        }
      }
    }

    if (!chosen && allowWilds) {
      for (let d = 0; d < DISCARD_PILE_COUNT; d += 1) {
        const topIdx = discardTopIdx[d];
        if (topIdx >= 0 && isWild(playerState.discards[d][topIdx])) {
          chosen = { type: SOURCE_TYPES.DISCARD, index: d };
          discardTopIdx[d] -= 1;
          chosenWild = true;
          wildCount += 1;
          break;
        }
      }
    }

    if (!chosen) {
      return null;
    }

    if (!firstSource) {
      firstSource = chosen;
      usesWildFirst = chosenWild;
    }
  }

  return firstSource ? { source: firstSource, usesWildFirst, wildCount } : null;
}

/**
 * Find the best bridge move toward unlocking the AI's Payoff top card.
 * @param {any} state
 * @param {boolean} allowWilds
 * @returns {{ type: string, source: { type: string, index: number }, buildIndex: number } | null}
 */
function findBestPayoffBridgeAction(state, allowWilds) {
  const player = state.players[state.activePlayer];
  const payoffTop = getCardAtSource(player, { type: SOURCE_TYPES.PAYOFF });
  if (!payoffTop || isWild(payoffTop)) {
    return null;
  }

  const candidates = [];
  for (let b = 0; b < BUILD_PILE_COUNT; b += 1) {
    const startRank = getEffectiveBuildRank(state.buildPiles[b]);
    if (startRank >= payoffTop.rank - 1) {
      continue;
    }
    const plan = findBridgeFirstMove(player, startRank, payoffTop.rank, allowWilds);
    if (plan) {
      candidates.push({
        buildIndex: b,
        gap: payoffTop.rank - 1 - startRank,
        wildCount: plan.wildCount,
        usesWildFirst: plan.usesWildFirst,
        source: plan.source,
      });
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  // Prefer fewest wilds used, then shortest gap (closest to payoff), then non-wild first, then lowest buildIndex
  candidates.sort((a, b) => {
    if (a.wildCount !== b.wildCount) return a.wildCount - b.wildCount;
    if (a.gap !== b.gap) return a.gap - b.gap;
    if (a.usesWildFirst !== b.usesWildFirst) return a.usesWildFirst ? 1 : -1;
    return a.buildIndex - b.buildIndex;
  });

  const best = candidates[0];
  return {
    type: ACTION_TYPES.PLAY_TO_BUILD,
    source: best.source,
    buildIndex: best.buildIndex,
  };
}

/**
 * Choose the AI's next deterministic action according to spec.md Section 5.
 * Returns null if the game is over or no legal action exists.
 * @param {any} state
 * @returns {any | null}
 */
export function chooseAiAction(state) {
  if (!state || state.status !== GAME_STATUS.PLAYING) {
    return null;
  }

  const player = state.players[state.activePlayer];

  // Priority 1: Play the AI's Payoff card to a Build Pile (if legal).
  const payoffTop = getCardAtSource(player, { type: SOURCE_TYPES.PAYOFF });
  if (payoffTop) {
    const legalBuilds = [];
    for (let b = 0; b < BUILD_PILE_COUNT; b += 1) {
      if (canPlayOnBuild(payoffTop, state.buildPiles[b])) {
        legalBuilds.push(b);
      }
    }
    if (legalBuilds.length > 0) {
      return {
        type: ACTION_TYPES.PLAY_TO_BUILD,
        source: { type: SOURCE_TYPES.PAYOFF },
        buildIndex: pickPreferredBuildIndex(state, legalBuilds),
      };
    }
  }

  // Priority 2: Play a Hand or Discard card that advances a Build Pile toward unlocking
  // the AI's current Payoff rank (when the gap is bridgeable with cards visible to the AI).
  // Try non-wild bridge first, then bridge using wild Kings (consistent with Priority 5).
  const nonWildBridge = findBestPayoffBridgeAction(state, false);
  if (nonWildBridge) {
    return nonWildBridge;
  }
  const wildBridge = findBestPayoffBridgeAction(state, true);
  if (wildBridge) {
    return wildBridge;
  }

  // Priority 3: Play any non-wild card from Hand to a Build Pile
  // (prefer lowest effective rank to keep flexibility).
  const handBuildMoves = [];
  for (let h = 0; h < player.hand.length; h += 1) {
    const card = player.hand[h];
    if (isWild(card)) continue;
    for (let b = 0; b < BUILD_PILE_COUNT; b += 1) {
      if (canPlayOnBuild(card, state.buildPiles[b])) {
        handBuildMoves.push({
          handIndex: h,
          buildIndex: b,
          effectiveRank: getEffectiveBuildRank(state.buildPiles[b]) + 1,
        });
      }
    }
  }
  if (handBuildMoves.length > 0) {
    handBuildMoves.sort((a, b) => {
      if (a.effectiveRank !== b.effectiveRank) return a.effectiveRank - b.effectiveRank;
      if (a.buildIndex !== b.buildIndex) return a.buildIndex - b.buildIndex;
      return a.handIndex - b.handIndex;
    });
    return {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.HAND, index: handBuildMoves[0].handIndex },
      buildIndex: handBuildMoves[0].buildIndex,
    };
  }

  // Priority 4: Play any non-wild card from Discard to a Build Pile.
  const discardBuildMoves = [];
  for (let d = 0; d < DISCARD_PILE_COUNT; d += 1) {
    const card = getCardAtSource(player, { type: SOURCE_TYPES.DISCARD, index: d });
    if (!card || isWild(card)) continue;
    for (let b = 0; b < BUILD_PILE_COUNT; b += 1) {
      if (canPlayOnBuild(card, state.buildPiles[b])) {
        discardBuildMoves.push({
          discardIndex: d,
          buildIndex: b,
          effectiveRank: getEffectiveBuildRank(state.buildPiles[b]) + 1,
        });
      }
    }
  }
  if (discardBuildMoves.length > 0) {
    discardBuildMoves.sort((a, b) => {
      if (a.effectiveRank !== b.effectiveRank) return a.effectiveRank - b.effectiveRank;
      if (a.discardIndex !== b.discardIndex) return a.discardIndex - b.discardIndex;
      return a.buildIndex - b.buildIndex;
    });
    return {
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: { type: SOURCE_TYPES.DISCARD, index: discardBuildMoves[0].discardIndex },
      buildIndex: discardBuildMoves[0].buildIndex,
    };
  }

  // Priority 5: Play a wild King from Hand or Discard to a Build Pile ONLY IF
  // doing so enables playing the Payoff card this turn (handled above), OR
  // no other Build move exists and Hand has 2+ Kings.
  const handKingIndices = [];
  for (let h = 0; h < player.hand.length; h += 1) {
    if (isWild(player.hand[h])) {
      handKingIndices.push(h);
    }
  }
  if (handKingIndices.length >= 2) {
    const legalBuilds = [];
    for (let b = 0; b < BUILD_PILE_COUNT; b += 1) {
      if (canPlayOnBuild(player.hand[handKingIndices[0]], state.buildPiles[b])) {
        legalBuilds.push(b);
      }
    }
    if (legalBuilds.length > 0) {
      return {
        type: ACTION_TYPES.PLAY_TO_BUILD,
        source: { type: SOURCE_TYPES.HAND, index: handKingIndices[0] },
        buildIndex: pickPreferredBuildIndex(state, legalBuilds),
      };
    }
  }

  // Priority 6: End Turn Discard — discard 1 card from Hand to a Discard Pile.
  // - Avoid discarding A (1) or K (13) unless forced.
  // - Prefer placing on an empty slot or matching/descending rank on top of a pile.
  if (player.hand.length === 0) {
    return null;
  }

  const nonAkIndices = [];
  const aceIndices = [];
  const kingIndices = [];
  for (let h = 0; h < player.hand.length; h += 1) {
    const rank = player.hand[h].rank;
    if (rank === 1) aceIndices.push(h);
    else if (rank === WILD_RANK) kingIndices.push(h);
    else nonAkIndices.push(h);
  }

  const candidateHandIndices =
    nonAkIndices.length > 0
      ? nonAkIndices
      : aceIndices.length > 0
        ? aceIndices
        : kingIndices;

  const discardCandidates = [];
  for (const h of candidateHandIndices) {
    const card = player.hand[h];
    for (let d = 0; d < DISCARD_PILE_COUNT; d += 1) {
      const pile = player.discards[d];
      let tier;
      let distance;
      if (pile.length === 0) {
        tier = 2; // Empty slot (preferred along with matching/descending)
        distance = 0;
      } else {
        const top = pile[pile.length - 1];
        if (top.rank === card.rank) {
          tier = 0; // Matching rank
          distance = 0;
        } else if (top.rank > card.rank) {
          tier = 1; // Descending rank (closer is better)
          distance = top.rank - card.rank;
        } else {
          tier = 3; // Ascending (avoid if possible)
          distance = card.rank - top.rank;
        }
      }
      discardCandidates.push({
        handIndex: h,
        discardIndex: d,
        tier,
        distance,
        rank: card.rank,
      });
    }
  }

  discardCandidates.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.distance !== b.distance) return a.distance - b.distance;
    if (a.rank !== b.rank) return b.rank - a.rank; // Prefer discarding higher rank to keep low cards
    if (a.discardIndex !== b.discardIndex) return a.discardIndex - b.discardIndex;
    return a.handIndex - b.handIndex;
  });

  return {
    type: ACTION_TYPES.DISCARD,
    handIndex: discardCandidates[0].handIndex,
    discardIndex: discardCandidates[0].discardIndex,
  };
}
