import {
  ALL_TOGGLABLE_EFFECTS,
  PEER_CONFIG,
  POST_MATCH_DISPLAY_SECONDS,
  PROBABILITY_PRESETS,
  ROWS,
  COLS
} from '../config.js';
import { state } from '../state.js';
import { playLocalSoundByName, playTone } from '../audio.js';
import {
  botLevelSelect,
  botsCountSelect,
  connBadge,
  durationSelect,
  initialsInput,
  joinRoomBtn,
  lobbyOverlay,
  modeSelect,
  timerBadge,
  timerText,
  victoryBanner
} from '../ui/dom.js';
import {
  applyToastVisuals,
  renderActiveEffectsDock,
  renderDominanceBar,
  showToast,
  showVictoryInArena,
  syncTopbarLobbyOrSurrenderButton
} from '../ui/hud.js';
import {
  applyRoomCodeUI,
  clearJoinAttemptTimer,
  evaluateLobbyStartReadiness,
  renderDynamicGuide,
  renderLobbyList,
  sanitizeInitials,
  syncBotsCountOptionsForMode,
  updateReadyButtonUI
} from '../ui/lobby.js';
import { assignInitialFullTerritory, buildEntities } from '../game/entities.js';
import {
  buildVictorySummary,
  checkAllHumansSurrendered,
  resetReadyStatesAfterMatch,
  returnToLobbyWithoutWinner
} from '../game/match.js';
import {
  broadcastToClients,
  openBroadcastChannelForRoom,
  registerBusHandlers,
  sendToHost
} from './local-bus.js';

let peerClassPromise = null;

async function loadPeerClass() {
  if (!peerClassPromise) {
    peerClassPromise = import('peerjs')
      .then((mod) => mod.default || mod.Peer || null)
      .catch(() => {
        peerClassPromise = null;
        return null;
      });
  }
  return peerClassPromise;
}

function resolveReconnectingEntity(pid, tagRaw) {
  let ent = state.entities.find((e) => !e.isBot && e.id === pid);
  if (!ent && tagRaw) {
    const cleanTag = sanitizeInitials(tagRaw);
    // Si recargó el navegador con nuevo ID, recuperar su usuario offline por sus iniciales
    // (nunca tomar un bot puro de la partida)
    ent = state.entities.find((e) => !e.isBot && e.id !== state.localId && (e.botTakeover || e.disconnected) && e.tag === cleanTag);
    if (ent && ent.id !== pid) {
      const oldId = ent.id;
      ent.id = pid;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (state.grid[r][c] === oldId) state.grid[r][c] = pid;
        }
      }
      state.bullets.forEach((b) => { if (b.ownerId === oldId) b.ownerId = pid; });
      state.bonuses.forEach((bn) => {
        if (bn.hitsByEntity && bn.hitsByEntity[oldId] !== undefined) {
          bn.hitsByEntity[pid] = (bn.hitsByEntity[pid] || 0) + bn.hitsByEntity[oldId];
          delete bn.hitsByEntity[oldId];
        }
        if (bn.lastShooterId === oldId) bn.lastShooterId = pid;
      });
      state.remotePlayers.delete(oldId);
    }
  }
  return ent || null;
}

function markRemotePlayerAliveInMatch(pid, tagRaw = null) {
  const ent = resolveReconnectingEntity(pid, tagRaw);
  const rp = state.remotePlayers.get(pid);
  if (rp) {
    rp.lastSeenAt = performance.now();
  }
  if (ent && (ent.botTakeover || ent.disconnected)) {
    ent.botTakeover = false;
    ent.disconnected = false;
    showToast(`✅ ${ent.tag} volvió y recuperó su usuario`);
  }
  return ent;
}

export function handleIncomingHostMessage(msg, conn, fallbackId) {
  const pid = msg.id || fallbackId;
  if (!pid) return;

  if (msg.type === 'client_hello' || msg.type === 'client_ping') {
    const cleanTag = sanitizeInitials(msg.tag);
    if (state.matchRunning || state.postMatchActive) {
      const matchedEnt = markRemotePlayerAliveInMatch(pid, cleanTag);
      if (matchedEnt) {
        state.remotePlayers.set(pid, {
          id: pid,
          tag: matchedEnt.tag,
          ready: true,
          aimX: matchedEnt.aimX,
          aimY: matchedEnt.aimY,
          lastSeenAt: performance.now()
        });
        if (conn) conn._playerId = pid;
        connBadge.textContent = `🟢 Anfitrión (${1 + state.remotePlayers.size} jug.)`;
        broadcastMatchState(false, pid);
      } else {
        // Jugador nuevo conectándose en plena batalla: entra solo como observador hasta la próxima partida
        const isFirstJoinMidMatch = !state.remotePlayers.has(pid);
        const prevRp = state.remotePlayers.get(pid);
        state.remotePlayers.set(pid, {
          id: pid,
          tag: cleanTag,
          ready: typeof msg.ready === 'boolean' ? msg.ready : (prevRp ? !!prevRp.ready : false),
          aimX: 390,
          aimY: 390,
          midMatchSpectator: true,
          lastSeenAt: performance.now()
        });
        if (conn) conn._playerId = pid;
        connBadge.textContent = `🟢 Anfitrión (${1 + state.remotePlayers.size} jug.)`;
        if (isFirstJoinMidMatch) {
          showToast(`👁️ ${cleanTag} entró como observador (jugará en la próxima partida)`, null, true);
        }
        broadcastMatchState(state.postMatchActive, pid, state.postMatchActive ? state.lastVictorySummary : null);
      }
      return;
    }

    const isNew = !state.remotePlayers.has(pid);
    const prev = state.remotePlayers.get(pid);
    state.remotePlayers.set(pid, {
      id: pid,
      tag: sanitizeInitials(msg.tag || (prev && prev.tag)),
      ready: typeof msg.ready === 'boolean' ? msg.ready : (prev ? !!prev.ready : false),
      aimX: prev ? prev.aimX : 390,
      aimY: prev ? prev.aimY : 390,
      lastSeenAt: performance.now()
    });
    if (conn) conn._playerId = pid;
    connBadge.textContent = `🟢 Anfitrión (${1 + state.remotePlayers.size} jug.)`;

    buildEntities();
    broadcastLobbyState();
    if (isNew) {
      showToast(`👋 ${sanitizeInitials(msg.tag)} entró a la sala`);
    }
  } else if (msg.type === 'client_surrender') {
    const ent = state.entities.find((e) => !e.isBot && e.id === pid);
    const rp = state.remotePlayers.get(pid);
    if (rp) rp.surrendered = true;
    if (ent) {
      ent.surrendered = true;
      ent.cadenceMult = 0;
      ent.bonusShotsLeft = 0;
    }
    const statusTxt = msg.leftToLobby ? 'se rindió y volvió a la sala' : 'se rindió — espectador';
    showToast(`🏳️ ${ent ? ent.tag : sanitizeInitials(msg.tag)} ${statusTxt}`, ent ? ent.color : null, true);
    if (!checkAllHumansSurrendered()) {
      broadcastMatchState(false);
    }
  } else if (msg.type === 'client_input') {
    const existingRp = state.remotePlayers.get(pid);
    if (existingRp && existingRp.midMatchSpectator) {
      existingRp.lastSeenAt = performance.now();
      return;
    }
    const ent = markRemotePlayerAliveInMatch(pid, msg.tag);
    const rp = state.remotePlayers.get(pid);
    if (rp) {
      rp.aimX = msg.aimX;
      rp.aimY = msg.aimY;
      rp.lastSeenAt = performance.now();
    }
    if (ent) {
      ent.aimX = msg.aimX;
      ent.aimY = msg.aimY;
    }
  }
}

export function handleIncomingClientMessage(msg) {
  if (connBadge.textContent.includes('Conectando') || connBadge.textContent.includes('Reintentando')) {
    connBadge.textContent = '🟢 Conectado a sala';
  }

  if (!state.hasJoinedOrHostedRoom) {
    state.hasJoinedOrHostedRoom = true;
    joinRoomBtn.disabled = false;
    joinRoomBtn.textContent = 'Unirse';
    updateReadyButtonUI();
  }
  if (msg.type === 'match_aborted_no_winner') {
    returnToLobbyWithoutWinner(msg.msg || '🏳️ Todos se rindieron — sin ganador');
    return;
  }

  if (msg.type === 'room_closed') {
    closeCurrentRoom(false);
    connBadge.textContent = '🔴 Sala cerrada por el anfitrión';
    showToast(`🔒 El anfitrión cerró la sala ${msg.room || ''}`);
    buildEntities();
    return;
  }

  if (msg.type === 'sound_event') {
    playLocalSoundByName(msg.soundName, msg.arg);
    return;
  }

  if (msg.type === 'toast_msg') {
    applyToastVisuals(msg.msg, msg.accentColor || null);
    return;
  }

  if (msg.type === 'lobby_state') {
    if (typeof msg.spawnProbPreset === 'string' && PROBABILITY_PRESETS[msg.spawnProbPreset]) {
      state.spawnProbPreset = msg.spawnProbPreset;
    }
    if (typeof msg.bulletBounceEnabled === 'boolean') {
      state.bulletBounceEnabled = msg.bulletBounceEnabled;
    }
    if (Array.isArray(msg.enabledEffects) && msg.enabledEffects.length) {
      state.enabledEffects = new Set(msg.enabledEffects.filter((c) => ALL_TOGGLABLE_EFFECTS.includes(c)));
    }
    if (msg.mode) { modeSelect.value = msg.mode; syncBotsCountOptionsForMode(); }
    if (msg.botLevel) botLevelSelect.value = msg.botLevel;
    if (msg.botsCount !== undefined) botsCountSelect.value = String(Math.min(8, Math.max(2, parseInt(msg.botsCount, 10) || 2)));
    if (msg.duration) durationSelect.value = String(msg.duration);

    if (!state.matchRunning && !state.postMatchActive) {
      state.entities = (msg.entities || []).map((e) => ({
        ...e,
        aimX: 390,
        aimY: 390,
        baseCadence: 1.0,
        cadenceMult: 1.0,
        powerMult: 1,
        bonusShotsLeft: 0,
        bonusMode: null,
        shieldHits: 0,
        debuffType: null,
        debuffTurnsLeft: 0,
        hurtFlashTimer: 0
      }));
      assignInitialFullTerritory();
      renderDominanceBar();
    }
    renderLobbyList();
    renderDynamicGuide();
    evaluateLobbyStartReadiness();
  } else if (msg.type === 'match_state') {
    const wasRunning = state.matchRunning;
    if (!msg.matchRunning) {
      state.leftToLobbyMenu = false;
    }
    state.matchRunning = state.leftToLobbyMenu ? false : !!msg.matchRunning;
    let enteredAsMidMatchObserver = false;
    if (!state.matchRunning) {
      state.isSpectator = false;
    } else {
      const meInMsg = Array.isArray(msg.entities) ? msg.entities.find((e) => e.id === state.localId) : null;
      if (!meInMsg) {
        if (!state.isSpectator) enteredAsMidMatchObserver = true;
        state.isSpectator = true;
      } else if (meInMsg.surrendered) {
        state.isSpectator = true;
      }
    }
    syncTopbarLobbyOrSurrenderButton();
    state.matchTimeLeft = Number(msg.matchTimeLeft) || 0;
    // Solo actualizar tablero, entidades, balas y bonus mientras la partida está activa
    // o justo cuando llega el paquete final con msg.ended; durante postMatchActive congelamos el mapa final
    if (state.matchRunning || msg.ended || !state.postMatchActive) {
      if (Array.isArray(msg.grid) && msg.grid.length === ROWS) {
        state.grid = msg.grid;
      }
      const localMe = state.entities.find((e) => e.id === state.localId);
      const keepAimX = localMe ? localMe.aimX : 390;
      const keepAimY = localMe ? localMe.aimY : 390;

      if (Array.isArray(msg.entities)) {
        state.entities = msg.entities;
      }
      const updatedMe = state.entities.find((e) => e.id === state.localId);
      if (updatedMe) {
        updatedMe.aimX = keepAimX;
        updatedMe.aimY = keepAimY;
      }
      state.bullets = msg.ended ? [] : (Array.isArray(msg.bullets) ? msg.bullets : []);
      state.bonuses = msg.ended ? [] : (Array.isArray(msg.bonuses) ? msg.bonuses : []);
      state.laserBeams = msg.ended ? [] : (Array.isArray(msg.laserBeams) ? msg.laserBeams : []);
    }

    const ceilSec = Math.ceil(state.matchTimeLeft);
    const mins = Math.floor(ceilSec / 60);
    const secs = ceilSec % 60;
    timerText.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    timerBadge.classList.remove('hidden');
    timerBadge.classList.toggle('urgent', state.matchTimeLeft <= 5.0 && state.matchTimeLeft > 0);

    if (!wasRunning && state.matchRunning && !state.leftToLobbyMenu) {
      state.postMatchActive = false;
      victoryBanner.classList.add('hidden');
      lobbyOverlay.classList.add('hidden');
      playTone(587.33, 0.12, 'triangle', 0.08, 0, 880);
      if (enteredAsMidMatchObserver) {
        showToast('👁️ Partida en curso — entraste como observador hasta la próxima partida');
      }
    }
    if (msg.ended) {
      resetReadyStatesAfterMatch();
    }
    if (msg.ended && !state.postMatchActive) {
      state.postMatchActive = true;
      state.postMatchTimeLeft = POST_MATCH_DISPLAY_SECONDS;
      const summary = msg.victorySummary || buildVictorySummary();
      showVictoryInArena(summary, state.postMatchTimeLeft);
      renderActiveEffectsDock();
    }
    renderDominanceBar();
    renderActiveEffectsDock();
  }
}

export function broadcastLobbyState() {
  if (!state.isHost) return;
  broadcastToClients({
    type: 'lobby_state',
    spawnProbPreset: state.spawnProbPreset,
    bulletBounceEnabled: state.bulletBounceEnabled,
    enabledEffects: Array.from(state.enabledEffects),
    mode: modeSelect.value,
    botLevel: botLevelSelect.value,
    botsCount: botsCountSelect.value,
    duration: durationSelect.value,
    entities: state.entities.map((e) => ({
      id: e.id,
      tag: e.tag,
      isBot: e.isBot,
      botLevel: e.botLevel,
      ready: e.ready,
      team: e.team,
      color: e.color,
      x: e.x,
      y: e.y,
      angle: e.angle
    }))
  });
}

export function broadcastMatchState(ended = false, specificClientId = null, victorySummary = null) {
  if (!state.isHost) return;
  broadcastToClients({
    type: 'match_state',
    matchRunning: state.matchRunning,
    ended,
    victorySummary,
    matchTimeLeft: state.matchTimeLeft,
    grid: state.grid,
    entities: state.entities,
    bullets: state.bullets,
    bonuses: state.bonuses,
    laserBeams: state.laserBeams
  }, specificClientId);
}

export function sendClientHelloOrReady() {
  if (state.isHost) return;
  const tag = sanitizeInitials(initialsInput.value);
  sendToHost({
    type: 'client_hello',
    id: state.localId,
    tag,
    ready: state.localReady
  });
}

export function sendClientInput() {
  if (state.isHost) return;
  const me = state.entities.find((e) => e.id === state.localId);
  if (!me) return;
  sendToHost({
    type: 'client_input',
    id: state.localId,
    tag: sanitizeInitials(initialsInput.value),
    aimX: me.aimX,
    aimY: me.aimY
  });
}

export function clearNetTimers() {
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
  }
  if (state.clientHeartbeatTimer) {
    clearInterval(state.clientHeartbeatTimer);
    state.clientHeartbeatTimer = null;
  }
  if (state.hostHeartbeatTimer) {
    clearInterval(state.hostHeartbeatTimer);
    state.hostHeartbeatTimer = null;
  }
}

export function closeCurrentRoom(notify = false) {
  const hadActiveRoom = Boolean(
    state.hasJoinedOrHostedRoom ||
    (state.peer && !state.peer.destroyed) ||
    state.hostConn ||
    state.clientConns.size > 0 ||
    state.clientRoomId
  );
  const previousCode = state.roomCode || state.clientRoomId;

  clearNetTimers();
  clearJoinAttemptTimer();
  state.reconnectAttempts = 0;
  state.lobbyAutoCountdown = null;
  joinRoomBtn.disabled = false;
  joinRoomBtn.textContent = 'Unirse';

  if (state.isHost && state.clientConns.size > 0) {
    broadcastToClients({ type: 'room_closed', room: previousCode });
  }

  state.clientConns.forEach((conn) => {
    try { conn.close(); } catch (_) {}
  });
  state.clientConns.clear();
  state.remotePlayers.clear();

  if (state.hostConn) {
    try { state.hostConn.close(); } catch (_) {}
    state.hostConn = null;
  }

  if (state.peer) {
    try { state.peer.destroy(); } catch (_) {}
    state.peer = null;
  }

  if (state.bcChannel) {
    try { state.bcChannel.close(); } catch (_) {}
    state.bcChannel = null;
  }

  state.clientRoomId = null;
  state.hasJoinedOrHostedRoom = false;
  state.localReady = false;
  updateReadyButtonUI();

  if (notify && hadActiveRoom && previousCode) {
    showToast(`🔒 Sala anterior (${previousCode}) cerrada`);
  }
}

export async function setupHostPeer(code) {
  closeCurrentRoom(false);
  state.isHost = true;
  state.hasJoinedOrHostedRoom = true;
  state.localReady = false;
  updateReadyButtonUI();
  state.clientRoomId = null;
  applyRoomCodeUI(code);
  openBroadcastChannelForRoom(code);

  try {
    const url = new URL(window.location.href);
    url.searchParams.set('sala', code);
    window.history.replaceState({}, '', url.toString());
  } catch (_) {}

  buildEntities();
  connBadge.textContent = 'Creando sala...';
  connBadge.classList.remove('hidden');

  // Anuncio periódico en sala de espera para cualquier invitado que entre tarde
  state.hostHeartbeatTimer = setInterval(() => {
    if (state.isHost && !state.matchRunning) {
      broadcastLobbyState();
    }
  }, 1500);

  const PeerClass = await loadPeerClass();
  // Si el usuario cerró o cambió de sala mientras se cargaba el chunk de PeerJS, abortar
  if (!state.isHost || state.roomCode !== code) return;

  if (!PeerClass) {
    connBadge.textContent = '🟡 Local (sin PeerJS)';
    return;
  }

  const hostPeerId = `cc_room_${code.toLowerCase()}`;
  state.peer = new PeerClass(hostPeerId, PEER_CONFIG);

  state.peer.on('open', () => {
    connBadge.textContent = `🟢 Anfitrión (${1 + state.remotePlayers.size} jug.)`;
    buildEntities();
    broadcastLobbyState();
    showToast(`🔗 Enlace copiado para compartirlo (Sala ${code})`);
  });

  state.peer.on('connection', (conn) => {
    conn.on('open', () => {
      state.clientConns.set(conn.peer, conn);
      connBadge.textContent = `🟢 Anfitrión (${1 + Math.max(state.remotePlayers.size, state.clientConns.size)} jug.)`;
      broadcastLobbyState();
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.target && msg.target !== 'host') return;
      handleIncomingHostMessage(msg, conn, conn.peer);
    });

    conn.on('close', () => {
      state.clientConns.delete(conn.peer);
      if (conn._playerId) {
        if (!state.matchRunning && !state.postMatchActive) {
          state.remotePlayers.delete(conn._playerId);
          buildEntities();
          broadcastLobbyState();
        } else {
          // Durante la partida: no borrar al jugador; iniciar ventana de 10 turnos de reconexión
          const rp = state.remotePlayers.get(conn._playerId);
          if (rp) rp.lastSeenAt = 0;
        }
      }
    });

    conn.on('error', () => {});
  });

  state.peer.on('disconnected', () => {
    if (state.isHost && state.peer && !state.peer.destroyed) {
      try { state.peer.reconnect(); } catch (_) {}
    }
  });

  state.peer.on('error', (err) => {
    if (err && err.type === 'unavailable-id') {
      showToast(`La sala ${code} ya existe. Intentando unirte...`);
      setupClientPeer(code);
    } else {
      connBadge.textContent = '🟡 Sala local activa';
      buildEntities();
      showToast('Servidor P2P lento — sala lista en red local');
    }
  });
}

export function connectDialHostOnOpenPeer(code) {
  if (!state.peer || state.peer.destroyed || state.isHost || state.clientRoomId !== code) return;

  const targetPeerId = `cc_room_${code.toLowerCase()}`;
  if (state.hostConn) {
    try { state.hostConn.close(); } catch (_) {}
    state.hostConn = null;
  }

  const conn = state.peer.connect(targetPeerId, { reliable: true, serialization: 'json' });
  state.hostConn = conn;
  let opened = false;

  const dialTimeout = setTimeout(() => {
    if (!opened && !state.isHost && state.clientRoomId === code) {
      state.reconnectAttempts++;
      connBadge.textContent = `🔄 Buscando sala ${code} (${state.reconnectAttempts})...`;
      connectDialHostOnOpenPeer(code);
    }
  }, 5000);

  conn.on('open', () => {
    opened = true;
    state.reconnectAttempts = 0;
    clearTimeout(dialTimeout);
    clearJoinAttemptTimer();
    connBadge.textContent = '🟢 Conectado';
    state.hasJoinedOrHostedRoom = true;
    joinRoomBtn.disabled = false;
    joinRoomBtn.textContent = '✅ Unido';
    updateReadyButtonUI();
    sendClientHelloOrReady();
    showToast(`Conectado a la sala ${code}`);
  });

  conn.on('data', (msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.target && msg.target !== 'client') return;
    if (msg.targetId && msg.targetId !== state.localId) return;
    handleIncomingClientMessage(msg);
  });

  conn.on('close', () => {
    clearTimeout(dialTimeout);
    if (!state.isHost && state.clientRoomId === code) {
      connBadge.textContent = '🔴 Reconectando...';
      state.reconnectTimer = setTimeout(() => connectDialHostOnOpenPeer(code), 1500);
    }
  });

  conn.on('error', () => {
    clearTimeout(dialTimeout);
  });
}

async function attemptClientPeerConnection(code) {
  const PeerClass = await loadPeerClass();
  if (state.isHost || state.clientRoomId !== code) return;

  if (!PeerClass) {
    connBadge.textContent = '🟡 Canal local';
    return;
  }
  if (state.peer) {
    try { state.peer.destroy(); } catch (_) {}
    state.peer = null;
  }

  state.peer = new PeerClass(undefined, PEER_CONFIG);

  state.peer.on('open', () => {
    connectDialHostOnOpenPeer(code);
  });

  state.peer.on('disconnected', () => {
    if (!state.isHost && state.peer && !state.peer.destroyed) {
      try { state.peer.reconnect(); } catch (_) {}
    }
  });

  state.peer.on('error', (err) => {
    if (!state.isHost && state.clientRoomId === code) {
      state.reconnectAttempts++;
      const reason = err && err.type === 'peer-unavailable'
        ? `Esperando anfitrión ${code}...`
        : `Reintentando (${state.reconnectAttempts})...`;
      connBadge.textContent = `🔄 ${reason}`;
      clearTimeout(state.reconnectTimer);
      state.reconnectTimer = setTimeout(() => {
        if (state.peer && !state.peer.destroyed && state.peer.open) {
          connectDialHostOnOpenPeer(code);
        } else {
          attemptClientPeerConnection(code);
        }
      }, 1800);
    }
  });
}

export function setupClientPeer(code) {
  closeCurrentRoom(false);
  state.isHost = false;
  state.clientRoomId = code;
  applyRoomCodeUI(code);
  openBroadcastChannelForRoom(code);

  try {
    const url = new URL(window.location.href);
    url.searchParams.set('sala', code);
    window.history.replaceState({}, '', url.toString());
  } catch (_) {}

  connBadge.textContent = `🔄 Conectando a ${code}...`;
  connBadge.classList.remove('hidden');
  joinRoomBtn.disabled = true;
  joinRoomBtn.textContent = '🔄 Conectando...';

  clearJoinAttemptTimer();
  state.joinAttemptTimer = setTimeout(() => {
    if (!state.isHost && state.clientRoomId === code && !state.hasJoinedOrHostedRoom) {
      clearNetTimers();
      if (state.peer) {
        try { state.peer.destroy(); } catch (_) {}
        state.peer = null;
      }
      if (state.hostConn) {
        try { state.hostConn.close(); } catch (_) {}
        state.hostConn = null;
      }
      state.clientRoomId = null;
      joinRoomBtn.disabled = false;
      joinRoomBtn.textContent = 'Unirse';
      connBadge.textContent = '⏱️ Tiempo agotado';
      showToast(`⏱️ No se pudo conectar a la sala ${code} (tiempo agotado)`);
    }
  }, 12000);

  buildEntities();
  sendClientHelloOrReady();

  state.clientHeartbeatTimer = setInterval(() => {
    if (!state.isHost && state.clientRoomId === code) {
      sendClientHelloOrReady();
      if (state.matchRunning) {
        sendClientInput();
      }
    }
  }, 900);

  attemptClientPeerConnection(code);
}

registerBusHandlers(handleIncomingHostMessage, handleIncomingClientMessage);
