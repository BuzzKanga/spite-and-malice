/**
 * Pure DOM renderer for Spite and Malice state snapshots.
 * Contains ZERO card-legality checks — relies exclusively on engine-provided
 * `legalTargets` and state snapshots.
 */

import {
  GAME_STATUS,
  PLAYERS,
  SOURCE_TYPES,
  SUIT_SYMBOLS,
  WILD_RANK,
  formatBuildEntry,
  formatRank,
} from '../engine/index.js';

const CARD_HEIGHT_PX = 90;
const DISCARD_STACK_OFFSET_PX = 20;

/**
 * @param {{ rank: number, suit: string }} card
 * @param {{ wildEffectiveRank?: number }} [opts]
 * @returns {HTMLDivElement}
 */
function createCardElement(card, opts = {}) {
  const el = document.createElement('div');
  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const isWildCard = card.rank === WILD_RANK;
  el.className = `card${isRed ? ' red' : ''}${isWildCard ? ' wild' : ''}`;

  const rankText = formatRank(card.rank);
  const suitText = SUIT_SYMBOLS[card.suit] ?? '';

  const topCorner = document.createElement('div');
  topCorner.className = 'card-corner';
  topCorner.textContent = `${rankText}${suitText}`;

  const center = document.createElement('div');
  center.className = 'card-center';
  center.textContent = isWildCard ? 'K' : suitText;

  el.appendChild(topCorner);
  el.appendChild(center);

  if (typeof opts.wildEffectiveRank === 'number' && isWildCard) {
    const badge = document.createElement('div');
    badge.className = 'card-wild-badge';
    badge.textContent = formatBuildEntry({ card, effectiveRank: opts.wildEffectiveRank });
    el.appendChild(badge);
  }

  return el;
}

/**
 * @param {string} label
 * @returns {HTMLDivElement}
 */
function createEmptySlot(label) {
  const el = document.createElement('div');
  el.className = 'card-empty';
  el.textContent = label;
  return el;
}

/**
 * @param {any} a
 * @param {any} b
 * @returns {boolean}
 */
function isSameSelection(a, b) {
  if (!a || !b) return false;
  return a.type === b.type && a.index === b.index;
}

/**
 * Render the entire game table from a state snapshot.
 *
 * @param {any} state
 * @param {{
 *   selection: { type: string, index?: number } | null,
 *   legalTargets: { buildPiles: number[], discardPiles: number[] },
 *   feedback: { text: string, isError: boolean },
 *   handlers: {
 *     onSelectSource: (source: { type: string, index?: number }) => void,
 *     onClickBuild: (buildIndex: number) => void,
 *     onClickDiscardTarget: (discardIndex: number) => void,
 *   }
 * }} viewModel
 */
export function renderGame(state, viewModel) {
  const { selection, legalTargets, feedback, handlers } = viewModel;
  const isHumanTurn =
    state.status === GAME_STATUS.PLAYING && state.activePlayer === PLAYERS.HUMAN;
  const hasSelection = Boolean(selection && isHumanTurn);

  // Turn banner & turn counter
  const turnBanner = document.getElementById('turn-banner');
  const turnCounter = document.getElementById('turn-counter');
  turnCounter.textContent = `Turn ${state.turnNumber}`;

  turnBanner.className = 'turn-banner';
  if (state.status === GAME_STATUS.WON) {
    turnBanner.classList.add('game-over');
    turnBanner.textContent =
      state.winner === PLAYERS.HUMAN ? 'You Win!' : 'AI Wins!';
  } else if (state.status === GAME_STATUS.DRAW) {
    turnBanner.classList.add('game-over');
    turnBanner.textContent = 'Game Ended in a Draw';
  } else if (state.activePlayer === PLAYERS.HUMAN) {
    turnBanner.textContent = 'Your Turn';
  } else {
    turnBanner.classList.add('ai-turn');
    turnBanner.textContent = 'AI Turn…';
  }

  // Feedback bar
  const feedbackBar = document.getElementById('feedback-bar');
  feedbackBar.textContent = feedback.text;
  feedbackBar.className = `feedback-bar${feedback.isError ? ' error' : ''}`;

  // Counts
  const ai = state.players[PLAYERS.AI];
  const human = state.players[PLAYERS.HUMAN];

  document.getElementById('ai-hand-count').textContent = `Hand: ${ai.hand.length}`;
  document.getElementById('ai-payoff-count').textContent = String(ai.payoff.length);
  document.getElementById('human-payoff-count').textContent = String(human.payoff.length);
  document.getElementById('human-hand-count').textContent = String(human.hand.length);
  document.getElementById('draw-count').textContent = String(state.drawPile.length);
  document.getElementById('completed-count').textContent = String(state.completedPile.length);

  // AI Hand backs
  const aiHandBacks = document.getElementById('ai-hand-backs');
  aiHandBacks.innerHTML = '';
  if (ai.hand.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'pile-label';
    empty.textContent = '0 cards';
    aiHandBacks.appendChild(empty);
  } else {
    for (let i = 0; i < ai.hand.length; i += 1) {
      const back = document.createElement('div');
      back.className = 'mini-back';
      aiHandBacks.appendChild(back);
    }
  }

  // AI Payoff top
  const aiPayoffSlot = document.getElementById('ai-payoff-slot');
  aiPayoffSlot.innerHTML = '';
  if (ai.payoff.length > 0) {
    aiPayoffSlot.appendChild(createCardElement(ai.payoff[ai.payoff.length - 1]));
  } else {
    aiPayoffSlot.appendChild(createEmptySlot('Empty'));
  }

  // AI Discards (all cards visible in order)
  const aiDiscardsEl = document.getElementById('ai-discards');
  aiDiscardsEl.innerHTML = '';
  ai.discards.forEach((pile, idx) => {
    const stack = document.createElement('div');
    stack.className = 'discard-stack';
    if (pile.length === 0) {
      stack.appendChild(createEmptySlot(`Slot ${idx + 1}`));
    } else {
      stack.style.height = `${CARD_HEIGHT_PX + (pile.length - 1) * DISCARD_STACK_OFFSET_PX}px`;
      pile.forEach((c, cardIdx) => {
        const cardEl = createCardElement(c);
        cardEl.style.top = `${cardIdx * DISCARD_STACK_OFFSET_PX}px`;
        stack.appendChild(cardEl);
      });
    }
    aiDiscardsEl.appendChild(stack);
  });

  // Center Build Piles
  const buildPilesEl = document.getElementById('build-piles');
  buildPilesEl.innerHTML = '';
  state.buildPiles.forEach((pile, bIdx) => {
    const wrap = document.createElement('div');
    wrap.className = 'build-slot-wrap';

    const isLegalTarget = hasSelection && legalTargets.buildPiles.includes(bIdx);
    const slotEl =
      pile.length > 0
        ? createCardElement(pile[pile.length - 1].card, {
            wildEffectiveRank: pile[pile.length - 1].effectiveRank,
          })
        : createEmptySlot('A or K');

    slotEl.dataset.buildIndex = String(bIdx);
    if (hasSelection) {
      if (isLegalTarget) {
        slotEl.classList.add('target-legal');
      } else {
        slotEl.classList.add('target-disabled');
      }
      slotEl.addEventListener('click', () => handlers.onClickBuild(bIdx));
    }

    const meta = document.createElement('div');
    meta.className = 'build-meta';
    meta.textContent =
      pile.length > 0 ? `Build ${bIdx + 1}: ${pile.length} / 12` : `Build ${bIdx + 1}: Empty`;

    wrap.appendChild(slotEl);
    wrap.appendChild(meta);
    buildPilesEl.appendChild(wrap);
  });

  // Human Payoff top
  const humanPayoffSlot = document.getElementById('human-payoff-slot');
  humanPayoffSlot.innerHTML = '';
  if (human.payoff.length > 0) {
    const topCard = human.payoff[human.payoff.length - 1];
    const cardEl = createCardElement(topCard);
    const source = { type: SOURCE_TYPES.PAYOFF };
    if (isHumanTurn) {
      cardEl.classList.add('selectable');
      if (isSameSelection(selection, source)) {
        cardEl.classList.add('selected');
      }
      cardEl.addEventListener('click', () => handlers.onSelectSource(source));
    }
    humanPayoffSlot.appendChild(cardEl);
  } else {
    humanPayoffSlot.appendChild(createEmptySlot('Empty'));
  }

  // Human Discard Piles (all cards visible in order; top card selectable, pile clickable as Discard target)
  const humanDiscardsEl = document.getElementById('human-discards');
  humanDiscardsEl.innerHTML = '';
  human.discards.forEach((pile, dIdx) => {
    const stack = document.createElement('div');
    stack.className = 'discard-stack';
    const isDiscardTargetLegal = hasSelection && legalTargets.discardPiles.includes(dIdx);

    if (pile.length === 0) {
      const emptyEl = createEmptySlot(`Discard ${dIdx + 1}`);
      if (hasSelection) {
        if (isDiscardTargetLegal) {
          emptyEl.classList.add('target-legal');
        } else {
          emptyEl.classList.add('target-disabled');
        }
        emptyEl.addEventListener('click', () => handlers.onClickDiscardTarget(dIdx));
      }
      stack.appendChild(emptyEl);
    } else {
      stack.style.height = `${CARD_HEIGHT_PX + (pile.length - 1) * DISCARD_STACK_OFFSET_PX}px`;
      pile.forEach((c, cardIdx) => {
        const isTop = cardIdx === pile.length - 1;
        const cardEl = createCardElement(c);
        cardEl.style.top = `${cardIdx * DISCARD_STACK_OFFSET_PX}px`;

        if (isTop && isHumanTurn) {
          const source = { type: SOURCE_TYPES.DISCARD, index: dIdx };
          if (isDiscardTargetLegal) {
            cardEl.classList.add('target-legal');
            cardEl.addEventListener('click', () => handlers.onClickDiscardTarget(dIdx));
          } else {
            cardEl.classList.add('selectable');
            if (isSameSelection(selection, source)) {
              cardEl.classList.add('selected');
            }
            cardEl.addEventListener('click', () => handlers.onSelectSource(source));
          }
        }
        stack.appendChild(cardEl);
      });
    }
    humanDiscardsEl.appendChild(stack);
  });

  // Human Hand
  const humanHandEl = document.getElementById('human-hand');
  humanHandEl.innerHTML = '';
  if (human.hand.length === 0) {
    humanHandEl.appendChild(createEmptySlot('No cards'));
  } else {
    human.hand.forEach((c, hIdx) => {
      const cardEl = createCardElement(c);
      const source = { type: SOURCE_TYPES.HAND, index: hIdx };
      if (isHumanTurn) {
        cardEl.classList.add('selectable');
        if (isSameSelection(selection, source)) {
          cardEl.classList.add('selected');
        }
        cardEl.addEventListener('click', () => handlers.onSelectSource(source));
      }
      humanHandEl.appendChild(cardEl);
    });
  }

  // Move Log (most recent at bottom, auto-scrolled)
  const moveLogEl = document.getElementById('move-log');
  moveLogEl.innerHTML = '';
  for (const entry of state.log) {
    const li = document.createElement('li');
    li.textContent = entry.text;
    if (entry.type === 'game_over') {
      li.className = 'log-game-over';
    } else if (entry.player === PLAYERS.AI) {
      li.className = 'log-ai';
    } else if (entry.player === PLAYERS.HUMAN) {
      li.className = 'log-human';
    }
    moveLogEl.appendChild(li);
  }
  moveLogEl.scrollTop = moveLogEl.scrollHeight;
}
