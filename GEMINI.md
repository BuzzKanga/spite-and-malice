# Project Rules: Spite and Malice

## Architecture

- Strict separation of concerns: keep all game rules, state transitions, shuffling, and AI logic inside pure, DOM-free modules (e.g., `src/engine/`).
- UI layer must only render state snapshots and dispatch player actions to the engine. Never embed card-legality checks in UI event handlers.
- Stack: vanilla HTML, CSS, and TypeScript/JavaScript (ES modules) — zero heavy frameworks so setup stays instant and browser inspection is simple.

## Testability

- Deck shuffling must accept an optional seed or injectable shuffle function for deterministic unit tests.
- Every legal move, edge case, and AI decision in `spec.md` must have a corresponding automated test before marking a task complete.

## SDD Workflow

- Treat `spec.md` as the single source of truth. If a rule or edge case needs to change, propose updating `spec.md` first rather than patching code directly.
- Never invent unstated house rules; surface ambiguities during `/plan` for confirmation.