import {
  ALL_TOGGLABLE_EFFECTS,
  BONUS_EFFECT_META,
  MAX_PLAYERS,
  PROBABILITY_PRESETS,
  RANDOM_TAGS,
  STORAGE_KEY_INITIALS
} from '../config.js';
import { state } from '../state.js';
import {
  botLevelSelect,
  botsCountSelect,
  createRoomBtn,
  durationSelect,
  dynamicGuideBox,
  lobbyCountdownText,
  lobbyCountText,
  modeSelect,
  playerListEl,
  readyBtn,
  roomBadge,
  roomCodeText,
  roomInput,
  shareBtn,
  startMatchBtn
} from './dom.js';
import { showToast } from './hud.js';
import { loadSoundPreference } from '../audio.js';
import { getEffectiveCategoryProbabilities, isEffectEnabled, toggleEffectInRoom } from '../game/bonus.js';
import { broadcastLobbyState } from '../net/multiplayer.js';

export function randomTag() {
  return RANDOM_TAGS[Math.floor(Math.random() * RANDOM_TAGS.length)];
}

export function saveInitialsToStorage(tag) {
  try {
    if (tag && tag.length >= 2) localStorage.setItem(STORAGE_KEY_INITIALS, tag);
  } catch (_) {}
}

export function loadInitialsFromStorage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_INITIALS);
    if (saved && saved.trim().length >= 2) {
      return saved.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    }
  } catch (_) {}
  return null;
}

export function sanitizeInitials(raw) {
  const cleaned = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (cleaned.length >= 2) return cleaned;
  return randomTag();
}

// Código alfanumérico de 6 caracteres de alta entropía sin caracteres ambiguos (O/0, I/1)
export function randomRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint32Array(6);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < 6; i++) arr[i] = Math.floor(Math.random() * 0xffffffff);
  }
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[arr[i] % alphabet.length];
  }
  return out;
}

export function sanitizeRoomCode(raw) {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function applyRoomCodeUI(code) {
  state.roomCode = code;
  roomInput.value = code;
  roomCodeText.textContent = code;
  roomBadge.classList.remove('hidden');
  if (state.matchRunning) {
    shareBtn.classList.add('hidden');
  } else {
    shareBtn.classList.remove('hidden');
  }
}

export async function copyRoomShareInfo() {
  const codeToShare = sanitizeRoomCode(roomInput.value) || state.roomCode || randomRoomCode();
  applyRoomCodeUI(codeToShare);

  const url = new URL(window.location.href);
  url.searchParams.set('sala', codeToShare);
  window.history.replaceState({}, '', url.toString());

  try {
    await navigator.clipboard.writeText(url.toString());
    showToast(`📋 Enlace y sala ${codeToShare} copiados`);
  } catch (_) {
    showToast(`Sala: ${codeToShare}`);
  }
}

export async function copyRoomInviteLink(code) {
  const url = new URL(window.location.href);
  url.searchParams.set('sala', code);
  try {
    window.history.replaceState({}, '', url.toString());
  } catch (_) {}
  try {
    await navigator.clipboard.writeText(url.toString());
  } catch (_) {}
}

export function clearJoinAttemptTimer() {
  if (state.joinAttemptTimer) {
    clearTimeout(state.joinAttemptTimer);
    state.joinAttemptTimer = null;
  }
}

export function syncRoomActionButtons() {
  if (state.isHost && state.hasJoinedOrHostedRoom) {
    createRoomBtn.disabled = false;
    createRoomBtn.textContent = '🔗 Compartir sala';
  } else {
    createRoomBtn.disabled = false;
    createRoomBtn.textContent = 'Crear sala';
  }
}

export function updateReadyButtonUI() {
  readyBtn.disabled = !state.hasJoinedOrHostedRoom;
  if (!state.hasJoinedOrHostedRoom) {
    state.localReady = false;
    readyBtn.textContent = '✋ Listo';
    readyBtn.classList.remove('ready-on');
    readyBtn.title = 'Crea una sala o únete a una primero';
  } else {
    readyBtn.title = '';
    readyBtn.textContent = state.localReady ? '✅ Listo' : '✋ Listo';
    readyBtn.classList.toggle('ready-on', state.localReady);
  }
  syncRoomActionButtons();
}

export function syncBotsCountOptionsForMode() {
  const isTeams = modeSelect.value === 'teams';
  Array.from(botsCountSelect.options).forEach((opt) => {
    const val = parseInt(opt.value, 10);
    const isOdd = val % 2 !== 0;
    opt.disabled = isTeams && isOdd;
    opt.hidden = isTeams && isOdd;
  });
  let current = parseInt(botsCountSelect.value, 10) || 2;
  if (isTeams && current % 2 !== 0) {
    current = Math.min(MAX_PLAYERS, current + 1);
    botsCountSelect.value = String(current);
  }
  return current;
}

export function getTotalParticipantsCount() {
  const humanCount = 1 + state.remotePlayers.size;
  const isTeams = modeSelect.value === 'teams';
  let targetSlots = Math.min(MAX_PLAYERS, Math.max(2, parseInt(botsCountSelect.value, 10) || 2));
  if (isTeams && targetSlots % 2 !== 0) {
    targetSlots = targetSlots < MAX_PLAYERS ? targetSlots + 1 : targetSlots - 1;
    botsCountSelect.value = String(targetSlots);
  }
  let total = Math.max(humanCount, Math.min(MAX_PLAYERS, targetSlots));
  if (isTeams && total % 2 !== 0) {
    total = Math.min(MAX_PLAYERS, total + 1);
  }
  const effectiveBots = Math.max(0, total - humanCount);
  return { humanCount, effectiveBots, total };
}

export function evaluateLobbyStartReadiness() {
  const { humanCount, total } = getTotalParticipantsCount();
  lobbyCountText.textContent = String(total);

  if (total < 2) {
    startMatchBtn.disabled = true;
    lobbyCountdownText.textContent = 'Mínimo 2 jugadores';
    return;
  }

  if (!state.isHost) {
    startMatchBtn.disabled = true;
    startMatchBtn.textContent = '⏳ Esperando anfitrión';
  } else {
    startMatchBtn.disabled = false;
    startMatchBtn.textContent = '▶ Iniciar';
  }

  const allHumansReady = Boolean(state.localReady) && Array.from(state.remotePlayers.values()).every((p) => Boolean(p.ready));
  if (humanCount >= 2 && allHumansReady && !state.matchRunning && !state.postMatchActive) {
    if (state.lobbyAutoCountdown === null) {
      state.lobbyAutoCountdown = 3.0;
    }
  } else {
    state.lobbyAutoCountdown = null;
    lobbyCountdownText.textContent = humanCount >= 2
      ? 'Todos deben marcar Listo (o inicia el anfitrión)'
      : '1 jugador + bot listo para jugar';
  }
}

export function renderLobbyList() {
  if (!state.entities.length) return;
  playerListEl.innerHTML = state.entities.map((e) => {
    const teamTag = e.team ? ` <span style="color:var(--muted);font-size:0.74rem;">· ${e.team}</span>` : '';
    const roleTag = !e.isBot
      ? ` <span style="color:var(--muted);font-size:0.74rem;">(${e.id === state.localId ? 'Tú' : 'Jugador'})</span>`
      : '';
    const statusBadge = e.isBot
      ? `<span class="badge-ready">BOT</span>`
      : (e.ready ? `<span class="badge-ready">LISTO</span>` : `<span class="badge-wait">ESPERANDO</span>`);

    return `<div class="player-item">
      <span><span class="dot" style="background:${e.color};"></span><strong>${e.tag}</strong>${roleTag}${teamTag}</span>
      ${statusBadge}
    </div>`;
  }).join('');
}

export function renderDynamicGuide() {
  const mode = modeSelect.value;
  const slotsCount = Math.min(8, Math.max(2, parseInt(botsCountSelect.value, 10) || 2));
  const botLevel = botLevelSelect.options[botLevelSelect.selectedIndex].text;
  const dur = durationSelect.options[durationSelect.selectedIndex].text;

  const tabsHeader = `
    <h3>
      <span>📖 Instrucciones</span>
      <span style="color:#93c5fd;font-size:0.72rem;">${dur} · ${botLevel} (${slotsCount} cupos)</span>
    </h3>
    <div class="guide-tabs">
      <button type="button" class="guide-tab-btn ${state.activeGuideTab === 'rules' ? 'active' : ''}" data-guide-tab="rules">📜 Reglas</button>
      <button type="button" class="guide-tab-btn ${state.activeGuideTab === 'pos' ? 'active' : ''}" data-guide-tab="pos">⚡ Ventajas</button>
      <button type="button" class="guide-tab-btn ${state.activeGuideTab === 'neg' ? 'active' : ''}" data-guide-tab="neg">☠️ Sabotajes</button>
      <button type="button" class="guide-tab-btn ${state.activeGuideTab === 'surprise' ? 'active' : ''}" data-guide-tab="surprise">🍀 Suerte</button>
    </div>
  `;

  let tabBody = '';
  if (state.activeGuideTab === 'rules') {
    const modeRule = mode === 'teams'
      ? '<strong>Modo Equipos (Rojo vs Azul):</strong> Solo permite cantidad <strong>par</strong> de jugadores. Gana el equipo con más territorio. En las <strong>ventajas</strong> gana el último jugador que dispare; en los <strong>sabotajes</strong> se asigna al azar entre los jugadores que menos dispararon al objetivo.'
      : '<strong>Modo Todos contra todos (FFA):</strong> Permite cantidades <strong>pares e impares</strong> y cada cañón defiende su color. En las <strong>ventajas</strong> gana quien más disparos dio al objetivo; en los <strong>sabotajes</strong> se asigna al azar entre quienes menos disparos alcanzaron.';

    const bounceDisabledAttr = state.isHost ? '' : 'disabled';
    const bounceCheckedAttr = state.bulletBounceEnabled ? 'checked' : '';
    const bounceStatusText = state.bulletBounceEnabled
      ? 'ON — Las balas rebotan en las paredes (hasta 4 rebotes)'
      : 'OFF — Las balas se destruyen al tocar una pared';

    const probs = getEffectiveCategoryProbabilities();
    const presetOptionsHtml = Object.entries(PROBABILITY_PRESETS)
      .map(([key, cfg]) => `<option value="${key}" ${state.spawnProbPreset === key ? 'selected' : ''}>${cfg.label}</option>`)
      .join('');
    const probDisabledAttr = state.isHost ? '' : 'disabled';

    tabBody = `
      <div class="prob-preset-card">
        <div class="prob-preset-header">
          <span class="prob-preset-title">⚙️ Probabilidad de aparición</span>
          <select id="spawnProbSelect" class="prob-preset-select" ${probDisabledAttr} title="${state.isHost ? 'Ajustar probabilidad de Ventajas, Sabotajes y Suerte' : 'Solo el anfitrión puede cambiar esta regla'}">
            ${presetOptionsHtml}
          </select>
        </div>
        <div class="prob-split-bar">
          <div style="width:${probs.good}%;background:#22c55e;"></div>
          <div style="width:${probs.bad}%;background:#ef4444;"></div>
          <div style="width:${probs.luck}%;background:#38bdf8;"></div>
        </div>
        <div class="prob-split-legend">
          <span style="color:#4ade80;">⚡ Ventajas: ${probs.good}%</span>
          <span style="color:#f87171;">☠️ Sabotajes: ${probs.bad}%</span>
          <span style="color:#7dd3fc;">🍀 Suerte: ${probs.luck}%</span>
        </div>
      </div>
      <div class="rule-toggle-card">
        <div class="rule-toggle-info">
          <span class="rule-toggle-title">🧱 Rebote de balas en paredes</span>
          <span class="rule-toggle-sub" id="bounceRuleStatus">${bounceStatusText}</span>
        </div>
        <label class="io-switch" title="${state.isHost ? 'Activar o desactivar rebote en paredes' : 'Solo el anfitrión puede cambiar esta regla'}">
          <input id="bulletBounceSwitch" type="checkbox" ${bounceCheckedAttr} ${bounceDisabledAttr} />
          <span class="io-slider"></span>
        </label>
      </div>
      <div style="display:flex;flex-direction:column;gap:5px;">
        <div>${modeRule}</div>
        <div>🎯 <strong>Impactos seguidos a torreta:</strong> Golpes 1 al 4 aplican <strong>Lento (0.5)</strong> por <strong>5 turnos</strong> (reinicia cuenta, no acumula). Al <strong>5.º golpe seguido</strong> congela al rival (<strong>0.0</strong> por <strong>6 turnos</strong>) y le otorga <strong>Escudo (2 golpes)</strong>, mientras que al agresor también lo congela (<strong>0.0</strong> por <strong>6 turnos</strong>) <strong>sin escudo</strong>.</div>
        <div>🔄 <strong>Bonus (máx. 10s):</strong> El borde muestra el <strong>% de colores</strong> que disparan. Se activa al llegar al <strong>100%</strong> (5 tiros) o al vencer los 10s con el jugador de mayor %. Si nadie dispara: los buenos no los gana nadie y los malos se asignan al azar.</div>
      </div>
    `;
  } else if (state.activeGuideTab === 'pos') {
    const posItems = ['x2', 'x4', 'x8', 'burst', 'shrapnel', 'bomb', 'shield'].map((code) => {
      const m = BONUS_EFFECT_META[code];
      const active = isEffectEnabled(code);
      const canToggle = state.isHost;
      const toggleAttr = canToggle
        ? `data-toggle-effect="${code}" title="Toca para activar o desactivar en esta sala"`
        : 'title="Solo el anfitrión puede cambiar la sala"';
      return `
        <div class="bonus-pill-item ${active ? 'enabled' : 'disabled'} ${canToggle ? 'togglable' : ''}" style="--pill-color:${m.color};" ${toggleAttr}>
          <span class="bonus-color-swatch" style="background:${m.color};"></span>
          <div>
            <div style="font-weight:800;color:${m.color};">${m.label.toLowerCase().includes(m.icon.toLowerCase()) ? m.label : `${m.icon} ${m.label}`}</div>
            <div style="color:#cbd5e1;font-size:0.69rem;">${m.desc}</div>
          </div>
        </div>
      `;
    }).join('');
    const probsPos = getEffectiveCategoryProbabilities();
    tabBody = `
      <div style="margin-bottom:6px;color:#93c5fd;">Probabilidad del segmento: <strong>${probsPos.good}%</strong>. Se gana al completar los 5 disparos (en FFA quien más disparó; en Equipos el último en disparar). Toca cada ventaja para activarla o desactivarla:</div>
      <div class="bonus-pill-list">${posItems}</div>
    `;
  } else if (state.activeGuideTab === 'neg') {
    const negItems = ['freeze', 'slow', 'chaos', 'stink'].map((code) => {
      const m = BONUS_EFFECT_META[code];
      const titleColor = m.color;
      const active = isEffectEnabled(code);
      const canToggle = state.isHost;
      const toggleAttr = canToggle
        ? `data-toggle-effect="${code}" title="Toca para activar o desactivar en esta sala"`
        : 'title="Solo el anfitrión puede cambiar la sala"';
      return `
        <div class="bonus-pill-item ${active ? 'enabled' : 'disabled'} ${canToggle ? 'togglable' : ''}" style="--pill-color:${m.color};" ${toggleAttr}>
          <span class="bonus-color-swatch" style="background:${m.color};"></span>
          <div>
            <div style="font-weight:800;color:${titleColor};">${m.label.toLowerCase().includes(m.icon.toLowerCase()) ? m.label : `${m.icon} ${m.label}`}</div>
            <div style="color:#cbd5e1;font-size:0.69rem;">${m.desc}</div>
          </div>
        </div>
      `;
    }).join('');
    const probsNeg = getEffectiveCategoryProbabilities();
    tabBody = `
      <div style="margin-bottom:6px;color:#fca5a5;">Probabilidad del segmento: <strong>${probsNeg.bad}%</strong>. Castigo automático (en <strong>FFA</strong> entre los de menos disparos; en <strong>Equipos</strong> entre quienes menos dispararon). Toca cada sabotaje para activarlo o desactivarlo:</div>
      <div class="bonus-pill-list">${negItems}</div>
    `;
  } else {
    const luckItems = ['dice', 'annihilator'].map((code) => {
      const m = BONUS_EFFECT_META[code];
      const active = isEffectEnabled(code);
      const canToggle = state.isHost;
      const toggleAttr = canToggle
        ? `data-toggle-effect="${code}" title="Toca para activar o desactivar en esta sala"`
        : 'title="Solo el anfitrión puede cambiar la sala"';
      return `
        <div class="bonus-pill-item ${active ? 'enabled' : 'disabled'} ${canToggle ? 'togglable' : ''}" style="--pill-color:${m.color};" ${toggleAttr}>
          <span class="bonus-color-swatch" style="background:${m.color};"></span>
          <div>
            <div style="font-weight:800;color:${m.color};">${m.icon} ${m.label}</div>
            <div style="color:#cbd5e1;font-size:0.69rem;">${m.desc}</div>
          </div>
        </div>
      `;
    }).join('');
    const probsLuck = getEffectiveCategoryProbabilities();
    tabBody = `
      <div style="margin-bottom:6px;color:#bae6fd;">Probabilidad del segmento: <strong>${probsLuck.luck}%</strong>. Grupo <strong>Suerte</strong> (ítems móviles en el campo). Toca cada tarjeta para activarla o desactivarla:</div>
      <div class="bonus-pill-list">${luckItems}</div>
    `;
  }

  dynamicGuideBox.innerHTML = tabsHeader + tabBody;
  dynamicGuideBox.querySelectorAll('[data-guide-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeGuideTab = btn.getAttribute('data-guide-tab');
      renderDynamicGuide();
    });
  });
  dynamicGuideBox.querySelectorAll('[data-toggle-effect]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.isHost) return;
      toggleEffectInRoom(btn.getAttribute('data-toggle-effect'));
    });
  });
  const probSelect = dynamicGuideBox.querySelector('#spawnProbSelect');
  if (probSelect) {
    probSelect.addEventListener('change', () => {
      if (!state.isHost) return;
      if (PROBABILITY_PRESETS[probSelect.value]) {
        state.spawnProbPreset = probSelect.value;
        renderDynamicGuide();
        broadcastLobbyState();
        const p = getEffectiveCategoryProbabilities();
        showToast(`🎲 Probabilidades: Ventajas ${p.good}% · Sabotajes ${p.bad}% · Suerte ${p.luck}%`);
      }
    });
  }

  const bounceSwitch = dynamicGuideBox.querySelector('#bulletBounceSwitch');
  if (bounceSwitch) {
    bounceSwitch.addEventListener('change', () => {
      if (!state.isHost) return;
      state.bulletBounceEnabled = !!bounceSwitch.checked;
      renderDynamicGuide();
      broadcastLobbyState();
      showToast(
        state.bulletBounceEnabled
          ? '🧱 Rebote en paredes: ON'
          : '🧱 Rebote en paredes: OFF'
      );
    });
  }
}

export function initQueryAndStorage(initialsInputEl) {
  loadSoundPreference();

  const params = new URLSearchParams(window.location.search);
  const sala = params.get('sala');
  if (sala && sanitizeRoomCode(sala).length >= 4) {
    applyRoomCodeUI(sanitizeRoomCode(sala));
  } else {
    applyRoomCodeUI(randomRoomCode());
  }

  const savedTag = loadInitialsFromStorage();
  if (savedTag) {
    initialsInputEl.value = savedTag;
  } else {
    initialsInputEl.value = '';
  }

  renderDynamicGuide();
  updateReadyButtonUI();
}

export function applyLobbyEffectsFilter(effects) {
  if (Array.isArray(effects) && effects.length) {
    state.enabledEffects = new Set(effects.filter((c) => ALL_TOGGLABLE_EFFECTS.includes(c)));
  }
}
