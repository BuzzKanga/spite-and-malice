/**
 * UI Controller: owns the current state snapshot, user selection, AI turn pacing,
 * and dispatches player actions to the pure game engine.
 * Contains ZERO card-legality checks.
 */

import {
  ACTION_TYPES,
  GAME_STATUS,
  PLAYERS,
  SOURCE_TYPES,
  applyAction,
  chooseAiAction,
  createGame,
  getLegalTargets,
} from '../engine/index.js';
import { renderGame } from './renderer.js';

const AI_STEP_DELAY_MS = 500;

export class GameController {
  constructor() {
    this.state = null;
    this.selection = null;
    this.feedback = { text: '', isError: false };
    this.aiTimerId = null;
  }

  startNewGame(options = {}) {
    this.clearAiTimer();
    this.state = createGame(options);
    this.selection = null;
    this.feedback = {
      text:
        this.state.activePlayer === PLAYERS.HUMAN
          ? 'Your turn — select a card from Hand, Payoff, or Discard top.'
          : 'AI goes first…',
      isError: false,
    };
    this.render();
    this.scheduleAiIfNeeded();
  }

  clearAiTimer() {
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }
  }

  render() {
    const legalTargets = this.selection
      ? getLegalTargets(this.state, this.selection)
      : { buildPiles: [], discardPiles: [] };

    renderGame(this.state, {
      selection: this.selection,
      legalTargets,
      feedback: this.feedback,
      handlers: {
        onSelectSource: (source) => this.handleSelectSource(source),
        onClickBuild: (buildIndex) => this.handleClickBuild(buildIndex),
        onClickDiscardTarget: (discardIndex) => this.handleClickDiscardTarget(discardIndex),
      },
    });
  }

  handleSelectSource(source) {
    if (this.state.status !== GAME_STATUS.PLAYING || this.state.activePlayer !== PLAYERS.HUMAN) {
      return;
    }

    // Toggle off if clicking the already-selected card
    if (
      this.selection &&
      this.selection.type === source.type &&
      this.selection.index === source.index
    ) {
      this.selection = null;
      this.feedback = { text: 'Selection cleared.', isError: false };
      this.render();
      return;
    }

    this.selection = source;
    const targets = getLegalTargets(this.state, source);
    if (targets.buildPiles.length === 0 && targets.discardPiles.length === 0) {
      this.feedback = {
        text: 'No legal target piles for that card. Select another card.',
        isError: true,
      };
    } else {
      this.feedback = {
        text: 'Click a highlighted target pile to play, or click the card again to cancel.',
        isError: false,
      };
    }
    this.render();
  }

  handleClickBuild(buildIndex) {
    if (!this.selection) return;
    this.dispatchHumanAction({
      type: ACTION_TYPES.PLAY_TO_BUILD,
      source: this.selection,
      buildIndex,
    });
  }

  handleClickDiscardTarget(discardIndex) {
    if (!this.selection) return;
    this.dispatchHumanAction({
      type: ACTION_TYPES.DISCARD,
      handIndex: this.selection.type === SOURCE_TYPES.HAND ? this.selection.index : -1,
      discardIndex,
    });
  }

  dispatchHumanAction(action) {
    try {
      this.state = applyAction(this.state, action);
      this.selection = null;
      if (this.state.status !== GAME_STATUS.PLAYING) {
        this.feedback = {
          text:
            this.state.status === GAME_STATUS.DRAW
              ? 'Game ended in a draw.'
              : this.state.winner === PLAYERS.HUMAN
                ? 'Congratulations — you won!'
                : 'AI won the game.',
          isError: false,
        };
      } else if (this.state.activePlayer === PLAYERS.HUMAN) {
        this.feedback = { text: 'Move played. Continue your turn or discard from Hand to end.', isError: false };
      } else {
        this.feedback = { text: 'AI is taking its turn…', isError: false };
      }
      this.render();
      this.scheduleAiIfNeeded();
    } catch (err) {
      this.feedback = {
        text: err instanceof Error ? err.message : 'Illegal move.',
        isError: true,
      };
      this.render();
    }
  }

  scheduleAiIfNeeded() {
    this.clearAiTimer();
    if (this.state.status !== GAME_STATUS.PLAYING || this.state.activePlayer !== PLAYERS.AI) {
      return;
    }

    this.aiTimerId = window.setTimeout(() => {
      this.aiTimerId = null;
      if (this.state.status !== GAME_STATUS.PLAYING || this.state.activePlayer !== PLAYERS.AI) {
        return;
      }

      const action = chooseAiAction(this.state);
      if (!action) {
        return;
      }

      this.state = applyAction(this.state, action);
      if (this.state.status !== GAME_STATUS.PLAYING) {
        this.feedback = {
          text:
            this.state.status === GAME_STATUS.DRAW
              ? 'Game ended in a draw.'
              : this.state.winner === PLAYERS.AI
                ? 'AI won the game.'
                : 'Congratulations — you won!',
          isError: false,
        };
      } else if (this.state.activePlayer === PLAYERS.HUMAN) {
        this.feedback = { text: 'Your turn — select a card to play or discard.', isError: false };
      }
      this.render();
      this.scheduleAiIfNeeded();
    }, AI_STEP_DELAY_MS);
  }
}
