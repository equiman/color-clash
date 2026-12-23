import {
  BOARD_SIZE,
  BONUS_EFFECT_META,
  CELL_H,
  CELL_W,
  COLS,
  LASER_DURATION,
  ROWS
} from '../config.js';
import { state } from '../state.js';
import { ctx } from '../ui/dom.js';

function drawBonusRing(bn) {
  const startAngle = -Math.PI / 2;

  ctx.beginPath();
  ctx.arc(bn.x, bn.y, bn.radius, 0, Math.PI * 2);
  ctx.fillStyle = bn.invertRing ? '#f8fafc' : 'rgba(15, 23, 42, 0.94)';
  ctx.fill();

  // Anillo base neutro
  ctx.lineWidth = 5.5;
  ctx.strokeStyle = bn.invertRing ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.16)';
  ctx.stroke();

  // Borde de % acumulado por color de cada jugador que le dispara
  let cursorAngle = startAngle;
  const needed = Math.max(1, bn.hitsNeeded);
  state.entities.forEach((ent) => {
    const hits = (bn.hitsByEntity && bn.hitsByEntity[ent.id]) || 0;
    if (hits <= 0) return;
    const share = Math.min(1, hits / needed);
    const sweep = share * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(bn.x, bn.y, bn.radius, cursorAngle, cursorAngle + sweep);
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = ent.color;
    ctx.stroke();
    cursorAngle += sweep;
  });

  ctx.fillStyle = bn.invertRing ? '#0f172a' : '#ffffff';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(bn.icon, bn.x, bn.y - 1);
}

export function drawGame() {
  ctx.clearRect(0, 0, BOARD_SIZE, BOARD_SIZE);

  const colorById = {};
  state.entities.forEach((e) => { colorById[e.id] = e.color; });

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const owner = state.grid[r][c];
      ctx.fillStyle = owner && colorById[owner] ? colorById[owner] : '#162033';
      ctx.fillRect(c * CELL_W, r * CELL_H, CELL_W + 0.5, CELL_H + 0.5);
    }
  }

  // Rejilla limpia para bloques grandes (30x30)
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.lineWidth = 1;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * CELL_W, 0);
    ctx.lineTo(c * CELL_W, BOARD_SIZE);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * CELL_H);
    ctx.lineTo(BOARD_SIZE, r * CELL_H);
    ctx.stroke();
  }

  state.bonuses.forEach((bn) => drawBonusRing(bn));

  state.bullets.forEach((b) => {
    ctx.beginPath();
    ctx.arc(b.x, b.y, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
  });

  state.laserBeams.forEach((lb) => {
    const alpha = Math.max(0.25, Math.min(1, lb.ttl / (lb.maxTtl || LASER_DURATION)));
    const pulse = 1 + 0.22 * Math.sin(performance.now() * 0.035);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';

    // Halo exterior amarillo intenso
    ctx.beginPath();
    ctx.moveTo(lb.x1, lb.y1);
    ctx.lineTo(lb.x2, lb.y2);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
    ctx.lineWidth = 22 * pulse;
    ctx.stroke();

    // Haz medio amarillo neón
    ctx.beginPath();
    ctx.moveTo(lb.x1, lb.y1);
    ctx.lineTo(lb.x2, lb.y2);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 10 * pulse;
    ctx.stroke();

    // Núcleo blanco incandescente
    ctx.beginPath();
    ctx.moveTo(lb.x1, lb.y1);
    ctx.lineTo(lb.x2, lb.y2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Anillo de impacto amarillo en la torreta objetivo
    ctx.beginPath();
    ctx.arc(lb.x2, lb.y2, 23 * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.restore();
  });

  state.entities.forEach((ent) => {
    if (ent.surrendered) return;
    if (!ent.isBot && ent.id === state.localId && !state.isSpectator) {
      ctx.beginPath();
      ctx.arc(ent.aimX, ent.aimY, 8, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Escudo visible con alto contraste sobre cualquier color (incluyendo azul):
    // halo/sombra oscuro + aro blanco/plata brillante para que destaque incluso si el usuario es azul
    if (ent.shieldHits >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(ent.x, ent.y, 25.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.88)';
      ctx.lineWidth = 7.5;
      ctx.stroke();

      ctx.shadowColor = 'rgba(248, 250, 252, 0.95)';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(ent.x, ent.y, 25.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 4.2;
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(ent.x, ent.y, 21.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    } else if (ent.shieldHits === 1) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(ent.x, ent.y, 24.5, 0, Math.PI * 2);
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
      ctx.lineWidth = 5;
      ctx.stroke();

      ctx.shadowColor = 'rgba(248, 250, 252, 0.9)';
      ctx.shadowBlur = 8;
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Color del cañón cuando tiene un bono o efecto activo (excepto escudo)
    let activeColor = null;
    if (ent.debuffTurnsLeft > 0 && ent.debuffType && BONUS_EFFECT_META[ent.debuffType]) {
      activeColor = BONUS_EFFECT_META[ent.debuffType].color;
    } else if (ent.bonusShotsLeft > 0 && ent.bonusMode && BONUS_EFFECT_META[ent.bonusMode]) {
      activeColor = BONUS_EFFECT_META[ent.bonusMode].color;
    }

    const isBotCovering = !!ent.botTakeover;
    const isDisconnected = !!ent.disconnected && !isBotCovering;
    const isSlowOrHit = !isDisconnected && ((ent.debuffTurnsLeft > 0 && ent.debuffType === 'slow') || ent.hurtFlashTimer > 0);
    const barrelFill = isDisconnected
      ? '#475569'
      : (activeColor || '#ffffff');
    const bodyFill = isDisconnected
      ? '#1e293b'
      : (activeColor || '#0f172a');
    const bodyStroke = isDisconnected
      ? '#64748b'
      : (isBotCovering ? '#38bdf8' : (isSlowOrHit ? '#fecaca' : '#ffffff'));

    ctx.save();
    if (isDisconnected) {
      ctx.globalAlpha = 0.72;
    } else if (isSlowOrHit) {
      ctx.shadowColor = 'rgba(239, 68, 68, 0.9)';
      ctx.shadowBlur = 16;
    }

    // Tubo del cañón
    ctx.save();
    ctx.translate(ent.x, ent.y);
    ctx.rotate(ent.angle);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, -6.5, 27, 13);
    ctx.fillStyle = barrelFill;
    ctx.fillRect(2, -4, 23, 8);
    ctx.restore();

    // Cuerpo circular del cañón
    ctx.beginPath();
    ctx.arc(ent.x, ent.y, 17, 0, Math.PI * 2);
    ctx.fillStyle = bodyFill;
    ctx.fill();
    ctx.lineWidth = 3;
    if (isDisconnected || isBotCovering) {
      ctx.setLineDash([4, 3]);
    }
    ctx.strokeStyle = bodyStroke;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Cadencia DENTRO del cañón
    const cadValue = isDisconnected
      ? '0'
      : (Number.isInteger(ent.cadenceMult)
        ? String(ent.cadenceMult)
        : ent.cadenceMult.toFixed(1));
    ctx.fillStyle = isDisconnected
      ? '#94a3b8'
      : (activeColor ? '#06101c' : (ent.cadenceMult >= 1 ? '#86efac' : '#fca5a5'));
    ctx.font = '900 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cadValue, ent.x, ent.y + 0.5);

    // Iniciales arriba del cañón + indicador si un bot lo está cubriendo
    ctx.textBaseline = 'alphabetic';
    if (isDisconnected) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(ent.x - 28, ent.y - 36, 56, 15);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 9.5px system-ui, sans-serif';
      ctx.fillText(`📡✕ ${ent.tag}`, ent.x, ent.y - 25);
    } else if (isBotCovering) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(ent.x - 28, ent.y - 36, 56, 15);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 9.5px system-ui, sans-serif';
      ctx.fillText(`🤖 ${ent.tag}`, ent.x, ent.y - 25);
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(ent.x - 20, ent.y - 35, 40, 14);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText(ent.tag, ent.x, ent.y - 25);
    }
  });

  state.particles.forEach((p) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  });
}
