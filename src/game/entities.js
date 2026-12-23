import { CELL_H, CELL_W, COLS, MAX_PLAYERS, PALETTE, ROWS } from '../config.js';
import { state } from '../state.js';
import { botLevelSelect, botsCountSelect, initialsInput, modeSelect } from '../ui/dom.js';
import { renderDominanceBar } from '../ui/hud.js';
import {
  evaluateLobbyStartReadiness,
  renderDynamicGuide,
  renderLobbyList,
  sanitizeInitials,
  saveInitialsToStorage
} from '../ui/lobby.js';

export function getSpawnPoints(count) {
  const spots = [
    { x: 135, y: 135 },
    { x: 645, y: 645 },
    { x: 645, y: 135 },
    { x: 135, y: 645 },
    { x: 390, y: 115 },
    { x: 390, y: 665 },
    { x: 115, y: 390 },
    { x: 665, y: 390 }
  ];
  return spots.slice(0, count);
}

export function assignInitialFullTerritory() {
  state.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  if (!state.entities.length) return;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cx = (c + 0.5) * CELL_W;
      const cy = (r + 0.5) * CELL_H;
      let bestEnt = state.entities[0];
      let bestDist = Infinity;
      for (let i = 0; i < state.entities.length; i++) {
        const d = Math.hypot(cx - state.entities[i].x, cy - state.entities[i].y);
        if (d < bestDist) {
          bestDist = d;
          bestEnt = state.entities[i];
        }
      }
      state.grid[r][c] = bestEnt.id;
    }
  }
}

export function buildEntities() {
  const mode = modeSelect.value;
  const botLevel = botLevelSelect.value;
  const localTag = sanitizeInitials(initialsInput.value);
  if (initialsInput.value.trim().length >= 2) {
    initialsInput.value = localTag;
    saveInitialsToStorage(localTag);
  }

  const roster = [{ id: state.localId, tag: localTag, isBot: false, botLevel: null, ready: state.localReady }];

  state.remotePlayers.forEach((rp) => {
    rp.midMatchSpectator = false;
    if (roster.length < MAX_PLAYERS) {
      roster.push({ id: rp.id, tag: rp.tag, isBot: false, botLevel: null, ready: !!rp.ready });
    }
  });

  const targetSlots = Math.min(MAX_PLAYERS, Math.max(2, parseInt(botsCountSelect.value, 10) || 2));
  const effectiveBots = Math.max(0, targetSlots - roster.length);

  for (let i = 1; i <= effectiveBots; i++) {
    roster.push({ id: `bot_${i}`, tag: `BOT${i}`, isBot: true, botLevel, ready: true });
  }

  const spawns = getSpawnPoints(roster.length);
  state.entities = roster.map((p, idx) => {
    const team = mode === 'teams' ? (idx % 2 === 0 ? 'RED' : 'BLUE') : null;
    const color = mode === 'teams'
      ? (team === 'RED' ? '#ef4444' : '#3b82f6')
      : PALETTE[idx % PALETTE.length];

    const rp = state.remotePlayers.get(p.id);
    return {
      id: p.id,
      tag: p.tag,
      isBot: p.isBot,
      botLevel: p.botLevel,
      ready: p.ready,
      team,
      color,
      x: spawns[idx].x,
      y: spawns[idx].y,
      angle: Math.atan2(390 - spawns[idx].y, 390 - spawns[idx].x),
      aimX: rp ? rp.aimX : 390,
      aimY: rp ? rp.aimY : 390,
      fireCooldown: 0.25,
      // Cadencia base de daño recibido / recuperación (0.0 a 1.0) + multiplicador de poder (1 a 4)
      baseCadence: 1.0,
      cadenceMult: 1.0,
      powerMult: 1,
      bonusShotsLeft: 0,
      bonusMode: null, // 'x2' | 'x4' | 'burst' | 'shrapnel'
      shrapnelVolleysLeft: 0,
      shrapnelTurnAccum: 0,
      shrapnelX: null,
      shrapnelY: null,
      shrapnelAngleOffset: 0,
      shrapnelMult: 1,
      shrapnelCount: 0,
      shieldHits: 0,
      debuffType: null, // 'freeze' | 'slow' | 'chaos'
      debuffTurnsLeft: 0,
      debuffTurnAccum: 0,
      hurtFlashTimer: 0,
      hurtRecoveryDelay: 0,
      consecutiveHitsByAttacker: null,
      consecutiveHitsCount: 0,
      timeSinceLastHit: 999,
      hadX2: false,
      hadX4: false,
      homeTeam: team,
      homeColor: color,
      betrayalTurnsLeft: 0,
      betrayalTurnAccum: 0,
      betrayalTargetId: null,
      activeBonusColor: null,
      botThinkTimer: Math.random() * 0.25,
      botTakeover: false,
      disconnected: false,
      surrendered: false
    };
  });

  assignInitialFullTerritory();
  state.bullets = [];
  state.bonuses = [];
  state.particles = [];
  state.laserBeams = [];
  state.bonusSpawnTimer = 2.8;
  renderLobbyList();
  renderDynamicGuide();
  evaluateLobbyStartReadiness();
  renderDominanceBar();
}

export function updateCadence(ent) {
  if (ent.disconnected && !ent.botTakeover) {
    ent.cadenceMult = 0.0;
    return;
  }

  if (ent.debuffType === 'freeze' && ent.debuffTurnsLeft > 0) {
    ent.cadenceMult = 0.0;
    return;
  }

  let mult = ent.baseCadence;
  if (ent.debuffType === 'slow' && ent.debuffTurnsLeft > 0) {
    mult *= 0.5;
  }

  if (ent.bonusShotsLeft > 0 && (ent.bonusMode === 'x2' || ent.bonusMode === 'x4' || ent.bonusMode === 'x8')) {
    mult *= ent.powerMult;
  }

  ent.cadenceMult = Number(Math.max(0.0, Math.min(8.0, mult)).toFixed(1));
}
