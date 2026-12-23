import { BOARD_SIZE, CELL_H, CELL_W, COLS, ROWS } from '../config.js';
import { state } from '../state.js';
import { computeTerritoryCounts } from '../ui/hud.js';

function hasClearPathToBonus(ent, bonus) {
  const steps = 16;
  let enemyBlocks = 0;
  for (let i = 1; i < steps; i++) {
    const px = ent.x + ((bonus.x - ent.x) * i) / steps;
    const py = ent.y + ((bonus.y - ent.y) * i) / steps;
    const col = Math.min(COLS - 1, Math.max(0, Math.floor(px / CELL_W)));
    const row = Math.min(ROWS - 1, Math.max(0, Math.floor(py / CELL_H)));
    const cellOwner = state.grid[row][col];
    if (cellOwner && cellOwner !== ent.id) enemyBlocks++;
  }
  return enemyBlocks <= 3;
}

function isFriendlyOwnerId(bot, ownerId) {
  if (!ownerId) return false;
  if (ownerId === bot.id) return true;
  if (!bot.team) return false;
  const ownerEnt = state.entities.find((e) => e.id === ownerId);
  return !!(ownerEnt && ownerEnt.team === bot.team);
}

function findBacklineThreatForBot(bot) {
  // Vector desde el centro (390, 390) hacia la torre del bot: define su retaguardia/esquina
  const outX = bot.x - 390;
  const outY = bot.y - 390;
  const outLen = Math.hypot(outX, outY) || 1;
  const dirOutX = outX / outLen;
  const dirOutY = outY / outLen;

  let bestCell = null;
  let bestScore = 0;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const owner = state.grid[r][c];
      if (isFriendlyOwnerId(bot, owner)) continue;

      const cx = (c + 0.5) * CELL_W;
      const cy = (r + 0.5) * CELL_H;
      const dx = cx - bot.x;
      const dy = cy - bot.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 250) continue;

      // Proyección hacia la pared detrás de la torre del bot (> 0 significa atrás/flanco profundo)
      const rearProj = dx * dirOutX + dy * dirOutY;
      if (rearProj >= -15) {
        const score = (rearProj + 60) * 2.2 - dist * 0.45;
        if (score > bestScore) {
          bestScore = score;
          bestCell = { x: cx, y: cy };
        }
      }
    }
  }
  return bestCell;
}

function findEnemyFlankTarget(bot, tacticalSweep = false) {
  const enemies = state.entities.filter((e) => !e.surrendered && e.id !== bot.id && (!bot.team || e.team !== bot.team));
  if (!enemies.length) return null;

  if (!tacticalSweep) {
    const foe = enemies[Math.floor(Math.random() * enemies.length)];
    const outX = foe.x - 390;
    const outY = foe.y - 390;
    const outLen = Math.hypot(outX, outY) || 1;
    const dirOutX = outX / outLen;
    const dirOutY = outY / outLen;

    const flankX = Math.max(24, Math.min(BOARD_SIZE - 24, foe.x + dirOutX * 88 + (Math.random() - 0.5) * 70));
    const flankY = Math.max(24, Math.min(BOARD_SIZE - 24, foe.y + dirOutY * 88 + (Math.random() - 0.5) * 70));
    return { x: flankX, y: flankY };
  }

  // Modo Pesadilla: evalúa los puntos de la franja trasera de cada rival que aún pertenecen al enemigo
  // y apunta sistemáticamente a las celdas sin conquistar detrás de la torreta rival (manteniendo foco varios ciclos)
  if (bot.flankFocus && bot.flankFocus.ttl > 0) {
    const c = Math.min(COLS - 1, Math.max(0, Math.floor(bot.flankFocus.x / CELL_W)));
    const r = Math.min(ROWS - 1, Math.max(0, Math.floor(bot.flankFocus.y / CELL_H)));
    if (!isFriendlyOwnerId(bot, state.grid[r][c])) {
      return { x: bot.flankFocus.x, y: bot.flankFocus.y };
    }
    bot.flankFocus = null;
  }

  let bestPoint = null;
  let bestScore = -Infinity;

  for (const foe of enemies) {
    const outX = foe.x - 390;
    const outY = foe.y - 390;
    const outLen = Math.hypot(outX, outY) || 1;
    const dirOutX = outX / outLen;
    const dirOutY = outY / outLen;
    const perpX = -dirOutY;
    const perpY = dirOutX;

    // Barrido sobre la franja detrás de la torre enemiga (centro + ambos extremos laterales)
    const offsets = [-85, -45, 0, 45, 85];
    for (const lat of offsets) {
      const px = Math.max(22, Math.min(BOARD_SIZE - 22, foe.x + dirOutX * 82 + perpX * lat));
      const py = Math.max(22, Math.min(BOARD_SIZE - 22, foe.y + dirOutY * 82 + perpY * lat));

      // Evitar disparar directo al cuerpo de la torreta (pasar por el costado/extremo)
      if (Math.hypot(px - foe.x, py - foe.y) < 34) continue;

      const c0 = Math.min(COLS - 1, Math.max(0, Math.floor(px / CELL_W)));
      const r0 = Math.min(ROWS - 1, Math.max(0, Math.floor(py / CELL_H)));

      let enemyCellsInStrip = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = Math.min(ROWS - 1, Math.max(0, r0 + dr));
          const cc = Math.min(COLS - 1, Math.max(0, c0 + dc));
          if (!isFriendlyOwnerId(bot, state.grid[rr][cc])) {
            enemyCellsInStrip++;
          }
        }
      }

      if (enemyCellsInStrip > 0) {
        // Prioriza franjas traseras con más celdas rivales intactas y más cerca del costado del bot
        const sideBias = -Math.hypot(px - bot.x, py - bot.y) * 0.012;
        const score = enemyCellsInStrip * 10 + sideBias + Math.random() * 2;
        if (score > bestScore) {
          bestScore = score;
          bestPoint = { x: px, y: py };
        }
      }
    }
  }

  if (bestPoint) {
    bot.flankFocus = { x: bestPoint.x, y: bestPoint.y, ttl: 1.35 };
  }
  return bestPoint;
}

function isBotLosingTerritory(bot) {
  const counts = computeTerritoryCounts();
  const totalCells = ROWS * COLS;
  const active = state.entities.filter((e) => !e.surrendered);
  if (active.length < 2) return false;

  if (bot.team) {
    let myTeamCells = 0;
    let enemyTeamCells = 0;
    active.forEach((e) => {
      const c = counts[e.id] || 0;
      if (e.team === bot.team) myTeamCells += c;
      else enemyTeamCells += c;
    });
    return myTeamCells < enemyTeamCells * 0.92;
  }

  const myPct = (counts[bot.id] || 0) / totalCells;
  const fairShare = 1 / active.length;
  let maxRivalPct = 0;
  active.forEach((e) => {
    if (e.id === bot.id) return;
    const p = (counts[e.id] || 0) / totalCells;
    if (p > maxRivalPct) maxRivalPct = p;
  });
  return myPct < fairShare * 0.88 || (maxRivalPct - myPct) >= 0.08;
}

function findCenterTerritoryTarget(bot) {
  // Prioriza conquistar y sostener el núcleo central del tablero (donde aparecen los bonus)
  let best = null;
  let bestScore = -Infinity;
  for (let r = 6; r <= 19; r++) {
    for (let c = 6; c <= 19; c++) {
      const cx = (c + 0.5) * CELL_W;
      const cy = (r + 0.5) * CELL_H;
      const distCenter = Math.hypot(cx - 390, cy - 390);
      if (distCenter > 220) continue;

      const owner = state.grid[r][c];
      const isEnemy = !isFriendlyOwnerId(bot, owner);
      // Fuerte prioridad a celdas centrales enemigas o neutrales, más ligera rotación para mantener presión en el centro
      const score = (isEnemy ? 120 : 12) - distCenter * 0.38 + Math.random() * 18;
      if (score > bestScore) {
        bestScore = score;
        best = { x: cx, y: cy };
      }
    }
  }
  return best || {
    x: 390 + (Math.random() - 0.5) * 140,
    y: 390 + (Math.random() - 0.5) * 140
  };
}

export function updateBot(bot, dt) {
  if (bot.flankFocus && bot.flankFocus.ttl > 0) {
    bot.flankFocus.ttl -= dt;
    if (bot.flankFocus.ttl <= 0) bot.flankFocus = null;
  }

  bot.botThinkTimer -= dt;
  if (bot.botThinkTimer > 0) return;

  const level = bot.botLevel || 'tactical';
  const cfg = {
    novice:    { interval: 0.48, jitter: 0.36, bonusBias: 0.45, towerBias: 0.14, flankBias: 0.0,  defendRearProb: 0.0 },
    tactical:  { interval: 0.24, jitter: 0.14, bonusBias: 0.78, towerBias: 0.22, flankBias: 0.0,  defendRearProb: 0.85 },
    nightmare: { interval: 0.13, jitter: 0.04, bonusBias: 0.92, towerBias: 0.26, flankBias: 0.52, defendRearProb: 0.96 }
  }[level];

  bot.botThinkTimer = cfg.interval;

  // Base primordial: dominar el centro del tablero (donde aparecen los bonus)
  const centerTarget = findCenterTerritoryTarget(bot);
  let targetX = centerTarget.x;
  let targetY = centerTarget.y;
  let decided = false;

  // 1. Táctico (moderado) y Pesadilla reaccionan cuando les invaden su propia retaguardia
  if (cfg.defendRearProb > 0 && Math.random() < cfg.defendRearProb) {
    const rearThreat = findBacklineThreatForBot(bot);
    if (rearThreat) {
      targetX = rearThreat.x;
      targetY = rearThreat.y;
      decided = true;
    }
  }

  // 2. Prioridad máxima: disputar bonus activos en el centro
  if (!decided && state.bonuses.length && Math.random() < cfg.bonusBias) {
    const chosen = state.bonuses[0];
    if (hasClearPathToBonus(bot, chosen) || level !== 'novice') {
      targetX = chosen.x;
      targetY = chosen.y;
      decided = true;
    }
  }

  // 3. Táctico NO flanquea los lados; solo Pesadilla usa el flanqueo trasero cuando va perdiendo territorio
  if (!decided && level === 'nightmare' && isBotLosingTerritory(bot) && Math.random() < cfg.flankBias) {
    const flank = findEnemyFlankTarget(bot, true);
    if (flank) {
      targetX = flank.x;
      targetY = flank.y;
      decided = true;
    }
  }

  // 4. Ataque directo ocasional a torreta rival si no está disputando centro/bonus
  if (!decided && Math.random() < cfg.towerBias) {
    const enemies = state.entities.filter((e) => !e.surrendered && e.id !== bot.id && (!bot.team || e.team !== bot.team));
    if (enemies.length) {
      const foe = enemies[Math.floor(Math.random() * enemies.length)];
      targetX = foe.x;
      targetY = foe.y;
    }
  }

  bot.aimX = targetX + (Math.random() - 0.5) * 55 * cfg.jitter;
  bot.aimY = targetY + (Math.random() - 0.5) * 55 * cfg.jitter;
}
