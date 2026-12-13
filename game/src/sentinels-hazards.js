import { TILE_SLUICE_OPEN, isWallTile } from './maze-generator.js';

const SENTINEL_FOV_HALF = (32 * Math.PI) / 180;
const SENTINEL_RANGE = 3.55;
const SENTINEL_HIT_GRACE = 2.4;

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Instantiate live runtime Bronze Sentinel states from Wing patrol templates. */
export function createSentinelEntities(patrolTemplates) {
  return patrolTemplates.map((tpl) => {
    const startPt = tpl.waypoints[0];
    const nextPt = tpl.waypoints[1] || startPt;
    const angle = Math.atan2(nextPt.y - startPt.y, nextPt.x - startPt.x);
    return {
      id: tpl.id,
      waypoints: tpl.waypoints,
      speed: tpl.speed,
      segIndex: 0,
      segProgress: tpl.startOffset,
      x: startPt.x + 0.5,
      y: startPt.y + 0.5,
      angle,
    };
  });
}

/** Verify unobstructed grid line-of-sight between Sentinel and player. */
function hasLineOfSight(grid, size, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const steps = Math.ceil(dist / 0.14);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const cx = (x0 + dx * t) | 0;
    const cy = (y0 + dy * t) | 0;
    if (cx < 0 || cy < 0 || cx >= size || cy >= size) return false;
    if (isWallTile(grid[cy * size + cx])) return false;
  }
  return true;
}

/** Advance Sentinel patrols and evaluate sight-cone detection + Sluice Lever activation. */
export function updateSentinelsAndHazards(state, dt, callbacks = {}) {
  const maze = state.maze;
  const size = maze.size;

  if (state.sentinelGrace > 0) {
    state.sentinelGrace = Math.max(0, state.sentinelGrace - dt);
  }
  if (state.damageFlash > 0) {
    state.damageFlash = Math.max(0, state.damageFlash - dt * 2.3);
  }
  if (state.phaseFlash > 0) {
    state.phaseFlash = Math.max(0, state.phaseFlash - dt * 2.5);
  }

  // 1. Check Bronze Sluice Lever proximity activation.
  for (const sluice of maze.sluices) {
    if (sluice.opened) continue;
    const lx = sluice.lever.x + 0.5;
    const ly = sluice.lever.y + 0.5;
    if (Math.hypot(state.player.x - lx, state.player.y - ly) < 0.72) {
      sluice.opened = true;
      maze.grid[sluice.gate.y * size + sluice.gate.x] = TILE_SLUICE_OPEN;
      state.explored[sluice.gate.y * size + sluice.gate.x] = 1;
      if (callbacks.onSluiceOpen) callbacks.onSluiceOpen(sluice);
    }
  }

  // 2. Advance Sentinel patrols along their corridor loops.
  for (const s of state.sentinels) {
    const wp = s.waypoints;
    if (wp.length < 2) continue;
    const a = wp[s.segIndex];
    const b = wp[(s.segIndex + 1) % wp.length];
    const segLen = Math.max(0.1, Math.hypot(b.x - a.x, b.y - a.y));
    s.segProgress += (s.speed * dt) / segLen;
    while (s.segProgress >= 1) {
      s.segProgress -= 1;
      s.segIndex = (s.segIndex + 1) % wp.length;
    }
    const curA = wp[s.segIndex];
    const curB = wp[(s.segIndex + 1) % wp.length];
    s.x = curA.x + (curB.x - curA.x) * s.segProgress + 0.5;
    s.y = curA.y + (curB.y - curA.y) * s.segProgress + 0.5;

    const targetAngle = Math.atan2(curB.y - curA.y, curB.x - curA.x);
    const diff = normalizeAngle(targetAngle - s.angle);
    s.angle = normalizeAngle(s.angle + diff * Math.min(1, dt * 8));

    // 3. Evaluate player detection inside Sentinel beam cone.
    if (state.sentinelGrace <= 0) {
      const dx = state.player.x - s.x;
      const dy = state.player.y - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist < SENTINEL_RANGE) {
        const angToPlayer = Math.atan2(dy, dx);
        const relAng = Math.abs(normalizeAngle(angToPlayer - s.angle));
        if (relAng <= SENTINEL_FOV_HALF && hasLineOfSight(maze.grid, size, s.x, s.y, state.player.x, state.player.y)) {
          applySentinelPenalty(state, s, callbacks);
        }
      }
    }
  }
}

/** Apply time, step, and recoil penalties when a Bronze Sentinel beam catches the player. */
export function applySentinelPenalty(state, sentinel, callbacks = {}) {
  state.penalties += 1;
  state.penaltySeconds += 6;
  state.steps += 8;
  state.wingPenalties += 1;
  state.wingSteps += 8;
  state.sentinelGrace = SENTINEL_HIT_GRACE;
  state.damageFlash = 1.0;

  // Gentle recoil step away from Sentinel beam without passing through walls.
  const pushX = state.player.x - sentinel.x;
  const pushY = state.player.y - sentinel.y;
  const len = Math.max(0.01, Math.hypot(pushX, pushY));
  if (callbacks.onSentinelHit) {
    callbacks.onSentinelHit({
      nx: (pushX / len) * 0.42,
      ny: (pushY / len) * 0.42,
    });
  }
}
