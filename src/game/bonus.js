import {
  ALL_TOGGLABLE_EFFECTS,
  BOMB_RADIUS_BLOCKS,
  BOMB_RADIUS_PX,
  BURST_SHOTS,
  CADENCE_BONUS_SHOTS,
  CELL_H,
  CELL_W,
  CHAOS_TURNS,
  COLS,
  FREEZE_TURNS,
  LASER_DURATION,
  LUCK_BONUS_TYPES,
  MAX_BONUSES,
  NEGATIVE_BONUS_TYPES,
  POSITIVE_BONUS_TYPES,
  PROBABILITY_PRESETS,
  ROWS,
  SHIELD_MAX_HITS,
  SLOW_TURNS
} from '../config.js';
import { state } from '../state.js';
import { emitGameSound } from '../audio.js';
import { modeSelect } from '../ui/dom.js';
import { computeTerritoryCounts, showToast } from '../ui/hud.js';
import { renderDynamicGuide } from '../ui/lobby.js';
import {
  fireShrapnelSalvo,
  paint3x3AroundTower,
  paintLaserLine,
  paintRadius,
  spawnBurst
} from './combat.js';
import { broadcastLobbyState } from '../net/multiplayer.js';

export function getEffectiveCategoryProbabilities() {
  const preset = PROBABILITY_PRESETS[state.spawnProbPreset] || PROBABILITY_PRESETS.balanced;
  const activePosPool = POSITIVE_BONUS_TYPES.filter((b) => state.enabledEffects.has(b.code));
  const activeNegPool = NEGATIVE_BONUS_TYPES.filter((b) => state.enabledEffects.has(b.code));
  const activeLuckPool = LUCK_BONUS_TYPES.filter((b) => state.enabledEffects.has(b.code));

  const hasPos = activePosPool.length > 0;
  const hasNeg = activeNegPool.length > 0;
  const hasLuck = activeLuckPool.length > 0 && (hasPos || hasNeg);

  const wGood = hasPos ? preset.good : 0;
  const wBad = hasNeg ? preset.bad : 0;
  const wLuck = hasLuck ? preset.luck : 0;
  const total = wGood + wBad + wLuck;

  if (total <= 0) {
    return { good: 0, bad: 0, luck: 0 };
  }

  const goodPct = hasPos ? Math.round((wGood / total) * 100) : 0;
  const badPct = hasNeg ? Math.round((wBad / total) * 100) : 0;
  const luckPct = hasLuck ? Math.max(0, 100 - goodPct - badPct) : 0;

  return { good: goodPct, bad: badPct, luck: luckPct };
}

export function isEffectEnabled(code) {
  if (code === 'x8') {
    return state.enabledEffects.has('x2') && state.enabledEffects.has('x4') && state.enabledEffects.has('x8');
  }
  return state.enabledEffects.has(code);
}

export function toggleEffectInRoom(code) {
  if (!ALL_TOGGLABLE_EFFECTS.includes(code)) return;
  if (code === 'x8' && !state.enabledEffects.has('x8')) {
    if (!state.enabledEffects.has('x2') || !state.enabledEffects.has('x4')) {
      showToast('Combo x8 requiere tener activos x2 y x4');
      return;
    }
  }
  if (state.enabledEffects.has(code)) {
    const posCodes = ['x2', 'x4', 'x8', 'burst', 'shrapnel', 'bomb', 'shield'];
    const negCodes = ['freeze', 'slow', 'chaos', 'stink'];
    if (posCodes.includes(code) && posCodes.filter((c) => state.enabledEffects.has(c) && c !== 'x8').length <= 1 && code !== 'x8') {
      showToast('Debe quedar al menos 1 ventaja activa');
      return;
    }
    if (negCodes.includes(code) && negCodes.filter((c) => state.enabledEffects.has(c)).length <= 1) {
      showToast('Debe quedar al menos 1 sabotaje activo');
      return;
    }
    state.enabledEffects.delete(code);
    if ((code === 'x2' || code === 'x4') && state.enabledEffects.has('x8')) {
      state.enabledEffects.delete('x8');
    }
  } else {
    state.enabledEffects.add(code);
  }
  renderDynamicGuide();
  if (state.isHost) broadcastLobbyState();
}

// Busca una posición disputada entre 2 o más colores para que ningún bonus sea un regalo
export function findContestedBonusPosition() {
  let bestCandidate = { x: 390, y: 390, distinctColors: 0, minDistToTower: 0 };

  for (let attempt = 0; attempt < 45; attempt++) {
    const x = 150 + Math.random() * 480;
    const y = 150 + Math.random() * 480;

    let tooClose = false;
    let minDist = Infinity;
    for (const e of state.entities) {
      const d = Math.hypot(x - e.x, y - e.y);
      if (d < minDist) minDist = d;
      if (d < 85) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    for (const b of state.bonuses) {
      if (Math.hypot(x - b.x, y - b.y) < 75) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const cCenter = Math.floor(x / CELL_W);
    const rCenter = Math.floor(y / CELL_H);
    const colorsAround = new Set();
    for (let r = Math.max(0, rCenter - 2); r <= Math.min(ROWS - 1, rCenter + 2); r++) {
      for (let c = Math.max(0, cCenter - 2); c <= Math.min(COLS - 1, cCenter + 2); c++) {
        const owner = state.grid[r][c];
        if (owner) {
          const ownerEnt = state.entities.find((e) => e.id === owner);
          colorsAround.add(ownerEnt && ownerEnt.team ? ownerEnt.team : owner);
        }
      }
    }

    const count = colorsAround.size;
    if (
      count > bestCandidate.distinctColors ||
      (count === bestCandidate.distinctColors && minDist > bestCandidate.minDistToTower)
    ) {
      bestCandidate = { x, y, distinctColors: count, minDistToTower: minDist };
    }
    if (count >= 3) break;
  }

  return { x: bestCandidate.x, y: bestCandidate.y };
}

export function spawnBonus() {
  if (state.bonuses.length >= MAX_BONUSES) return;

  const activePosPool = POSITIVE_BONUS_TYPES.filter((b) => state.enabledEffects.has(b.code));
  const activeNegPool = NEGATIVE_BONUS_TYPES.filter((b) => state.enabledEffects.has(b.code));
  const activeLuckPool = LUCK_BONUS_TYPES.filter((b) => state.enabledEffects.has(b.code));
  const hasLuck = activeLuckPool.length > 0 && (activePosPool.length > 0 || activeNegPool.length > 0);
  const availableBuckets = [];
  if (activePosPool.length) availableBuckets.push('positive');
  if (activeNegPool.length) availableBuckets.push('negative');
  if (hasLuck) availableBuckets.push('surprise');
  if (!availableBuckets.length) return;

  const presetWeights = PROBABILITY_PRESETS[state.spawnProbPreset] || PROBABILITY_PRESETS.balanced;
  const wPos = activePosPool.length ? presetWeights.good : 0;
  const wNeg = activeNegPool.length ? presetWeights.bad : 0;
  const wLuck = hasLuck ? presetWeights.luck : 0;
  const totalWeight = wPos + wNeg + wLuck;

  let chosenBucket;
  if (totalWeight > 0) {
    const roll = Math.random() * totalWeight;
    if (roll < wPos) {
      chosenBucket = 'positive';
    } else if (roll < wPos + wNeg) {
      chosenBucket = 'negative';
    } else {
      chosenBucket = 'surprise';
    }
  } else {
    chosenBucket = availableBuckets[Math.floor(Math.random() * availableBuckets.length)];
  }

  let spec;
  if (chosenBucket === 'positive') {
    const base = activePosPool[Math.floor(Math.random() * activePosPool.length)];
    spec = { ...base, category: 'positive', invertRing: false };
  } else if (chosenBucket === 'negative') {
    const base = activeNegPool[Math.floor(Math.random() * activeNegPool.length)];
    spec = { ...base, category: 'negative', invertRing: true };
  } else {
    const pickedLuck = activeLuckPool[Math.floor(Math.random() * activeLuckPool.length)];
    spec = {
      kind: 'surprise',
      category: 'surprise',
      invertRing: false,
      code: pickedLuck.code,
      label: pickedLuck.label,
      icon: pickedLuck.icon,
      color: pickedLuck.color
    };
  }

  const pos = findContestedBonusPosition();
  const hitsByEntity = {};
  state.entities.forEach((e) => { hitsByEntity[e.id] = 0; });

  const moveAngle = Math.random() * Math.PI * 2;
  const moveSpeed = 48;
  state.bonuses.push({
    id: 'b_' + Math.random().toString(36).slice(2, 7),
    ...spec,
    x: pos.x,
    y: pos.y,
    vx: Math.cos(moveAngle) * moveSpeed,
    vy: Math.sin(moveAngle) * moveSpeed,
    dirTimer: 1.2 + Math.random() * 1.2,
    radius: 22,
    hitsCount: 0,
    hitsNeeded: 5, // Todos los bonus se activan con 5 disparos
    hitsByEntity,
    lastShooterId: null,
    ttl: 10
  });
}

export function applyEffectToEntity(target, effectCode, sourceLabel, bonusPos = null) {
  if (!target) return;

  // Si recibe Bomba Apestosa y tiene escudo: rompe el escudo por completo pero NO se extiende el 3x3
  if (effectCode === 'stink' && target.shieldHits > 0) {
    target.shieldHits = 0;
    emitGameSound('shield_break');
    spawnBurst(target.x, target.y, '#93c5fd', 18);
    showToast(`💥💩 ¡La Bomba Apestosa rompió el escudo de ${target.tag}, pero el escudo evitó que se extendiera!`, target.color, true);
    return;
  }

  // Si recibe sabotaje y tiene escudo, bloquea consumiendo -1 golpe de escudo
  if (effectCode === 'freeze' || effectCode === 'slow' || effectCode === 'chaos' || effectCode === 'annihilator') {
    if (target.shieldHits > 0) {
      target.shieldHits = Math.max(0, target.shieldHits - 1);
      if (target.shieldHits === 0) {
        emitGameSound('shield_break');
        showToast(`💥 ¡Escudo de ${target.tag} roto al bloquear ${effectCode.toUpperCase()}!`, target.color, true);
      } else {
        emitGameSound('shield_hit');
        showToast(`🛡️ ${target.tag} bloqueó ${effectCode.toUpperCase()} (${target.shieldHits}/${SHIELD_MAX_HITS})`, target.color, true);
      }
      return;
    }
  }

  emitGameSound('bonus', effectCode);

  if (effectCode === 'x2' || effectCode === 'x4') {
    if (effectCode === 'x2') target.hadX2 = true;
    if (effectCode === 'x4') target.hadX4 = true;

    const unlockedComboX8 = !!(target.hadX2 && target.hadX4 && isEffectEnabled('x8'));
    if (unlockedComboX8) {
      target.powerMult = 8;
      target.bonusShotsLeft = CADENCE_BONUS_SHOTS;
      target.bonusMode = 'x8';
      showToast(`🔥⚡ ¡COMBO DE ${target.tag}: Combo x8 (${CADENCE_BONUS_SHOTS} tiros)!`, target.color, true);
    } else {
      const newMult = effectCode === 'x4' ? 4 : 2;
      target.powerMult = newMult;
      target.bonusShotsLeft = CADENCE_BONUS_SHOTS;
      target.bonusMode = effectCode;
      showToast(`⚡ ${target.tag} activó ${target.bonusMode.toUpperCase()} (${CADENCE_BONUS_SHOTS} tiros)`, target.color, true);
    }
  } else if (effectCode === 'burst') {
    target.powerMult = 1;
    target.bonusMode = 'burst';
    target.bonusShotsLeft = BURST_SHOTS;
    showToast(`🔥 ${target.tag} activó Ráfaga +3 (${BURST_SHOTS} tiros)`, target.color, true);
  } else if (effectCode === 'shrapnel') {
    const sx = bonusPos ? bonusPos.x : target.x;
    const sy = bonusPos ? bonusPos.y : target.y;
    const prevShrapnelCount = target.shrapnelCount || 0;
    const nextShrapnelCount = Math.min(2, prevShrapnelCount + 1);
    target.shrapnelCount = nextShrapnelCount;
    target.shrapnelX = sx;
    target.shrapnelY = sy;

    const baseOffset = target.shrapnelAngleOffset || 0;
    fireShrapnelSalvo(target, sx, sy, baseOffset);
    // Rotar 22.5° (Math.PI / 8) para que la siguiente salva no salga en la misma dirección
    target.shrapnelAngleOffset = baseOffset + Math.PI / 8;
    target.shrapnelTurnAccum = 0;

    if (nextShrapnelCount >= 2) {
      // Acumulado x2: 8 balas en este turno + 8 balas giradas en el siguiente turno = 16 balas en 2 turnos
      target.shrapnelVolleysLeft = 1;
      showToast(`💥💥 ¡METRALLA x2 de ${target.tag}! 8 balas ahora + 8 giradas el próximo turno (16 total)`, target.color, true);
    } else {
      target.shrapnelVolleysLeft = 0;
      showToast(`💥 ¡METRALLA de ${target.tag} disparó 8 balas en 360°!`, target.color, true);
    }
  } else if (effectCode === 'bomb') {
    const bx = bonusPos ? bonusPos.x : target.x;
    const by = bonusPos ? bonusPos.y : target.y;
    paintRadius(bx, by, BOMB_RADIUS_PX, target.id, true);
    spawnBurst(bx, by, target.color, 32);

    // La explosión quita los escudos a todos los enemigos que lo tengan
    let strippedCount = 0;
    state.entities.forEach((other) => {
      if (other.id === target.id) return;
      if (target.team && other.team === target.team) return;
      if (other.shieldHits > 0) {
        other.shieldHits = 0;
        strippedCount++;
        spawnBurst(other.x, other.y, '#93c5fd', 14);
      }
    });
    if (strippedCount > 0) {
      emitGameSound('shield_break');
      showToast(`💣 ¡BOMBA de ${target.tag} rompió ${strippedCount} escudo(s) enemigo(s)!`, target.color, true);
    } else {
      showToast(`💣 ¡BOMBA de ${target.tag} explotó (radio ${BOMB_RADIUS_BLOCKS})!`, target.color, true);
    }
  } else if (effectCode === 'shield') {
    // No es acumulable: sube máximo a 2
    target.shieldHits = SHIELD_MAX_HITS;
    target.baseCadence = 1.0;
    if (target.debuffType === 'slow') {
      target.debuffType = null;
      target.debuffTurnsLeft = 0;
    }
    showToast(`🛡️ ${target.tag} activó ESCUDO (${SHIELD_MAX_HITS} golpes)`, target.color, true);
  } else if (effectCode === 'freeze') {
    target.debuffType = 'freeze';
    target.debuffTurnsLeft = FREEZE_TURNS;
    target.debuffTurnAccum = 0;
    showToast(`❄️ ${target.tag} CONGELADO ${FREEZE_TURNS} turnos (${sourceLabel})`, target.color, true);
  } else if (effectCode === 'slow') {
    target.debuffType = 'slow';
    target.debuffTurnsLeft = SLOW_TURNS;
    target.debuffTurnAccum = 0;
    showToast(`🐌 ${target.tag} LENTO ${SLOW_TURNS} turnos (${sourceLabel})`, target.color, true);
  } else if (effectCode === 'chaos') {
    target.debuffType = 'chaos';
    target.debuffTurnsLeft = CHAOS_TURNS;
    target.debuffTurnAccum = 0;
    showToast(`😵‍💫 ${target.tag} en CAOS ${CHAOS_TURNS} turnos (${sourceLabel})`, target.color, true);
  } else if (effectCode === 'annihilator') {
    const attacker = bonusPos && bonusPos.annihilatorAttacker ? bonusPos.annihilatorAttacker : pickAnnihilatorSourceEntity(target);
    if (!attacker) return;

    const isPositiveLuck = !!(bonusPos && bonusPos.luckPolarity === 'positive');
    const isNegativeLuck = !!(bonusPos && bonusPos.luckPolarity === 'negative');

    paintLaserLine(attacker.x, attacker.y, target.x, target.y, attacker.id, 18);
    spawnBurst(target.x, target.y, '#facc15', 22);
    spawnBurst(attacker.x, attacker.y, '#facc15', 14);

    if (isPositiveLuck) {
      // Suerte positiva: quien lo activa ataca al jugador (o rival de equipo) con mayor %,
      // lo deja freeze (6 turnos) pero SIN escudo
      target.debuffType = 'freeze';
      target.debuffTurnsLeft = FREEZE_TURNS;
      target.debuffTurnAccum = 0;
      target.shieldHits = 0;
      target.hurtFlashTimer = 0.25;
    } else if (isNegativeLuck) {
      // Suerte negativa: el de menor % (o del otro equipo) te ataca a ti,
      // y a ti ("target" = quien lo activa / víctima de la trampa) se te activa el escudo
      target.shieldHits = SHIELD_MAX_HITS;
      target.hurtFlashTimer = 0.25;
      if (target.debuffType !== 'freeze' || target.debuffTurnsLeft <= 0) {
        target.debuffType = 'slow';
        target.debuffTurnsLeft = SLOW_TURNS;
        target.debuffTurnAccum = 0;
      }
    } else {
      if (target.debuffType !== 'freeze' || target.debuffTurnsLeft <= 0) {
        target.debuffType = 'slow';
        target.debuffTurnsLeft = SLOW_TURNS;
        target.debuffTurnAccum = 0;
      }
      target.hurtFlashTimer = 0.25;
    }

    state.laserBeams.push({
      fromId: attacker.id,
      toId: target.id,
      x1: attacker.x,
      y1: attacker.y,
      x2: target.x,
      y2: target.y,
      attackerColor: attacker.color,
      ttl: LASER_DURATION,
      maxTtl: LASER_DURATION,
      paintAccum: 0
    });

    const modeTxt = isPositiveLuck
      ? `⚡ RAYO ANIQUILADOR de ${attacker.tag} congela SIN escudo a ${target.tag} (mayor %)`
      : (isNegativeLuck
        ? `⚡ RAYO ANIQUILADOR de ${attacker.tag} (menor %) ataca a ${target.tag} y activa ESCUDO`
        : `⚡ ${attacker.tag} → ${target.tag}`);
    showToast(`${modeTxt} (${sourceLabel})`, '#facc15', true);
  } else if (effectCode === 'stink') {
    const enemyOwner = resolveStinkEnemyOwner(target);
    paint3x3AroundTower(target, enemyOwner);
    target.hurtFlashTimer = 0.24;
    const enemyLabel = enemyOwner ? enemyOwner.tag : 'rival';
    showToast(`💩 ¡BOMBA APESTOSA! Explotó 3x3 en la torreta de ${target.tag} con color de ${enemyLabel} (${sourceLabel})`, '#92400e', true);
  }
}

function pickRandomLeastActiveEntity(bonus) {
  if (!state.entities.length) return null;
  let minHits = Infinity;
  state.entities.forEach((e) => {
    const h = bonus.hitsByEntity[e.id] || 0;
    if (h < minHits) minHits = h;
  });
  const tiedLeast = state.entities.filter((e) => (bonus.hitsByEntity[e.id] || 0) === minHits);
  if (!tiedLeast.length) return state.entities[0];
  return tiedLeast[Math.floor(Math.random() * tiedLeast.length)];
}

function pickPositiveBonusWinner(bonus) {
  // Si nadie disparó al bonus, ninguno lo gana
  if (!bonus || bonus.hitsCount <= 0) return null;

  let maxHits = 0;
  state.entities.forEach((e) => {
    const h = bonus.hitsByEntity[e.id] || 0;
    if (h > maxHits) maxHits = h;
  });
  if (maxHits <= 0) return null;

  const tiedTop = state.entities.filter((e) => (bonus.hitsByEntity[e.id] || 0) === maxHits);
  if (!tiedTop.length) return null;
  return tiedTop[Math.floor(Math.random() * tiedTop.length)];
}

export function resolveBonus(bonus, expiredByTime = false) {
  const idx = state.bonuses.findIndex((b) => b.id === bonus.id);
  if (idx !== -1) state.bonuses.splice(idx, 1);

  if (!state.entities.length) return;

  const nobodyShot = bonus.hitsCount <= 0;

  if (bonus.category === 'positive') {
    if (nobodyShot) {
      // Si son buenos y nadie le dispara, ninguno lo gana
      return;
    }
    const winner = pickPositiveBonusWinner(bonus);
    if (winner) {
      applyEffectToEntity(winner, bonus.code, bonus.label, { x: bonus.x, y: bonus.y });
    }
  } else if (bonus.category === 'negative') {
    // Si nadie le dispara, aleatorio entre todos; si dispararon, entre quienes menos % tienen
    const target = nobodyShot
      ? state.entities[Math.floor(Math.random() * state.entities.length)]
      : pickRandomLeastActiveEntity(bonus);
    const reason = nobodyShot ? 'SIN DISPAROS (AZAR)' : 'MENOS %';
    applyEffectToEntity(target, bonus.code, reason, { x: bonus.x, y: bonus.y });
  } else if (bonus.code === 'annihilator') {
    if (nobodyShot) return;
    const activator = pickPositiveBonusWinner(bonus);
    if (!activator) return;
    const isGood = Math.random() < 0.5;
    emitGameSound('dice');

    if (isGood) {
      const highestEnemy = pickHighestPctRival(activator);
      if (!highestEnemy) return;
      showToast(`⚡ RAYO ANIQUILADOR de ${activator.tag} → ataca a ${highestEnemy.tag} (mayor %) con FREEZE sin escudo`, activator.color, true);
      setTimeout(() => applyEffectToEntity(highestEnemy, 'annihilator', 'ANIQUILADOR ⚡', {
        x: bonus.x,
        y: bonus.y,
        luckPolarity: 'positive',
        annihilatorAttacker: activator
      }), 140);
    } else {
      const lowestRival = pickAnnihilatorSourceEntity(activator);
      if (!lowestRival) return;
      showToast(`⚡ RAYO ANIQUILADOR de ${activator.tag} → ${lowestRival.tag} (menor %) te ataca y activa tu ESCUDO`, '#facc15', true);
      setTimeout(() => applyEffectToEntity(activator, 'annihilator', 'ANIQUILADOR ⚡', {
        x: bonus.x,
        y: bonus.y,
        luckPolarity: 'negative',
        annihilatorAttacker: lowestRival
      }), 140);
    }
  } else {
    const goodPool = ['x2', 'x4', 'burst', 'shrapnel', 'bomb', 'shield'].filter((c) => state.enabledEffects.has(c));
    const badPool = ['freeze', 'slow', 'chaos', 'stink'].filter((c) => state.enabledEffects.has(c));
    if (!goodPool.length && !badPool.length) return;
    const isGood = Math.random() < 0.5;

    if (isGood) {
      if (nobodyShot) return;
      emitGameSound('dice');
      const winner = pickPositiveBonusWinner(bonus);
      const picked = goodPool[Math.floor(Math.random() * goodPool.length)];
      showToast(`🎁 REGALO de ${winner ? winner.tag : '???'} → ¡SUERTE!`, winner ? winner.color : null, true);
      setTimeout(() => applyEffectToEntity(winner, picked, 'REGALO 🎁', { x: bonus.x, y: bonus.y }), 140);
    } else {
      emitGameSound('dice');
      const victim = nobodyShot
        ? state.entities[Math.floor(Math.random() * state.entities.length)]
        : pickRandomLeastActiveEntity(bonus);
      const picked = badPool[Math.floor(Math.random() * badPool.length)];
      showToast(`🎁 REGALO → ¡TRAMPA para ${victim ? victim.tag : '???'}!`, victim ? victim.color : null, true);
      setTimeout(() => applyEffectToEntity(victim, picked, 'TRAMPA 🎁', { x: bonus.x, y: bonus.y }), 140);
    }
  }
}

function pickHighestPctRival(actor) {
  if (!actor) return null;
  const counts = computeTerritoryCounts();
  let rivals;
  if (modeSelect.value === 'teams' || actor.team) {
    const rivalTeam = actor.team === 'RED' ? 'BLUE' : 'RED';
    rivals = state.entities.filter((e) => e.id !== actor.id && e.team === rivalTeam && !e.surrendered);
  } else {
    rivals = state.entities.filter((e) => e.id !== actor.id && !e.surrendered);
  }
  if (!rivals.length) return null;
  let maxPct = -1;
  rivals.forEach((r) => {
    const c = counts[r.id] || 0;
    if (c > maxPct) maxPct = c;
  });
  const tied = rivals.filter((r) => (counts[r.id] || 0) === maxPct);
  return tied[Math.floor(Math.random() * tied.length)];
}

function pickAnnihilatorSourceEntity(victim) {
  if (!victim) return null;
  const counts = computeTerritoryCounts();

  if (modeSelect.value === 'teams' || victim.team) {
    const rivalTeam = victim.team === 'RED' ? 'BLUE' : 'RED';
    const rivals = state.entities.filter((e) => e.id !== victim.id && e.team === rivalTeam && !e.surrendered);
    if (!rivals.length) return null;
    let minPct = Infinity;
    rivals.forEach((r) => {
      const c = counts[r.id] || 0;
      if (c < minPct) minPct = c;
    });
    const tied = rivals.filter((r) => (counts[r.id] || 0) === minPct);
    return tied[Math.floor(Math.random() * tied.length)];
  }

  const rivals = state.entities.filter((e) => e.id !== victim.id && !e.surrendered);
  if (!rivals.length) return null;
  if (rivals.length === 1) return rivals[0];

  let minPct = Infinity;
  rivals.forEach((r) => {
    const c = counts[r.id] || 0;
    if (c < minPct) minPct = c;
  });
  const tied = rivals.filter((r) => (counts[r.id] || 0) === minPct);
  return tied[Math.floor(Math.random() * tied.length)];
}

function resolveStinkEnemyOwner(victim) {
  if (!victim) return null;
  const counts = computeTerritoryCounts();

  if (modeSelect.value === 'teams' || victim.team) {
    const rivalTeam = victim.team === 'RED' ? 'BLUE' : 'RED';
    const rivals = state.entities.filter((e) => e.id !== victim.id && e.team === rivalTeam && !e.surrendered);
    if (!rivals.length) return null;
    rivals.sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
    return rivals[0];
  }

  const rivals = state.entities.filter((e) => e.id !== victim.id && !e.surrendered);
  if (!rivals.length) return null;
  // En FFA: líder rival (o quien tenga más territorio distinto al jugador castigado)
  rivals.sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
  return rivals[0];
}
