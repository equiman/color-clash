import { ALL_TOGGLABLE_EFFECTS, COLS, ROWS } from './config.js';

function initLocalPlayerId() {
  try {
    const existing = sessionStorage.getItem('cc_tab_player_id') || localStorage.getItem('cc_persistent_player_id');
    if (existing) {
      sessionStorage.setItem('cc_tab_player_id', existing);
      return existing;
    }
    const created = 'p_' + Math.random().toString(36).slice(2, 8);
    sessionStorage.setItem('cc_tab_player_id', created);
    localStorage.setItem('cc_persistent_player_id', created);
    return created;
  } catch (_) {
    return 'p_' + Math.random().toString(36).slice(2, 8);
  }
}

export const state = {
  // Configuración de sala y guía
  activeGuideTab: 'rules',
  enabledEffects: new Set(ALL_TOGGLABLE_EFFECTS),
  bulletBounceEnabled: true,
  spawnProbPreset: 'balanced',

  // Audio
  audioCtx: null,
  soundEnabled: true,

  // Red multijugador P2P + Lobby
  peer: null,
  hostConn: null,
  clientConns: new Map(),
  isHost: true,
  roomCode: '',
  localId: initLocalPlayerId(),
  localReady: false,
  hasJoinedOrHostedRoom: false,
  remotePlayers: new Map(), // id -> { id, tag, ready, aimX, aimY }
  lobbyAutoCountdown: null,
  joinAttemptTimer: null,

  // Red local (BroadcastChannel + temporizadores)
  bcChannel: null,
  clientRoomId: null,
  reconnectTimer: null,
  clientHeartbeatTimer: null,
  hostHeartbeatTimer: null,
  reconnectAttempts: 0,

  // Mundo de juego
  grid: Array.from({ length: ROWS }, () => Array(COLS).fill(null)),
  entities: [],
  bullets: [],
  bonuses: [],
  particles: [],
  laserBeams: [],

  // Estado de la partida
  matchRunning: false,
  isSpectator: false,
  leftToLobbyMenu: false,
  postMatchActive: false,
  postMatchTimeLeft: 0,
  lastVictorySummary: null,
  matchTimeLeft: 120,
  tenSecAlertTriggered: false,
  lastWholeSecond: -1,
  tickToggle: true,

  bonusSpawnTimer: 3.5,
  lastFrameTime: performance.now(),
  netSyncAccum: 0
};
