import { COLS, POST_MATCH_DISPLAY_SECONDS, ROWS } from '../config.js';
import { state } from '../state.js';
import { emitGameSound, ensureAudioContext, playTone } from '../audio.js';
import {
  activeEffectsDock,
  durationSelect,
  initialsInput,
  lobbyOverlay,
  modeSelect,
  roomInput,
  timerBadge,
  victoryBanner
} from '../ui/dom.js';
import {
  computeTerritoryCounts,
  renderActiveEffectsDock,
  renderDominanceBar,
  showToast,
  showVictoryInArena,
  syncTopbarLobbyOrSurrenderButton
} from '../ui/hud.js';
import {
  applyRoomCodeUI,
  evaluateLobbyStartReadiness,
  randomRoomCode,
  renderDynamicGuide,
  renderLobbyList,
  sanitizeInitials,
  sanitizeRoomCode,
  updateReadyButtonUI
} from '../ui/lobby.js';
import { buildEntities } from './entities.js';
import { broadcastToClients, sendToHost } from '../net/local-bus.js';
import { broadcastLobbyState, broadcastMatchState } from '../net/multiplayer.js';

export function buildVictorySummary() {
  const counts = computeTerritoryCounts();
  const totalCells = ROWS * COLS;

  if (modeSelect.value === 'teams') {
    let redCount = 0;
    let blueCount = 0;
    state.entities.forEach((e) => {
      if (e.team === 'RED') redCount += counts[e.id] || 0;
      if (e.team === 'BLUE') blueCount += counts[e.id] || 0;
    });
    const redPct = Math.round((redCount / totalCells) * 100);
    const bluePct = Math.max(0, 100 - redPct);
    const redWon = redCount >= blueCount;
    return {
      winnerLabel: redWon ? `EQUIPO ROJO (${redPct}%)` : `EQUIPO AZUL (${bluePct}%)`,
      winnerColor: redWon ? '#ef4444' : '#3b82f6',
      ranking: [
        { tag: 'ROJO', color: '#ef4444', pct: redPct, disconnected: false },
        { tag: 'AZUL', color: '#3b82f6', pct: bluePct, disconnected: false }
      ]
    };
  }

  const ranked = state.entities
    .map((e) => ({
      id: e.id,
      tag: e.tag,
      color: e.color,
      pct: Math.round(((counts[e.id] || 0) / totalCells) * 100),
      disconnected: !!(e.disconnected || e.botTakeover)
    }))
    .sort((a, b) => b.pct - a.pct);

  const top = ranked[0] || { tag: 'Nadie', color: '#38bdf8', pct: 0 };
  return {
    winnerLabel: `${top.tag} (${top.pct}%)`,
    winnerColor: top.color,
    ranking: ranked
  };
}

export function resetReadyStatesAfterMatch() {
  state.localReady = false;
  state.lobbyAutoCountdown = null;
  state.remotePlayers.forEach((rp) => {
    rp.ready = false;
    rp.surrendered = false;
  });
  state.entities.forEach((e) => {
    if (!e.isBot) {
      e.ready = false;
    }
  });
  updateReadyButtonUI();
}

export function returnToLobbyWithoutWinner(reasonMsg = '🏳️ Todos se rindieron — volviendo a la sala sin ganador') {
  state.matchRunning = false;
  resetReadyStatesAfterMatch();
  state.isSpectator = false;
  state.postMatchActive = false;
  state.postMatchTimeLeft = 0;
  state.lastVictorySummary = null;
  state.bullets = [];
  state.bonuses = [];
  state.particles = [];
  state.laserBeams = [];
  victoryBanner.classList.add('hidden');
  timerBadge.classList.remove('urgent');
  timerBadge.classList.add('hidden');
  activeEffectsDock.innerHTML = '';
  syncTopbarLobbyOrSurrenderButton();

  state.entities.forEach((e) => {
    e.surrendered = false;
  });
  if (state.isHost) {
    state.remotePlayers.forEach((rp) => {
      rp.surrendered = false;
    });
    buildEntities();
    broadcastToClients({ type: 'match_aborted_no_winner', msg: reasonMsg });
    broadcastLobbyState();
  }
  renderLobbyList();
  renderDynamicGuide();
  evaluateLobbyStartReadiness();
  renderDominanceBar();
  lobbyOverlay.classList.remove('hidden');
  showToast(reasonMsg);
}

export function finishMatchWithWinner(customSummary = null) {
  state.matchRunning = false;
  state.isSpectator = false;
  state.leftToLobbyMenu = false;
  resetReadyStatesAfterMatch();
  state.bullets = [];
  state.bonuses = [];
  state.particles = [];
  state.laserBeams = [];
  syncTopbarLobbyOrSurrenderButton();
  timerBadge.classList.remove('urgent');
  emitGameSound('match_end');
  const summary = customSummary || buildVictorySummary();
  state.postMatchActive = true;
  state.postMatchTimeLeft = POST_MATCH_DISPLAY_SECONDS;
  showVictoryInArena(summary, state.postMatchTimeLeft);
  renderDominanceBar();
  renderActiveEffectsDock();
  broadcastMatchState(true, null, summary);
}

function buildLastStandingSummary(lastEnt) {
  const counts = computeTerritoryCounts();
  const totalCells = ROWS * COLS;
  const pct = Math.round(((counts[lastEnt.id] || 0) / totalCells) * 100);
  if (modeSelect.value === 'teams' && lastEnt.team) {
    const teamLabel = lastEnt.team === 'RED' ? 'EQUIPO ROJO' : 'EQUIPO AZUL';
    const teamColor = lastEnt.team === 'RED' ? '#ef4444' : '#3b82f6';
    return {
      winnerLabel: `${teamLabel} (${lastEnt.tag} · último en pie)`,
      winnerColor: teamColor,
      ranking: [
        { tag: `${lastEnt.tag} (${teamLabel})`, color: teamColor, pct, disconnected: false }
      ]
    };
  }
  return {
    winnerLabel: `${lastEnt.tag} (último en pie · ${pct}%)`,
    winnerColor: lastEnt.color,
    ranking: [
      { tag: lastEnt.tag, color: lastEnt.color, pct, disconnected: false }
    ]
  };
}

export function checkLastStandingWinner() {
  if (!state.isHost || !state.matchRunning) return false;
  const activeEntities = state.entities.filter((e) => !e.surrendered);
  if (activeEntities.length === 1) {
    const sole = activeEntities[0];
    const summary = buildLastStandingSummary(sole);
    showToast(`👑 ¡${sole.tag} queda de último y gana la partida!`, sole.color, true);
    finishMatchWithWinner(summary);
    return true;
  }
  if (activeEntities.length === 0) {
    returnToLobbyWithoutWinner('🏳️ Todos se retiraron — sin ganador');
    return true;
  }
  return false;
}

export function checkAllHumansSurrendered() {
  if (checkLastStandingWinner()) return true;
  if (!state.isHost || !state.matchRunning) return false;
  const humanEntities = state.entities.filter((e) => !e.isBot);
  if (humanEntities.length >= 2 && humanEntities.every((e) => !!e.surrendered)) {
    returnToLobbyWithoutWinner('🏳️ Todos los jugadores se rindieron — sin ganador');
    return true;
  }
  return false;
}

export function surrenderMatch(leaveToLobby = false) {
  if (!state.matchRunning) return;
  ensureAudioContext();
  const me = state.entities.find((e) => e.id === state.localId);
  const isMidMatchObserver = !me;
  const wasAlreadySurrendered = isMidMatchObserver || state.isSpectator || !!(me && me.surrendered);

  if (!wasAlreadySurrendered) {
    if (me) {
      me.surrendered = true;
      me.cadenceMult = 0;
      me.bonusShotsLeft = 0;
    }
    if (state.isHost) {
      showToast(
        leaveToLobby
          ? `🚪 ${me ? me.tag : 'Anfitrión'} se rindió y volvió a la sala`
          : `🏳️ ${me ? me.tag : 'Anfitrión'} se rindió — ahora es espectador`,
        me ? me.color : null,
        true
      );
      if (checkAllHumansSurrendered()) return;
      broadcastMatchState(false);
    } else {
      sendToHost({
        type: 'client_surrender',
        id: state.localId,
        tag: sanitizeInitials(initialsInput.value),
        leftToLobby: leaveToLobby
      });
    }
  }

  if (leaveToLobby) {
    state.matchRunning = false;
    state.isSpectator = false;
    state.postMatchActive = false;
    state.leftToLobbyMenu = true;
    victoryBanner.classList.add('hidden');
    timerBadge.classList.remove('urgent');
    timerBadge.classList.add('hidden');
    syncTopbarLobbyOrSurrenderButton();
    renderLobbyList();
    renderDynamicGuide();
    evaluateLobbyStartReadiness();
    lobbyOverlay.classList.remove('hidden');
    renderActiveEffectsDock();
    if (!wasAlreadySurrendered) {
      showToast('🚪 Te rendiste y volviste al menú de sala');
    } else {
      showToast('🚪 Volviste al menú de sala');
    }
    return;
  }

  state.isSpectator = true;
  syncTopbarLobbyOrSurrenderButton();
  renderActiveEffectsDock();
  if (!state.isHost) {
    showToast('🏳️ Te rendiste — quedaste como espectador hasta que acabe la partida');
  }
}

export function closeVictoryAndOpenLobby() {
  state.postMatchActive = false;
  state.postMatchTimeLeft = 0;
  state.lastVictorySummary = null;
  victoryBanner.classList.add('hidden');

  // Limpiar de la sala de espera a quienes quedaron desconectados al terminar la partida
  if (state.isHost) {
    let hadMidMatchObservers = false;
    state.remotePlayers.forEach((rp) => {
      if (rp.midMatchSpectator) {
        rp.midMatchSpectator = false;
        hadMidMatchObservers = true;
      }
    });
    let removedAny = false;
    state.entities.forEach((e) => {
      if (!e.isBot && e.id !== state.localId && (e.disconnected || e.botTakeover)) {
        state.remotePlayers.delete(e.id);
        removedAny = true;
      }
    });
    if (removedAny || hadMidMatchObservers) {
      buildEntities();
    }
    broadcastLobbyState();
  }

  renderLobbyList();
  renderDynamicGuide();
  evaluateLobbyStartReadiness();
  lobbyOverlay.classList.remove('hidden');
  renderActiveEffectsDock();
}

export function startMatchFromHost() {
  ensureAudioContext();
  const currentCode = sanitizeRoomCode(roomInput.value);
  applyRoomCodeUI(currentCode.length === 6 ? currentCode : randomRoomCode());

  buildEntities();
  state.matchTimeLeft = parseInt(durationSelect.value, 10) || 120;
  state.tenSecAlertTriggered = false;
  state.lastWholeSecond = -1;
  state.tickToggle = true;
  state.lobbyAutoCountdown = null;
  state.postMatchActive = false;
  state.postMatchTimeLeft = 0;
  state.lastVictorySummary = null;
  victoryBanner.classList.add('hidden');
  timerBadge.classList.remove('urgent');
  timerBadge.classList.remove('hidden');
  state.isSpectator = false;
  state.leftToLobbyMenu = false;
  state.matchRunning = true;
  syncTopbarLobbyOrSurrenderButton();
  lobbyOverlay.classList.add('hidden');
  playTone(587.33, 0.12, 'triangle', 0.08, 0, 880);
  showToast('¡A conquistar el mapa!');
  broadcastMatchState(false);
}
