import '../css/base.css';
import '../css/arena.css';
import '../css/lobby.css';

import { state } from './state.js';
import { ensureAudioContext, initAudioListeners } from './audio.js';
import {
  botLevelSelect,
  botsCountSelect,
  connBadge,
  createRoomBtn,
  durationSelect,
  exitToLobbyBtn,
  initialsInput,
  joinRoomBtn,
  lobbyOverlay,
  modeSelect,
  openLobbyBtn,
  randomRoomBtn,
  readyBtn,
  returnLobbyNowBtn,
  roomInput,
  shareBtn,
  startMatchBtn,
  timerBadge,
  victoryBanner
} from './ui/dom.js';
import {
  renderActiveEffectsDock,
  showToast,
  syncTopbarLobbyOrSurrenderButton
} from './ui/hud.js';
import {
  applyRoomCodeUI,
  copyRoomInviteLink,
  copyRoomShareInfo,
  evaluateLobbyStartReadiness,
  initQueryAndStorage,
  randomRoomCode,
  renderDynamicGuide,
  renderLobbyList,
  sanitizeRoomCode,
  saveInitialsToStorage,
  syncBotsCountOptionsForMode,
  syncRoomActionButtons,
  updateReadyButtonUI
} from './ui/lobby.js';
import { buildEntities } from './game/entities.js';
import {
  closeVictoryAndOpenLobby,
  startMatchFromHost,
  surrenderMatch
} from './game/match.js';
import { updateGame } from './game/simulation.js';
import { drawGame } from './render/canvas.js';
import { initInputListeners } from './input.js';
import { initLocalBusListener } from './net/local-bus.js';
import {
  broadcastLobbyState,
  broadcastMatchState,
  closeCurrentRoom,
  connectDialHostOnOpenPeer,
  sendClientHelloOrReady,
  setupClientPeer,
  setupHostPeer
} from './net/multiplayer.js';

function bindUIListeners() {
  randomRoomBtn.addEventListener('click', () => {
    const newCode = randomRoomCode();
    applyRoomCodeUI(newCode);
    showToast(`🎲 Nuevo código de sala: ${newCode}`);
  });

  shareBtn.addEventListener('click', copyRoomShareInfo);

  initialsInput.addEventListener('input', () => {
    const cleaned = initialsInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    initialsInput.value = cleaned;
    if (cleaned.length >= 2) saveInitialsToStorage(cleaned);
    if (!state.matchRunning) buildEntities();
    sendClientHelloOrReady();
  });

  roomInput.addEventListener('input', () => {
    const cleaned = sanitizeRoomCode(roomInput.value);
    roomInput.value = cleaned;

    const activeCode = state.roomCode || state.clientRoomId;
    const hasOpenRoom = Boolean(state.hasJoinedOrHostedRoom || (state.peer && !state.peer.destroyed) || state.clientRoomId);
    if (hasOpenRoom && activeCode && cleaned !== activeCode) {
      closeCurrentRoom(true);
      connBadge.textContent = 'Sin sala activa';
      buildEntities();
    }

    syncRoomActionButtons();
    if (!state.clientRoomId || state.hasJoinedOrHostedRoom) {
      joinRoomBtn.disabled = false;
      joinRoomBtn.textContent = 'Unirse';
    }
  });

  readyBtn.addEventListener('click', () => {
    if (!state.hasJoinedOrHostedRoom) {
      showToast('Primero crea una sala o únete a una');
      return;
    }
    ensureAudioContext();
    state.localReady = !state.localReady;
    updateReadyButtonUI();
    if (!state.matchRunning) renderLobbyList();
    evaluateLobbyStartReadiness();
    sendClientHelloOrReady();
    if (state.isHost) broadcastLobbyState();
  });

  returnLobbyNowBtn.addEventListener('click', () => {
    closeVictoryAndOpenLobby();
  });

  createRoomBtn.addEventListener('click', async () => {
    ensureAudioContext();
    const code = sanitizeRoomCode(roomInput.value);
    if (code.length !== 6) {
      showToast('Escribe un código alfanumérico de 6 caracteres');
      roomInput.focus();
      return;
    }
    const prevCode = state.roomCode || state.clientRoomId;
    if (state.isHost && state.hasJoinedOrHostedRoom && prevCode === code) {
      applyRoomCodeUI(code);
      await copyRoomInviteLink(code);
      showToast(`🔗 Enlace de sala ${code} copiado`);
      return;
    }
    const switchingRoom = Boolean(
      (state.hasJoinedOrHostedRoom || (state.peer && !state.peer.destroyed) || state.clientRoomId) &&
      prevCode &&
      prevCode !== code
    );
    setupHostPeer(code);
    await copyRoomInviteLink(code);
    if (switchingRoom) {
      showToast(`🔒 Sala ${prevCode} cerrada · 🔗 Nueva sala ${code} copiada`);
    } else {
      showToast(`✅ Sala ${code} creada · 🔗 Enlace copiado`);
    }
  });

  joinRoomBtn.addEventListener('click', () => {
    ensureAudioContext();
    const code = sanitizeRoomCode(roomInput.value);
    if (code.length !== 6) {
      showToast('Escribe el código alfanumérico de 6 caracteres');
      return;
    }
    setupClientPeer(code);
  });

  startMatchBtn.addEventListener('click', () => {
    if (!state.isHost) return;
    startMatchFromHost();
  });

  if (exitToLobbyBtn) {
    exitToLobbyBtn.addEventListener('click', () => {
      if (state.matchRunning) {
        surrenderMatch(true);
      } else {
        lobbyOverlay.classList.remove('hidden');
      }
    });
  }

  openLobbyBtn.addEventListener('click', () => {
    if (state.matchRunning && !state.isSpectator) {
      surrenderMatch(false);
      return;
    }
    state.matchRunning = false;
    state.isSpectator = false;
    state.leftToLobbyMenu = false;
    syncTopbarLobbyOrSurrenderButton();
    state.postMatchActive = false;
    victoryBanner.classList.add('hidden');
    timerBadge.classList.remove('urgent');
    renderLobbyList();
    renderDynamicGuide();
    evaluateLobbyStartReadiness();
    lobbyOverlay.classList.remove('hidden');
    renderActiveEffectsDock();
    if (state.isHost) broadcastLobbyState();
  });

  modeSelect.addEventListener('change', () => {
    const prevVal = botsCountSelect.value;
    const adjustedVal = String(syncBotsCountOptionsForMode());
    if (modeSelect.value === 'teams' && prevVal !== adjustedVal) {
      showToast(`⚖️ En Rojo vs Azul los jugadores deben ser pares (${adjustedVal} jugadores)`);
    }
  });

  [modeSelect, botLevelSelect, botsCountSelect, durationSelect].forEach((el) => {
    el.addEventListener('change', () => {
      syncBotsCountOptionsForMode();
      renderDynamicGuide();
      if (!state.matchRunning) {
        buildEntities();
        if (state.isHost) broadcastLobbyState();
      }
    });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      state.lastFrameTime = performance.now();
      if (state.isHost) {
        if (state.peer && state.peer.disconnected && !state.peer.destroyed) {
          try { state.peer.reconnect(); } catch (_) {}
        }
        if (!state.matchRunning) {
          broadcastLobbyState();
        } else {
          broadcastMatchState(false);
        }
      } else if (state.clientRoomId) {
        if (state.peer && state.peer.disconnected && !state.peer.destroyed) {
          try { state.peer.reconnect(); } catch (_) {}
        }
        if (state.hostConn && state.hostConn.open) {
          sendClientHelloOrReady();
        } else {
          connectDialHostOnOpenPeer(state.clientRoomId);
        }
      }
    }
  });
}

function loop(now) {
  const dt = Math.min(0.05, (now - state.lastFrameTime) / 1000);
  state.lastFrameTime = now;
  updateGame(dt);
  drawGame();
  requestAnimationFrame(loop);
}

initAudioListeners();
initInputListeners();
initLocalBusListener();
bindUIListeners();

initQueryAndStorage(initialsInput);
buildEntities();
const initialSalaParam = sanitizeRoomCode(new URLSearchParams(window.location.search).get('sala'));
if (initialSalaParam.length === 6) {
  applyRoomCodeUI(initialSalaParam);
  joinRoomBtn.disabled = true;
  joinRoomBtn.textContent = '🔄 Buscando...';
  setupClientPeer(initialSalaParam);
}
requestAnimationFrame(loop);
