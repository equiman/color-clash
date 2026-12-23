import { STORAGE_KEY_SOUND } from './config.js';
import { state } from './state.js';
import { soundToggleBtn } from './ui/dom.js';
import { showToast } from './ui/hud.js';
import { broadcastToClients } from './net/local-bus.js';

export function loadSoundPreference() {
  try {
    const val = localStorage.getItem(STORAGE_KEY_SOUND);
    if (val !== null) state.soundEnabled = val === 'true';
  } catch (_) {}
  updateSoundButtonUI();
}

export function saveSoundPreference() {
  try {
    localStorage.setItem(STORAGE_KEY_SOUND, String(state.soundEnabled));
  } catch (_) {}
  updateSoundButtonUI();
}

export function updateSoundButtonUI() {
  soundToggleBtn.textContent = state.soundEnabled ? '🔊 Sonido' : '🔇 Silencio';
}

export function ensureAudioContext() {
  if (!state.soundEnabled) return null;
  if (!state.audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) state.audioCtx = new Ctx();
  }
  if (state.audioCtx && state.audioCtx.state === 'suspended') {
    state.audioCtx.resume().catch(() => {});
  }
  return state.audioCtx;
}

export function playTone(freq, duration, type = 'sine', gainVal = 0.08, delay = 0, endFreq = null) {
  const ctxAudio = ensureAudioContext();
  if (!ctxAudio) return;

  const now = ctxAudio.currentTime + delay;
  const osc = ctxAudio.createOscillator();
  const gain = ctxAudio.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainVal, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctxAudio.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playBonusEffectSound(effectCode) {
  if (!state.soundEnabled) return;
  switch (effectCode) {
    case 'x2':
      playTone(520, 0.11, 'triangle', 0.09, 0, 740);
      playTone(740, 0.13, 'triangle', 0.09, 0.09, 980);
      break;
    case 'x4':
    case 'x8':
      playTone(620, 0.1, 'sawtooth', 0.075, 0, 920);
      playTone(920, 0.1, 'sawtooth', 0.075, 0.08, 1240);
      playTone(1240, 0.14, 'triangle', 0.09, 0.16, 1520);
      break;
    case 'burst':
      playTone(340, 0.08, 'square', 0.06, 0, 620);
      playTone(460, 0.08, 'square', 0.06, 0.06, 780);
      playTone(580, 0.1, 'square', 0.06, 0.12, 920);
      break;
    case 'shrapnel':
      playTone(420, 0.07, 'sawtooth', 0.075, 0, 980);
      playTone(520, 0.07, 'sawtooth', 0.075, 0.05, 1180);
      playTone(640, 0.09, 'sawtooth', 0.075, 0.1, 1380);
      break;
    case 'bomb':
      playTone(180, 0.28, 'sawtooth', 0.13, 0, 46);
      playTone(95, 0.32, 'triangle', 0.13, 0.02, 34);
      break;
    case 'shield':
      playTone(440, 0.14, 'sine', 0.09, 0, 660);
      playTone(660, 0.18, 'sine', 0.08, 0.11, 880);
      break;
    case 'freeze':
      playTone(1350, 0.18, 'sine', 0.08, 0, 820);
      playTone(1050, 0.2, 'triangle', 0.07, 0.09, 540);
      break;
    case 'slow':
      playTone(360, 0.22, 'sawtooth', 0.075, 0, 175);
      playTone(220, 0.25, 'sine', 0.08, 0.12, 120);
      break;
    case 'chaos':
      playTone(500, 0.08, 'square', 0.065, 0, 860);
      playTone(860, 0.08, 'square', 0.065, 0.07, 320);
      playTone(320, 0.09, 'square', 0.065, 0.14, 740);
      break;
    case 'annihilator':
      playTone(960, 0.14, 'sawtooth', 0.1, 0, 420);
      playTone(1320, 0.18, 'square', 0.08, 0.06, 520);
      playTone(640, 0.24, 'sawtooth', 0.09, 0.14, 240);
      break;
    case 'stink':
      playTone(165, 0.16, 'sawtooth', 0.12, 0, 68);
      playTone(120, 0.2, 'triangle', 0.12, 0.07, 48);
      playTone(250, 0.11, 'square', 0.06, 0.13, 130);
      break;
    default:
      playTone(600, 0.12, 'triangle', 0.08, 0, 800);
  }
}

export function playShieldHitSound() {
  playTone(920, 0.07, 'triangle', 0.08, 0, 1280);
}

export function playShieldBreakCrashSound() {
  playTone(310, 0.14, 'sawtooth', 0.13, 0, 90);
  playTone(740, 0.12, 'square', 0.09, 0.02, 180);
  playTone(160, 0.22, 'sawtooth', 0.12, 0.06, 45);
}

export function playTowerHitSound() {
  playTone(230, 0.09, 'square', 0.095, 0, 110);
  playTone(150, 0.11, 'sawtooth', 0.08, 0.02, 75);
}

export function playDiceRollSound() {
  playTone(420, 0.06, 'triangle', 0.07, 0, 560);
  playTone(560, 0.06, 'triangle', 0.07, 0.06, 440);
  playTone(680, 0.08, 'triangle', 0.08, 0.12, 880);
}

export function playTenSecondsAlertSound() {
  playTone(784, 0.12, 'triangle', 0.1, 0, 784);
  playTone(1046, 0.16, 'triangle', 0.1, 0.14, 1046);
}

export function playTickTockSound(isTick) {
  if (isTick) {
    playTone(1180, 0.045, 'square', 0.055, 0, 920);
  } else {
    playTone(840, 0.055, 'triangle', 0.065, 0, 620);
  }
}

export function playMatchEndSound() {
  playTone(523.25, 0.14, 'triangle', 0.09, 0, 523.25);
  playTone(659.25, 0.14, 'triangle', 0.09, 0.14, 659.25);
  playTone(783.99, 0.28, 'triangle', 0.1, 0.28, 1046.5);
}

export function playLocalSoundByName(soundName, arg = null) {
  switch (soundName) {
    case 'bonus': playBonusEffectSound(arg); break;
    case 'shield_hit': playShieldHitSound(); break;
    case 'shield_break': playShieldBreakCrashSound(); break;
    case 'tower_hit': playTowerHitSound(); break;
    case 'dice': playDiceRollSound(); break;
    case 'ten_sec': playTenSecondsAlertSound(); break;
    case 'tick': playTickTockSound(!!arg); break;
    case 'match_end': playMatchEndSound(); break;
  }
}

export function emitGameSound(soundName, arg = null) {
  playLocalSoundByName(soundName, arg);
  if (state.isHost) {
    broadcastToClients({ type: 'sound_event', soundName, arg });
  }
}

export function initAudioListeners() {
  soundToggleBtn.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    saveSoundPreference();
    if (state.soundEnabled) {
      ensureAudioContext();
      playTone(660, 0.1, 'triangle', 0.08, 0, 880);
      showToast('🔊 Sonido activado');
    } else {
      showToast('🔇 Sonido silenciado');
    }
  });
}
