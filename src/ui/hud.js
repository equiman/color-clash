import {
  BONUS_EFFECT_META,
  COLS,
  POST_MATCH_DISPLAY_SECONDS,
  ROWS,
  SHIELD_MAX_HITS
} from '../config.js';
import { state } from '../state.js';
import {
  activeEffectsDock,
  dominanceBarEl,
  exitToLobbyBtn,
  modeSelect,
  openLobbyBtn,
  shareBtn,
  toastEl,
  victoryBanner,
  victoryCountdownText,
  victoryRanking,
  victoryTitle
} from './dom.js';
import { broadcastToClients } from '../net/local-bus.js';

let toastTimer = null;

export function applyToastVisuals(msg, accentColor = null) {
  toastEl.textContent = msg;
  if (accentColor) {
    toastEl.style.borderColor = accentColor;
    toastEl.style.boxShadow = `0 0 18px ${accentColor}66, 0 8px 24px rgba(0, 0, 0, 0.65)`;
    toastEl.style.background = `linear-gradient(135deg, rgba(15, 23, 42, 0.97) 0%, ${accentColor}38 100%)`;
    toastEl.style.color = '#ffffff';
  } else {
    toastEl.style.borderColor = 'rgba(255, 255, 255, 0.24)';
    toastEl.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.5)';
    toastEl.style.background = 'rgba(15, 23, 42, 0.96)';
    toastEl.style.color = 'var(--text)';
  }
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2300);
}

export function showToast(msg, accentColor = null, syncRemote = false) {
  applyToastVisuals(msg, accentColor);
  if (syncRemote && state.isHost) {
    broadcastToClients({ type: 'toast_msg', msg, accentColor });
  }
}

export function syncTopbarLobbyOrSurrenderButton() {
  if (!openLobbyBtn) return;
  if (state.matchRunning) {
    if (shareBtn) shareBtn.classList.add('hidden');
  } else if (state.roomCode) {
    if (shareBtn) shareBtn.classList.remove('hidden');
  }

  if (state.matchRunning && !state.isSpectator) {
    openLobbyBtn.textContent = '🏳️ Rendirse';
    openLobbyBtn.title = 'Rendirse y quedarte como espectador hasta que termine la partida';
    if (exitToLobbyBtn) exitToLobbyBtn.classList.remove('hidden');
  } else if (state.matchRunning && state.isSpectator) {
    openLobbyBtn.textContent = '👁️ Espectador';
    openLobbyBtn.title = 'Estás observando la partida como espectador';
    if (exitToLobbyBtn) exitToLobbyBtn.classList.remove('hidden');
  } else {
    openLobbyBtn.textContent = '⚙️ Sala';
    openLobbyBtn.title = 'Abrir configuración de sala';
    if (exitToLobbyBtn) exitToLobbyBtn.classList.add('hidden');
  }
}

export function computeTerritoryCounts() {
  const counts = {};
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const owner = state.grid[r][c];
      if (owner) counts[owner] = (counts[owner] || 0) + 1;
    }
  }
  return counts;
}

export function showVictoryInArena(summary, secondsLeft = POST_MATCH_DISPLAY_SECONDS) {
  if (!summary) return;
  state.lastVictorySummary = summary;
  victoryBanner.style.borderColor = summary.winnerColor;
  victoryTitle.innerHTML = `<span>🏆 ¡Victoria de</span> <span style="color:${summary.winnerColor};">${summary.winnerLabel}</span><span>!</span>`;
  victoryRanking.innerHTML = summary.ranking
    .map((r, idx) => {
      const medal = idx === 0 ? '🥇' : (idx === 1 ? '🥈' : (idx === 2 ? '🥉' : `#${idx + 1}`));
      const offlineMark = r.disconnected ? ' 📡✕' : '';
      return `<span class="victory-rank-pill" style="border-color:${r.color};">
        <span>${medal}</span>
        <span class="dot" style="background:${r.color};margin-right:2px;"></span>
        <span>${r.tag}${offlineMark}: ${r.pct}%</span>
      </span>`;
    })
    .join('');
  victoryCountdownText.textContent = `Volviendo a la sala en ${Math.max(0, Math.ceil(secondsLeft))}s...`;
  victoryBanner.classList.remove('hidden');
}

export function renderActiveEffectsDock() {
  if (!activeEffectsDock) return;
  if (!state.matchRunning) {
    activeEffectsDock.innerHTML = '';
    return;
  }
  if (state.isSpectator) {
    const me = state.entities.find((e) => e.id === state.localId);
    const label = me && me.surrendered
      ? '👁️ Modo espectador · Esperando fin de partida'
      : '👁️ Observador · Jugará en la próxima partida';
    activeEffectsDock.innerHTML = `<div class="active-effect-chip" style="border-color:#94a3b8;color:#e2e8f0;">${label}</div>`;
    return;
  }
  const me = state.entities.find((e) => e.id === state.localId);
  if (!me || me.surrendered) {
    activeEffectsDock.innerHTML = '';
    return;
  }

  const chips = [];
  if (me.shieldHits > 0) {
    const meta = BONUS_EFFECT_META.shield;
    chips.push(`<div class="active-effect-chip" style="border-color:${meta.color};color:${meta.color};">${meta.icon} Escudo (${me.shieldHits}/${SHIELD_MAX_HITS})</div>`);
  }
  if (me.bonusShotsLeft > 0 && me.bonusMode && BONUS_EFFECT_META[me.bonusMode]) {
    const meta = BONUS_EFFECT_META[me.bonusMode];
    chips.push(`<div class="active-effect-chip" style="border-color:${meta.color};color:${meta.color};">${meta.label.toLowerCase().includes(meta.icon.toLowerCase()) ? meta.label : `${meta.icon} ${meta.label}`} (${me.bonusShotsLeft} tiros)</div>`);
  }
  const activeLaserOnMe = state.laserBeams.find((lb) => lb.toId === me.id && lb.ttl > 0);
  if (activeLaserOnMe) {
    const meta = BONUS_EFFECT_META.annihilator;
    chips.push(`<div class="active-effect-chip" style="border-color:${meta.color};color:${meta.color};">${meta.icon} ${meta.label} (${activeLaserOnMe.ttl.toFixed(1)}s)</div>`);
  }
  if ((me.shrapnelVolleysLeft || 0) > 0) {
    const meta = BONUS_EFFECT_META.shrapnel;
    chips.push(`<div class="active-effect-chip" style="border-color:${meta.color};color:${meta.color};">${meta.icon} Metralla x2 (${me.shrapnelVolleysLeft} turno más · 8 balas)</div>`);
  }
  if (me.debuffTurnsLeft > 0 && me.debuffType && BONUS_EFFECT_META[me.debuffType]) {
    const meta = BONUS_EFFECT_META[me.debuffType];
    chips.push(`<div class="active-effect-chip" style="border-color:${meta.color};color:${meta.color};">${meta.icon} ${meta.label} (${me.debuffTurnsLeft} turnos)</div>`);
  }

  activeEffectsDock.innerHTML = chips.join('');
}

export function renderDominanceBar() {
  if (!state.isHost && state.postMatchActive && state.lastVictorySummary) {
    return;
  }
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
    const redWins = redPct >= bluePct;
    dominanceBarEl.innerHTML = `
      <div class="dom-progress-track">
        <div class="dom-progress-slice" style="width:${redPct}%;background:#ef4444;"></div>
        <div class="dom-progress-slice" style="width:${bluePct}%;background:#3b82f6;"></div>
      </div>
      <div class="dom-grid two-cols">
        <div class="dom-chip ${redWins ? 'leader' : ''}" style="background:#ef4444;">${redWins ? '👑 ' : ''}ROJO ${redPct}%</div>
        <div class="dom-chip ${!redWins ? 'leader' : ''}" style="background:#3b82f6;">${!redWins ? '👑 ' : ''}AZUL ${bluePct}%</div>
      </div>
    `;
    return;
  }

  let usedPct = 0;
  const rankedItems = state.entities.map((e, idx) => {
    let pct = Math.round(((counts[e.id] || 0) / totalCells) * 100);
    if (idx === state.entities.length - 1) {
      pct = Math.max(0, 100 - usedPct);
    } else {
      usedPct += pct;
    }
    return {
      id: e.id,
      tag: e.tag,
      color: e.color,
      pct
    };
  }).sort((a, b) => b.pct - a.pct);

  const slicesHtml = rankedItems
    .map((item) => `<div class="dom-progress-slice" style="width:${item.pct}%;background:${item.color};"></div>`)
    .join('');

  const gridClass = rankedItems.length <= 2 ? 'dom-grid two-cols' : 'dom-grid';
  const chipsHtml = rankedItems.map((item, idx) => {
    const isLeader = idx === 0;
    const prefix = isLeader ? '👑' : `${idx + 1}.`;
    return `<div class="dom-chip ${isLeader ? 'leader' : ''}" style="background:${item.color};">${prefix} ${item.tag} ${item.pct}%</div>`;
  }).join('');

  dominanceBarEl.innerHTML = `
    <div class="dom-progress-track">${slicesHtml}</div>
    <div class="${gridClass}">${chipsHtml}</div>
  `;
}
