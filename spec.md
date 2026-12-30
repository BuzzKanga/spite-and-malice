# Specification: Spite and Malice — Web App

## 1. Overview

A 2-player browser-based card game: **Human vs. Simple AI**. The first player to empty their 20-card Payoff pile wins.

## 2. Deck & Setup

- **Deck:** Two standard 52-card decks shuffled together (104 cards total). No Jokers.
- **Ranks:** `A` (1) through `Q` (12) are sequential ranks. `K` (King) is **wild** and substitutes for any rank `A`–`Q`. Suits are ignored for all gameplay rules.
- **Per Player:**
  - **Payoff Pile:** 20 cards dealt face-down with only the top card visible/playable.
  - **Discard Piles:** 4 personal discard slots, initially empty (all cards in a discard pile are visible in order, but only the top card is playable).
  - **Hand:** Up to 5 cards, hidden from the opponent.
- **Shared Center:**
  - **Build Piles:** 4 slots, initially empty.
  - **Draw Pile:** Remaining cards after dealing both Payoff piles and initial 5-card hands.
  - **Completed Pile:** Empty reserve holding finished Build piles.
- **Starting Player:** Player with the higher top Payoff card goes first (`K` highest, `Q`–`A` descending; Human goes first on a tie).

## 3. Turn Structure & Legal Moves

A turn consists of:

1. **Draw:** At the start of a turn, draw from the Draw Pile until the player holds 5 cards.
2. **Play (zero or more moves):** From the active player's **Hand**, **Payoff top card**, or **any Discard top card**, move a card onto a **Build Pile** if legal:
   - An empty Build Pile accepts only `A` or `K` (acting as `A`).
   - A non-empty Build Pile accepts the next sequential rank (`currentRank + 1`) or `K` (acting as `currentRank + 1`).
   - Note: A Build Pile's effective rank is its card count (`1`–`12`), regardless of whether Kings were used.
3. **Complete a Build Pile:** Immediately when a Build Pile reaches effective rank `12` (`Q`, or `K` acting as `Q`), clear it and move all 12 cards into the Completed Pile.
4. **Mid-turn Refill:** Triggers **only** when the last card in Hand is played onto a **Build Pile**. Immediately draw 5 new cards (or as many as remain) and continue the turn. If the last card in Hand is played onto a **Discard Pile**, the turn ends immediately with 0 cards in Hand (no mid-turn refill), and the player draws up to 5 at the start of their next turn.
5. **End Turn:** To end the turn, the player must play exactly 1 card from their **Hand** onto any of their 4 **Discard Piles**.
   - Players cannot move cards from Payoff or Discard to Discard.
   - Players cannot discard directly onto a Build Pile.
   - If the player's Hand is empty and the Draw Pile (and Completed Pile) cannot refill it, the turn ends automatically.

## 4. Edge Cases

- **Draw Pile Exhaustion:** Whenever a draw is required and the Draw Pile is empty, shuffle the Completed Pile into the Draw Pile and continue drawing. Active Build Piles, Hands, Payoff Piles, and Discard Piles are untouched. If both Draw and Completed Piles are empty, skip remaining draws.
- **Wild King Tracking:** A King placed on a Build Pile inherits the numeric rank of the position it fills (`effectiveRank`). Visual UI must display both `K` and the rank it represents (e.g., `K (4)`).
- **Consecutive Wild Kings:** Placing a `K` directly on top of another `K` on a Build Pile is allowed. Because a Build Pile's `effectiveRank` depends strictly on its card count (`1`–`12`) and not the previous physical card, consecutive Kings increment normally (e.g., `K (1)` → `K (2)` → `K (3)`).
- **Win Condition:** As soon as a player places their last Payoff card onto a Build Pile, the game ends immediately and declares that player the winner (no discard required).
- **Double-Empty Deck Stalemate:** If both the Draw Pile and Completed Pile are empty, both players have 0 cards in Hand, and neither player has a legal play from their Payoff top card or any Discard top card onto a Build Pile, the game ends immediately. Victory is awarded to the player with **fewer Payoff cards remaining**; if both players have the exact same count, the game ends in a **Draw**. (Only trigger this check after confirming *neither* player has a legal move.)

## 5. Simple AI Policy

Execute deterministically in priority order until forced to discard:

1. Play the AI's **Payoff** card to a Build Pile (if legal).
2. Play a **Hand** or **Discard** card that advances a Build Pile toward unlocking the AI's current Payoff rank (when the gap is bridgeable with cards visible to the AI).
3. Play any non-wild card from **Hand** to a Build Pile (prefer lowest effective rank to keep flexibility).
4. Play any non-wild card from **Discard** to a Build Pile.
5. Play a wild **King** from Hand or Discard to a Build Pile **only if** doing so enables playing the Payoff card this turn, or no other Build move exists and Hand has 2+ Kings.
6. **End Turn Discard:** Discard 1 card from Hand to a Discard Pile:
   - Prefer placing on an empty slot or matching/descending rank on top of a pile.
   - Avoid discarding `A` or `K` unless forced.

## 6. UI Requirements

- Clear visual distinction between: Opponent zone (top, hidden hand count, visible Payoff top & 4 Discards), Center zone (Draw count, Completed count, 4 Build piles), and Human zone (bottom, clickable Hand, visible Payoff top & 4 Discards).
- Click-to-select a card, then click a highlighted legal target pile (with clear invalid-move feedback or disabled targets).
- Visible AI turn pacing (~400–600ms delay per AI action) and a compact move log so the user can follow what the AI did.
- "New Game" button at any time.

## 7. Acceptance Criteria (Given / When / Then)

- **AC1 (Initial Deal):** Given a new game, when dealt, then each player has 20 Payoff cards, 5 Hand cards, 4 empty Discard piles, Center has 4 empty Build piles, and Draw pile has 54 cards.
- **AC2 (Wild King & Completion):** Given a Build pile at effective rank 11 (`J`), when a player places a `K`, then the pile reaches 12, is cleared immediately into the Completed pile, and the slot becomes empty.
- **AC3 (Mid-turn Refill):** Given a player has 1 card left in Hand, when they play it to a Build pile, then they immediately draw up to 5 cards and keep playing.
- **AC4 (Turn End):** Given a player plays a card from Hand onto one of their 4 Discard piles, then the card becomes the top of that pile and control switches to the opponent.
- **AC5 (Deck Reshuffle):** Given the Draw pile has 1 card and the Completed pile has 12 cards, when a player needs to draw 3 cards, then they receive the 1 remaining card, the Completed pile reshuffles into Draw, and they receive 2 more cards.
- **AC6 (Immediate Win):** Given a player has 1 card left in their Payoff pile and it is legally playable, when they place it on a Build pile, then the game terminates immediately with that player declared winner.
- **AC7 (Discard Last Hand Card — No Mid-turn Refill):** Given a player has 1 card left in Hand, when they discard it onto one of their 4 Discard piles, then their Hand remains at 0 cards (no mid-turn refill triggers), the Draw pile count is unchanged, and control switches immediately to the opponent; the player draws up to 5 cards at the start of their next turn.
- **AC8 (Double-Empty Deck Stalemate):** Given the Draw pile and Completed pile are both empty, both players have 0 cards in Hand, and neither player has a legal Payoff or Discard play to a Build pile, when stalemate is evaluated, then the game terminates immediately and declares the player with fewer Payoff cards remaining the winner (or a Draw if both Payoff counts are equal).
- **AC9 (Consecutive Wild Kings):** Given a Build pile whose top card is a `K` at effective rank 1 (`K (1)`), when a player places another `K` on top of it, then the move is accepted and the pile's effective rank advances to 2 (`K (2)`), requiring a `3` or another `K` next.