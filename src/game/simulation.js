import {
  BASE_SHOT_INTERVAL,
  BONUS_EFFECT_META,
  CELL_H,
  CELL_W,
  COLS,
  FREEZE_TURNS,
  MAX_BONUSES,
  ROWS,
  SHIELD_MAX_HITS,
  SLOW_TURNS
} from '../config.js';
import { state } from '../state.js';
import { emitGameSound } from '../audio.js';
import { botLevelSelect, lobbyCountdownText, timerBadge, timerText, victoryCountdownText } from '../ui/dom.js';
import { renderActiveEffectsDock, renderDominanceBar, showToast } from '../ui/hud.js';
import { updateCadence } from './entities.js';
import { fireEntityVolley, fireShrapnelSalvo, paintLaserLine, spawnBurst } from './combat.js';
import { resolveBonus, spawnBonus } from './bonus.js';
import { updateBot } from './bot.js';
import {
  buildVictorySummary,
  closeVictoryAndOpenLobby,
  finishMatchWithWinner,
  startMatchFromHost
} from './match.js';
import { broadcastMatchState, sendClientInput } from '../net/multiplayer.js';

export function updateGame(dt) {
  if (state.postMatchActive) {
    state.postMatchTimeLeft = Math.max(0, state.postMatchTimeLeft - dt);
    victoryCountdownText.textContent = `Volviendo a la sala en ${Math.max(0, Math.ceil(state.postMatchTimeLeft))}s...`;
    if (state.postMatchTimeLeft <= 0) {
      closeVictoryAndOpenLobby();
    }
    return;
  }

  if (!state.matchRunning) {
    if (state.lobbyAutoCountdown !== null) {
      state.lobbyAutoCountdown -= dt;
      if (state.lobbyAutoCountdown <= 0) {
        state.lobbyAutoCountdown = null;
        if (state.isHost) startMatchFromHost();
      } else {
        lobbyCountdownText.textContent = `Iniciando en ${Math.ceil(state.lobbyAutoCountdown)}s...`;
      }
    }
    return;
  }

  if (!state.isHost) {
    // El cliente envía su puntero y espera el estado autorizado del anfitrión
    state.netSyncAccum += dt;
    if (state.netSyncAccum >= 0.05) {
      state.netSyncAccum = 0;
      sendClientInput();
    }
    return;
  }

  state.matchTimeLeft = Math.max(0, state.matchTimeLeft - dt);
  const ceilSec = Math.ceil(state.matchTimeLeft);
  const mins = Math.floor(ceilSec / 60);
  const secs = ceilSec % 60;
  timerText.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  if (!state.tenSecAlertTriggered && state.matchTimeLeft <= 10.0 && state.matchTimeLeft > 0) {
    state.tenSecAlertTriggered = true;
    emitGameSound('ten_sec');
    showToast('⏱️ ¡Quedan 10 segundos!');
  }

  if (state.matchTimeLeft <= 5.0 && state.matchTimeLeft > 0) {
    timerBadge.classList.add('urgent');
    if (ceilSec !== state.lastWholeSecond) {
      state.lastWholeSecond = ceilSec;
      emitGameSound('tick', state.tickToggle);
      state.tickToggle = !state.tickToggle;
    }
  } else {
    timerBadge.classList.remove('urgent');
  }

  if (state.matchTimeLeft <= 0) {
    finishMatchWithWinner(buildVictorySummary());
    return;
  }

  state.bonusSpawnTimer -= dt;
  if (state.bonusSpawnTimer <= 0 && state.bonuses.length < MAX_BONUSES) {
    spawnBonus();
    state.bonusSpawnTimer = 6.5;
  }

  const nowMs = performance.now();

  state.entities.forEach((ent) => {
    if (ent.surrendered) {
      ent.cadenceMult = 0;
      return;
    }
    if (ent.hurtFlashTimer > 0) {
      ent.hurtFlashTimer = Math.max(0, ent.hurtFlashTimer - dt);
    }
    ent.timeSinceLastHit = (ent.timeSinceLastHit || 0) + dt;
    if (ent.timeSinceLastHit > 2.8 && ent.consecutiveHitsCount > 0) {
      ent.consecutiveHitsCount = 0;
      ent.consecutiveHitsByAttacker = null;
    }

    // Supervisar conexión de jugadores humanos remotos durante la partida:
    // Si se desconecta, un bot lo cubre de inmediato sin esperar turnos.
    if (!ent.isBot && ent.id !== state.localId) {
      const rp = state.remotePlayers.get(ent.id);
      const msSinceSeen = rp && rp.lastSeenAt ? (nowMs - rp.lastSeenAt) : 99999;

      if ((!rp || msSinceSeen > 2200) && !ent.botTakeover) {
        ent.botTakeover = true;
        ent.disconnected = true;
        ent.botLevel = botLevelSelect.value || 'tactical';
        ent.botThinkTimer = 0.05;
        showToast(`🤖 ${ent.tag} se desconectó — un bot lo cubre mientras vuelve`);
      }
    }

    // La cadencia base siempre es 1.0; el ralentizado (por bonus o impacto directo) la baja a 0.5 durante 5 turnos
    ent.baseCadence = 1.0;

    // Descontar segundo turno de Metralla x2 (1 turno = 0.48s) con ángulo girado
    if ((ent.shrapnelVolleysLeft || 0) > 0 && !(ent.debuffType === 'freeze' && ent.debuffTurnsLeft > 0)) {
      ent.shrapnelTurnAccum = (ent.shrapnelTurnAccum || 0) + dt;
      while (ent.shrapnelTurnAccum >= BASE_SHOT_INTERVAL && ent.shrapnelVolleysLeft > 0) {
        ent.shrapnelTurnAccum -= BASE_SHOT_INTERVAL;
        ent.shrapnelVolleysLeft--;
        const sx = ent.shrapnelX != null ? ent.shrapnelX : ent.x;
        const sy = ent.shrapnelY != null ? ent.shrapnelY : ent.y;
        const offset = ent.shrapnelAngleOffset || (Math.PI / 8);
        fireShrapnelSalvo(ent, sx, sy, offset);
        ent.shrapnelAngleOffset = offset + Math.PI / 8;
        showToast(`💥 ¡METRALLA x2 (2.º turno) de ${ent.tag}: 8 balas giradas!`, ent.color, true);
      }
    }

    // Descontar turnos de penalización (1 turno = 0.48s)
    if (ent.debuffTurnsLeft > 0) {
      ent.debuffTurnAccum += dt;
      while (ent.debuffTurnAccum >= BASE_SHOT_INTERVAL && ent.debuffTurnsLeft > 0) {
        ent.debuffTurnAccum -= BASE_SHOT_INTERVAL;
        ent.debuffTurnsLeft--;
        if (ent.debuffTurnsLeft === 0) {
          ent.debuffType = null;
        }
      }
    }

    updateCadence(ent);

    if (ent.debuffType === 'freeze' && ent.debuffTurnsLeft > 0) {
      return;
    }

    if (ent.isBot || ent.botTakeover) {
      updateBot(ent, dt);
    }

    if (ent.debuffType === 'chaos' && ent.debuffTurnsLeft > 0) {
      ent.angle += dt * 7.8;
    } else {
      const desired = Math.atan2(ent.aimY - ent.y, ent.aimX - ent.x);
      ent.angle = desired;
    }

    if (ent.cadenceMult <= 0.01) return;

    ent.fireCooldown -= dt * ent.cadenceMult;
    if (ent.fireCooldown <= 0) {
      ent.fireCooldown = BASE_SHOT_INTERVAL;
      fireEntityVolley(ent);
    }
  });

  for (let i = state.bonuses.length - 1; i >= 0; i--) {
    const bn = state.bonuses[i];
    bn.ttl -= dt;
    if (bn.code === 'dice' || bn.code === 'annihilator' || bn.category === 'surprise') {
      const isSurprise = bn.code === 'dice' || bn.category === 'surprise';
      const spd = isSurprise ? 76 : 62;
      bn.dirTimer = (bn.dirTimer || 0) - dt;
      if (bn.dirTimer <= 0) {
        const ang = Math.random() * Math.PI * 2;
        bn.vx = Math.cos(ang) * spd;
        bn.vy = Math.sin(ang) * spd;
        bn.dirTimer = isSurprise ? (0.85 + Math.random() * 0.9) : (1.0 + Math.random() * 1.0);
      }
      bn.x += (bn.vx || 0) * dt;
      bn.y += (bn.vy || 0) * dt;
      if (bn.x <= 48) { bn.x = 48; bn.vx = Math.abs(bn.vx || spd); }
      if (bn.x >= 732) { bn.x = 732; bn.vx = -Math.abs(bn.vx || spd); }
      if (bn.y <= 48) { bn.y = 48; bn.vy = Math.abs(bn.vy || spd); }
      if (bn.y >= 732) { bn.y = 732; bn.vy = -Math.abs(bn.vy || spd); }
    }
    if (bn.ttl <= 0) {
      resolveBonus(bn, true);
    }
  }

  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    const hitWall = b.x <= 6 || b.x >= 774 || b.y <= 6 || b.y >= 774;
    if (hitWall) {
      if (!state.bulletBounceEnabled) {
        const clampedX = Math.max(6, Math.min(774, b.x));
        const clampedY = Math.max(6, Math.min(774, b.y));
        spawnBurst(clampedX, clampedY, b.color, 6);
        state.bullets.splice(i, 1);
        continue;
      }
      let bounced = false;
      if (b.x <= 6) { b.x = 6; b.vx = Math.abs(b.vx); bounced = true; }
      if (b.x >= 774) { b.x = 774; b.vx = -Math.abs(b.vx); bounced = true; }
      if (b.y <= 6) { b.y = 6; b.vy = Math.abs(b.vy); bounced = true; }
      if (b.y >= 774) { b.y = 774; b.vy = -Math.abs(b.vy); bounced = true; }

      if (bounced) {
        b.bouncesLeft--;
        if (b.bouncesLeft < 0) {
          state.bullets.splice(i, 1);
          continue;
        }
      }
    }

    // 1. Impacto contra bonus (5 disparos para activarlo)
    let hitBonus = false;
    for (let j = state.bonuses.length - 1; j >= 0; j--) {
      const bn = state.bonuses[j];
      if (Math.hypot(b.x - bn.x, b.y - bn.y) <= bn.radius + 6) {
        bn.hitsCount++;
        bn.hitsByEntity[b.ownerId] = (bn.hitsByEntity[b.ownerId] || 0) + 1;
        bn.lastShooterId = b.ownerId;
        spawnBurst(b.x, b.y, b.color, 6);
        state.bullets.splice(i, 1);
        hitBonus = true;
        if (bn.hitsCount >= bn.hitsNeeded) {
          resolveBonus(bn);
        }
        break;
      }
    }
    if (hitBonus) continue;

    // 2. Impacto contra torres enemigas: resta 0.1 de cadencia hasta llegar a 0 (si no tiene escudo)
    const shooter = state.entities.find((e) => e.id === b.ownerId);
    let hitTower = false;
    for (let k = 0; k < state.entities.length; k++) {
      const targetTower = state.entities[k];
      if (targetTower.surrendered) continue;
      if (targetTower.id === b.ownerId) continue;
      if (shooter && shooter.team && targetTower.team === shooter.team) continue;

      if (Math.hypot(b.x - targetTower.x, b.y - targetTower.y) <= 22) {
        if (targetTower.shieldHits > 0) {
          targetTower.shieldHits = Math.max(0, targetTower.shieldHits - 1);
          if (targetTower.shieldHits === 0) {
            emitGameSound('shield_break');
            spawnBurst(targetTower.x, targetTower.y, '#93c5fd', 18);
            showToast(`💥 ¡Escudo de ${targetTower.tag} destruido!`);
          } else {
            emitGameSound('shield_hit');
            spawnBurst(b.x, b.y, '#60a5fa', 8);
          }
        } else {
          // Racha de impactos consecutivos del mismo atacante sobre esta torreta
          if (targetTower.consecutiveHitsByAttacker === b.ownerId && (targetTower.timeSinceLastHit || 0) <= 2.8) {
            targetTower.consecutiveHitsCount = (targetTower.consecutiveHitsCount || 0) + 1;
          } else {
            targetTower.consecutiveHitsByAttacker = b.ownerId;
            targetTower.consecutiveHitsCount = 1;
          }
          targetTower.timeSinceLastHit = 0;

          if (targetTower.consecutiveHitsCount >= 5) {
            // 5.º golpe seguido: baja a 0 (freeze) al enemigo Y le da Escudo (2 golpes);
            // al agresor también lo baja a 0 (freeze) SIN escudo.
            targetTower.consecutiveHitsCount = 0;
            targetTower.consecutiveHitsByAttacker = null;
            targetTower.debuffType = 'freeze';
            targetTower.debuffTurnsLeft = FREEZE_TURNS;
            targetTower.debuffTurnAccum = 0;
            targetTower.shieldHits = SHIELD_MAX_HITS;
            targetTower.hurtFlashTimer = 0.22;
            emitGameSound('bonus', 'freeze');
            emitGameSound('bonus', 'shield');
            spawnBurst(targetTower.x, targetTower.y, BONUS_EFFECT_META.freeze.color, 16);
            spawnBurst(targetTower.x, targetTower.y, '#60a5fa', 12);

            if (shooter) {
              shooter.debuffType = 'freeze';
              shooter.debuffTurnsLeft = FREEZE_TURNS;
              shooter.debuffTurnAccum = 0;
              shooter.hurtFlashTimer = 0.22;
              spawnBurst(shooter.x, shooter.y, BONUS_EFFECT_META.freeze.color, 16);
            }
            showToast(`❄️🛡️ ¡5 golpes! ${targetTower.tag} congelado con ESCUDO y ${shooter ? shooter.tag : 'Atacante'} congelado sin escudo (${FREEZE_TURNS}t)`);
          } else {
            // Golpes 1 al 4: aplica/reinicia Lento (0.5) por SLOW_TURNS desde el último impacto (no acumulable)
            if (targetTower.debuffType !== 'freeze' || targetTower.debuffTurnsLeft <= 0) {
              targetTower.debuffType = 'slow';
              targetTower.debuffTurnsLeft = SLOW_TURNS;
              targetTower.debuffTurnAccum = 0;
            }
            targetTower.hurtFlashTimer = 0.16;
            emitGameSound('tower_hit');
            spawnBurst(targetTower.x, targetTower.y, BONUS_EFFECT_META.slow.color, 10);
          }
        }
        state.bullets.splice(i, 1);
        hitTower = true;
        break;
      }
    }
    if (hitTower) continue;

    // 3. Conquista de bloques del mapa (30x30 px)
    const col = Math.min(COLS - 1, Math.max(0, Math.floor(b.x / CELL_W)));
    const row = Math.min(ROWS - 1, Math.max(0, Math.floor(b.y / CELL_H)));
    const cellOwner = state.grid[row][col];
    const cellOwnerEnt = cellOwner ? state.entities.find((e) => e.id === cellOwner) : null;
    const isFriendlyCell = cellOwner === b.ownerId || (
      shooter && shooter.team && cellOwnerEnt && cellOwnerEnt.team === shooter.team
    );

    if (!isFriendlyCell) {
      state.grid[row][col] = b.ownerId;
      spawnBurst(b.x, b.y, b.color, 7);
      state.bullets.splice(i, 1);
    }
  }

  for (let i = state.laserBeams.length - 1; i >= 0; i--) {
    const lb = state.laserBeams[i];
    lb.ttl -= dt;
    lb.paintAccum = (lb.paintAccum || 0) + dt;
    if (lb.paintAccum >= 0.12) {
      lb.paintAccum = 0;
      paintLaserLine(lb.x1, lb.y1, lb.x2, lb.y2, lb.fromId, 18);
      spawnBurst(lb.x2, lb.y2, '#facc15', 4);
    }
    if (lb.ttl <= 0) {
      state.laserBeams.splice(i, 1);
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  renderDominanceBar();
  renderActiveEffectsDock();

  state.netSyncAccum += dt;
  if (state.netSyncAccum >= 0.05) {
    state.netSyncAccum = 0;
    broadcastMatchState(false);
  }
}
