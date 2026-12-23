import { CELL_H, CELL_W, COLS, ROWS } from '../config.js';
import { state } from '../state.js';

export function paintRadius(cx, cy, radius, ownerId, forceOverwrite = false) {
  const rMin = Math.max(0, Math.floor((cy - radius) / CELL_H));
  const rMax = Math.min(ROWS - 1, Math.floor((cy + radius) / CELL_H));
  const cMin = Math.max(0, Math.floor((cx - radius) / CELL_W));
  const cMax = Math.min(COLS - 1, Math.floor((cx + radius) / CELL_W));

  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      const cellX = (c + 0.5) * CELL_W;
      const cellY = (r + 0.5) * CELL_H;
      const dist = Math.hypot(cellX - cx, cellY - cy);
      if (dist <= radius) {
        const current = state.grid[r][c];
        if (!current || current === ownerId || forceOverwrite) {
          state.grid[r][c] = ownerId;
        }
      }
    }
  }
}

export function paint3x3AroundTower(towerEnt, enemyOwnerEnt) {
  if (!towerEnt || !enemyOwnerEnt) return;
  const centerCol = Math.min(COLS - 1, Math.max(0, Math.floor(towerEnt.x / CELL_W)));
  const centerRow = Math.min(ROWS - 1, Math.max(0, Math.floor(towerEnt.y / CELL_H)));

  for (let r = Math.max(0, centerRow - 1); r <= Math.min(ROWS - 1, centerRow + 1); r++) {
    for (let c = Math.max(0, centerCol - 1); c <= Math.min(COLS - 1, centerCol + 1); c++) {
      state.grid[r][c] = enemyOwnerEnt.id;
    }
  }
  spawnBurst(towerEnt.x, towerEnt.y, enemyOwnerEnt.color, 20);
}

export function paintLaserLine(x1, y1, x2, y2, ownerId, brushRadius = 18) {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(8, Math.ceil(dist / 12));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    paintRadius(px, py, brushRadius, ownerId, true);
  }
}

export function fireShrapnelSalvo(target, sx, sy, angleOffset = 0) {
  const pellets = 8;
  const speed = 345;
  for (let i = 0; i < pellets; i++) {
    const a = angleOffset + (i * Math.PI * 2) / pellets;
    state.bullets.push({
      ownerId: target.id,
      color: target.color,
      x: sx + Math.cos(a) * 10,
      y: sy + Math.sin(a) * 10,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      bouncesLeft: 4
    });
  }
  spawnBurst(sx, sy, target.color, 18);
}

export function spawnSingleBullet(ent, ang) {
  const speed = 345;
  state.bullets.push({
    ownerId: ent.id,
    color: ent.color,
    x: ent.x + Math.cos(ang) * 24,
    y: ent.y + Math.sin(ang) * 24,
    vx: Math.cos(ang) * speed,
    vy: Math.sin(ang) * speed,
    bouncesLeft: 4
  });
}

export function fireEntityVolley(ent) {
  if (ent.bonusShotsLeft > 0) {
    if (ent.bonusMode === 'burst') {
      for (let i = -1; i <= 1; i++) {
        spawnSingleBullet(ent, ent.angle + i * 0.16);
      }
    } else {
      spawnSingleBullet(ent, ent.angle);
    }

    ent.bonusShotsLeft = Math.max(0, ent.bonusShotsLeft - 1);
    if (ent.bonusShotsLeft === 0) {
      ent.bonusMode = null;
      ent.powerMult = 1;
    }
  } else {
    spawnSingleBullet(ent, ent.angle);
  }
}

export function spawnBurst(x, y, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 115;
    state.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      color,
      life: 0.42 + Math.random() * 0.22
    });
  }
}
