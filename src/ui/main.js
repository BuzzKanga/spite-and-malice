import { GameController } from './controller.js';

const controller = new GameController();

const logDrawer = document.getElementById('log-drawer');
const toggleLogBtn = document.getElementById('toggle-log-btn');
const closeLogBtn = document.getElementById('close-log-btn');

function setLogVisible(visible) {
  logDrawer.classList.toggle('hidden', !visible);
  toggleLogBtn.setAttribute('aria-expanded', String(visible));
  toggleLogBtn.textContent = visible ? 'Hide Move Log' : 'Show Move Log';
}

toggleLogBtn.addEventListener('click', () => {
  const isCurrentlyHidden = logDrawer.classList.contains('hidden');
  setLogVisible(isCurrentlyHidden);
});

closeLogBtn.addEventListener('click', () => {
  setLogVisible(false);
});

document.getElementById('new-game-btn').addEventListener('click', () => {
  controller.startNewGame();
});

controller.startNewGame();
