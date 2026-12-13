import {
  TILE_PRISM_OPEN,
  TILE_PRISM_WALL,
  TILE_WALL_ACCENT,
  TILE_WALL_MAIN,
  computeDeadEndMap,
  findShortestCellPath,
  isWalkableTile,
  isWallTile,
} from './maze-generator.js';

/** Cast Aether Compass path toward nearest reachable Sun Seal, Sluice Lever, or unlocked Exit. */
export function activateAetherCompass(state) {
  if (state.compassCooldown > 0) {
    return { ok: false, reason: `Aether Compass recharging (${state.compassCooldown.toFixed(1)}s)` };
  }

  const maze = state.maze;
  const px = state.player.x | 0;
  const py = state.player.y | 0;

  let bestPath = [];
  let targetLabel = 'Astrolabe Exit';

  // 1. Try uncollected reachable Sun Seals.
  for (const seal of maze.seals) {
    if (seal.collected) continue;
    const p = findShortestCellPath(maze.grid, maze.size, px, py, seal.x, seal.y);
    if (p.length > 0 && (bestPath.length === 0 || p.length < bestPath.length)) {
      bestPath = p;
      targetLabel = 'Sun Seal';
    }
  }

  // 2. If uncollected Seals remain behind locked Sluice Gates, guide toward Sluice Lever.
  if (bestPath.length === 0 && state.sealsCollected < maze.seals.length) {
    for (const sluice of maze.sluices) {
      if (sluice.opened) continue;
      const p = findShortestCellPath(maze.grid, maze.size, px, py, sluice.lever.x, sluice.lever.y);
      if (p.length > 0 && (bestPath.length === 0 || p.length < bestPath.length)) {
        bestPath = p;
        targetLabel = 'Bronze Sluice Lever';
      }
    }
  }

  // 3. Otherwise guide straight to Astrolabe Exit.
  if (bestPath.length === 0) {
    bestPath = findShortestCellPath(maze.grid, maze.size, px, py, maze.exit.x, maze.exit.y);
    targetLabel = state.sealsCollected >= maze.seals.length ? 'Astrolabe Exit (OPEN)' : 'Astrolabe Exit';
  }

  if (bestPath.length === 0) {
    return { ok: false, reason: 'No clear route from current chamber' };
  }

  state.compassPath = bestPath;
  state.compassTimer = 4.4;
  state.compassCooldown = 6.0;
  return { ok: true, targetLabel, steps: Math.max(0, bestPath.length - 1) };
}

/** Detect if player is facing a 1-tile interior stone or Prism-Rift wall bridging two walkable chambers. */
export function findBreachableWallTarget(state) {
  const maze = state.maze;
  const grid = maze.grid;
  const size = maze.size;
  const px = state.player.x;
  const py = state.player.y;
  const dirX = Math.cos(state.player.angle);
  const dirY = Math.sin(state.player.angle);

  let mapX = px | 0;
  let mapY = py | 0;
  const deltaDistX = dirX === 0 ? 1e6 : Math.abs(1 / dirX);
  const deltaDistY = dirY === 0 ? 1e6 : Math.abs(1 / dirY);

  const stepX = dirX < 0 ? -1 : 1;
  const stepY = dirY < 0 ? -1 : 1;
  let sideDistX = dirX < 0 ? (px - mapX) * deltaDistX : (mapX + 1.0 - px) * deltaDistX;
  let sideDistY = dirY < 0 ? (py - mapY) * deltaDistY : (mapY + 1.0 - py) * deltaDistY;

  for (let i = 0; i < 6; i++) {
    let hitSide = 0;
    if (sideDistX < sideDistY) {
      sideDistX += deltaDistX;
      mapX += stepX;
      hitSide = 0;
    } else {
      sideDistY += deltaDistY;
      mapY += stepY;
      hitSide = 1;
    }

    const dist = hitSide === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY;
    if (dist > 1.65) return null;
    if (mapX <= 0 || mapY <= 0 || mapX >= size - 1 || mapY >= size - 1) return null;

    const tile = grid[mapY * size + mapX];
    if (!isWallTile(tile)) continue;

    if (tile !== TILE_WALL_MAIN && tile !== TILE_WALL_ACCENT && tile !== TILE_PRISM_WALL) {
      return null;
    }

    const nx = hitSide === 0 ? mapX + stepX : mapX;
    const ny = hitSide === 1 ? mapY + stepY : mapY;
    if (nx <= 0 || ny <= 0 || nx >= size - 1 || ny >= size - 1) return null;
    if (!isWalkableTile(grid[ny * size + nx])) return null;

    const isPrismRift = tile === TILE_PRISM_WALL;
    return {
      wx: mapX,
      wy: mapY,
      ox: nx,
      oy: ny,
      isPrismRift,
      cost: isPrismRift ? 0 : 1,
    };
  }
  return null;
}

/** Breach targeted 1-tile wall into a permanent shimmering Cyan Prism Portal. */
export function activatePrismPhase(state) {
  const target = findBreachableWallTarget(state);
  if (!target) {
    return { ok: false, reason: 'Face a 1-tile interior partition bridging two chambers' };
  }
  if (state.prismCharges < target.cost) {
    return { ok: false, reason: 'No Prism Charges left — seek cracked Cyan Rift walls' };
  }

  const size = state.maze.size;
  state.maze.grid[target.wy * size + target.wx] = TILE_PRISM_OPEN;
  state.maze.deadEndDepth = computeDeadEndMap(state.maze.grid, size);
  state.prismCharges -= target.cost;
  state.prismBreaches += 1;
  state.phaseFlash = 1.0;

  // Reveal newly breached portal and chamber beyond on the parchment map.
  state.explored[target.wy * size + target.wx] = 1;
  state.explored[target.oy * size + target.ox] = 1;

  if (state.compassTimer > 0) {
    state.compassCooldown = 0;
    activateAetherCompass(state);
  }
  return { ok: true, target };
}

/** Etch or cycle a Chalk Signet (× Dead End / ◆ Waypoint) onto the faced stone wall & map cell. */
export function toggleChalkSignet(state) {
  const maze = state.maze;
  const grid = maze.grid;
  const size = maze.size;
  const px = state.player.x;
  const py = state.player.y;
  const dirX = Math.cos(state.player.angle);
  const dirY = Math.sin(state.player.angle);

  let mapX = px | 0;
  let mapY = py | 0;
  const deltaDistX = dirX === 0 ? 1e6 : Math.abs(1 / dirX);
  const deltaDistY = dirY === 0 ? 1e6 : Math.abs(1 / dirY);
  const stepX = dirX < 0 ? -1 : 1;
  const stepY = dirY < 0 ? -1 : 1;
  let sideDistX = dirX < 0 ? (px - mapX) * deltaDistX : (mapX + 1.0 - px) * deltaDistX;
  let sideDistY = dirY < 0 ? (py - mapY) * deltaDistY : (mapY + 1.0 - py) * deltaDistY;

  let hit = null;
  for (let i = 0; i < 6; i++) {
    let side = 0;
    if (sideDistX < sideDistY) {
      sideDistX += deltaDistX;
      mapX += stepX;
      side = 0;
    } else {
      sideDistY += deltaDistY;
      mapY += stepY;
      side = 1;
    }
    const dist = side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY;
    if (dist > 2.0) break;
    if (mapX < 0 || mapY < 0 || mapX >= size || mapY >= size) break;
    const tile = grid[mapY * size + mapX];
    if (tile === TILE_WALL_MAIN || tile === TILE_WALL_ACCENT || tile === TILE_PRISM_WALL) {
      hit = { wx: mapX, wy: mapY, side };
      break;
    }
    if (isWallTile(tile)) break;
  }

  if (!hit) {
    return { ok: false, reason: 'Move closer to a stone wall to etch Chalk Signet' };
  }

  const key = `${hit.wx},${hit.wy},${hit.side}`;
  const cur = state.chalkMarks.get(key);
  let nextKind = 'deadend';
  if (cur && cur.kind === 'deadend') nextKind = 'waypoint';
  else if (cur && cur.kind === 'waypoint') nextKind = null;

  if (nextKind === null) {
    state.chalkMarks.delete(key);
    return { ok: true, action: 'erased' };
  }

  state.chalkMarks.set(key, {
    kind: nextKind,
    wx: hit.wx,
    wy: hit.wy,
    side: hit.side,
    tileX: px | 0,
    tileY: py | 0,
  });
  return { ok: true, action: nextKind };
}

/** Passive acoustic/visual Dead-End Echo cue when heading into a cul-de-sac alcove. */
export function evaluateDeadEndEcho(state, dt) {
  const maze = state.maze;
  const size = maze.size;
  const cx = state.player.x | 0;
  const cy = state.player.y | 0;
  const curDepth = maze.deadEndDepth[cy * size + cx] || 0;

  const dirX = Math.cos(state.player.angle);
  const dirY = Math.sin(state.player.angle);
  const stepX = Math.abs(dirX) >= Math.abs(dirY) ? Math.sign(dirX) : 0;
  const stepY = Math.abs(dirY) > Math.abs(dirX) ? Math.sign(dirY) : 0;
  const ax = cx + stepX;
  const ay = cy + stepY;

  let aheadDepth = 0;
  if (ax > 0 && ay > 0 && ax < size - 1 && ay < size - 1) {
    aheadDepth = maze.deadEndDepth[ay * size + ax] || 0;
  }

  // Trigger echo when inside a dead-end alcove or stepping toward a shallower cul-de-sac cell.
  const headingIntoCulDeSac =
    (curDepth > 0 && curDepth <= 3 && (aheadDepth === 0 || aheadDepth < curDepth)) ||
    (curDepth === 0 && aheadDepth > 0 && aheadDepth <= 3);

  const target = headingIntoCulDeSac ? 1 : 0;
  state.echoIntensity += (target - state.echoIntensity) * Math.min(1, dt * 6.5);
  state.echoDistance = curDepth > 0 ? curDepth : aheadDepth;

  const justTriggered = headingIntoCulDeSac && !state.wasInEcho;
  state.wasInEcho = headingIntoCulDeSac;
  return justTriggered;
}
