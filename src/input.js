import { BOARD_SIZE } from './config.js';
import { state } from './state.js';
import { ensureAudioContext } from './audio.js';
import { canvas } from './ui/dom.js';

export function setAimFromPointer(evt) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const clientX = evt.touches ? evt.touches[0].clientX : evt.clientX;
  const clientY = evt.touches ? evt.touches[0].clientY : evt.clientY;
  const x = (clientX - rect.left) * scaleX;
  const y = (clientY - rect.top) * scaleY;

  const me = state.entities.find((e) => e.id === state.localId);
  if (me) {
    me.aimX = Math.max(0, Math.min(BOARD_SIZE, x));
    me.aimY = Math.max(0, Math.min(BOARD_SIZE, y));
  }
}

export function initInputListeners() {
  ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((evtName) => {
    document.addEventListener(evtName, () => {
      ensureAudioContext();
    }, { passive: true });
  });

  canvas.addEventListener('pointerdown', (e) => {
    ensureAudioContext();
    setAimFromPointer(e);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons > 0 || e.pointerType === 'touch') {
      setAimFromPointer(e);
    }
  });

  canvas.addEventListener('touchstart', (e) => {
    ensureAudioContext();
    setAimFromPointer(e);
  }, { passive: true });
}
