export const TILE_FLOOR = 0;
export const TILE_WALL_MAIN = 1;
export const TILE_WALL_ACCENT = 2;
export const TILE_PRISM_WALL = 3;
export const TILE_PRISM_OPEN = 4;
export const TILE_SLUICE_CLOSED = 5;
export const TILE_SLUICE_OPEN = 6;
export const TILE_EXIT = 7;

export const WING_CONFIGS = [
  {
    id: 1,
    key: 'atrium',
    name: 'Wing I · Sunlit Atrium',
    shortName: 'Sunlit Atrium',
    size: 15,
    seals: 2,
    sluices: 0,
    prismWalls: 2,
    sentinels: 0,
    prismCharges: 2,
    braidChance: 0.25,
  },
  {
    id: 2,
    key: 'cloister',
    name: 'Wing II · Tidewater Cloister',
    shortName: 'Tidewater Cloister',
    size: 19,
    seals: 2,
    sluices: 1,
    prismWalls: 2,
    sentinels: 2,
    prismCharges: 2,
    braidChance: 0.28,
  },
  {
    id: 3,
    key: 'orrery',
    name: 'Wing III · Obsidian Orrery',
    shortName: 'Obsidian Orrery',
    size: 23,
    seals: 3,
    sluices: 2,
    prismWalls: 3,
    sentinels: 3,
    prismCharges: 3,
    braidChance: 0.30,
  },
];

const CARDINALS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** Deterministic Mulberry32 seeded PRNG. */
export function createSeededRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic UTC-day integer seed for Daily Expedition mode. */
export function getDailySeed() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const d = now.getUTCDate();
  return y * 10000 + m * 100 + d;
}

export function isWallTile(tile) {
  return (
    tile === TILE_WALL_MAIN ||
    tile === TILE_WALL_ACCENT ||
    tile === TILE_PRISM_WALL ||
    tile === TILE_SLUICE_CLOSED
  );
}

export function isWalkableTile(tile) {
  return (
    tile === TILE_FLOOR ||
    tile === TILE_PRISM_OPEN ||
    tile === TILE_SLUICE_OPEN ||
    tile === TILE_EXIT
  );
}

function cellIndex(x, y, size) {
  return y * size + x;
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/** Compute BFS distances from (sx, sy) across walkable tiles (optionally treating closed sluices as open). */
export function bfsDistanceMap(grid, size, sx, sy, passClosedSluices = false) {
  const dist = new Int16Array(size * size).fill(-1);
  const queue = new Int32Array(size * size);
  let head = 0;
  let tail = 0;
  const startIdx = cellIndex(sx, sy, size);
  dist[startIdx] = 0;
  queue[tail++] = startIdx;

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % size;
    const cy = (cur / size) | 0;
    const nextDist = dist[cur] + 1;
    for (let d = 0; d < 4; d++) {
      const nx = cx + CARDINALS[d][0];
      const ny = cy + CARDINALS[d][1];
      if (nx <= 0 || ny <= 0 || nx >= size - 1 || ny >= size - 1) continue;
      const nIdx = cellIndex(nx, ny, size);
      if (dist[nIdx] !== -1) continue;
      const tile = grid[nIdx];
      if (isWalkableTile(tile) || (passClosedSluices && tile === TILE_SLUICE_CLOSED)) {
        dist[nIdx] = nextDist;
        queue[tail++] = nIdx;
      }
    }
  }
  return dist;
}

/** Shortest cell-to-cell BFS path avoiding walls and optionally closed sluice gates. */
export function findShortestCellPath(grid, size, sx, sy, tx, ty) {
  const startIdx = cellIndex(sx, sy, size);
  const goalIdx = cellIndex(tx, ty, size);
  if (startIdx === goalIdx) return [{ x: sx, y: sy }];

  const parent = new Int32Array(size * size).fill(-1);
  const visited = new Uint8Array(size * size);
  const queue = new Int32Array(size * size);
  let head = 0;
  let tail = 0;

  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  let found = false;
  while (head < tail) {
    const cur = queue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cx = cur % size;
    const cy = (cur / size) | 0;
    if (grid[cur] === TILE_EXIT && cur !== startIdx) continue;
    for (let d = 0; d < 4; d++) {
      const nx = cx + CARDINALS[d][0];
      const ny = cy + CARDINALS[d][1];
      if (nx <= 0 || ny <= 0 || nx >= size - 1 || ny >= size - 1) continue;
      const nIdx = cellIndex(nx, ny, size);
      if (visited[nIdx] || !isWalkableTile(grid[nIdx])) continue;
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue[tail++] = nIdx;
    }
  }

  if (!found) return [];
  const path = [];
  let trace = goalIdx;
  while (trace !== -1) {
    path.push({ x: trace % size, y: (trace / size) | 0 });
    trace = parent[trace];
  }
  path.reverse();
  return path;
}

/** Carve an odd-dimension spanning-tree maze with randomized recursive backtracking. */
function carveSpanningMaze(size, rng) {
  const grid = new Uint8Array(size * size).fill(TILE_WALL_MAIN);
  const stack = [{ x: 1, y: 1 }];
  grid[cellIndex(1, 1, size)] = TILE_FLOOR;

  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const dirs = shuffleInPlace([[2, 0], [-2, 0], [0, 2], [0, -2]], rng);
    let carved = false;
    for (let i = 0; i < dirs.length; i++) {
      const nx = top.x + dirs[i][0];
      const ny = top.y + dirs[i][1];
      if (nx <= 0 || ny <= 0 || nx >= size - 1 || ny >= size - 1) continue;
      if (grid[cellIndex(nx, ny, size)] !== TILE_WALL_MAIN) continue;
      const mx = top.x + (dirs[i][0] >> 1);
      const my = top.y + (dirs[i][1] >> 1);
      grid[cellIndex(mx, my, size)] = TILE_FLOOR;
      grid[cellIndex(nx, ny, size)] = TILE_FLOOR;
      stack.push({ x: nx, y: ny });
      carved = true;
      break;
    }
    if (!carved) stack.pop();
  }
  return grid;
}

/** Partition tree branches to install Sluice Gates + Levers with strict reachability guarantees. */
function installSluiceGates(grid, size, sluiceCount, start, rng) {
  const sluices = [];
  const zoneTag = new Int8Array(size * size).fill(0);
  if (sluiceCount <= 0) return { sluices, zoneTag };

  const baseDist = bfsDistanceMap(grid, size, start.x, start.y);
  const candidates = [];

  for (let y = 2; y < size - 2; y++) {
    for (let x = 2; x < size - 2; x++) {
      if ((x % 2 === 1 && y % 2 === 1) || (x % 2 === 0 && y % 2 === 0)) continue;
      const idx = cellIndex(x, y, size);
      if (grid[idx] !== TILE_FLOOR) continue;
      const d = baseDist[idx];
      if (d < 5) continue;

      // Test cutting this corridor cell to measure the isolated pocket size.
      grid[idx] = TILE_SLUICE_CLOSED;
      const cutDist = bfsDistanceMap(grid, size, start.x, start.y);
      grid[idx] = TILE_FLOOR;

      let pocketCount = 0;
      const pocketCells = [];
      for (let py = 1; py < size - 1; py++) {
        for (let px = 1; px < size - 1; px++) {
          const pIdx = cellIndex(px, py, size);
          if (grid[pIdx] === TILE_FLOOR && cutDist[pIdx] === -1) {
            pocketCount++;
            pocketCells.push({ x: px, y: py, dist: baseDist[pIdx] });
          }
        }
      }

      if (pocketCount >= 3 && pocketCount <= Math.floor((size * size) / 7)) {
        candidates.push({ x, y, dist: d, pocketCells });
      }
    }
  }

  candidates.sort((a, b) => Math.abs(a.pocketCells.length - 8) - Math.abs(b.pocketCells.length - 8));

  for (let i = 0; i < candidates.length && sluices.length < sluiceCount; i++) {
    const cand = candidates[i];
    const gateIdx = cellIndex(cand.x, cand.y, size);
    if (zoneTag[gateIdx] !== 0) continue;

    let overlaps = false;
    for (const c of cand.pocketCells) {
      if (zoneTag[cellIndex(c.x, c.y, size)] !== 0) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    const gateId = sluices.length + 1;
    grid[gateIdx] = TILE_SLUICE_CLOSED;
    zoneTag[gateIdx] = gateId;
    for (const c of cand.pocketCells) {
      zoneTag[cellIndex(c.x, c.y, size)] = gateId;
    }

    // Place matching Lever strictly outside any locked pocket at moderate distance.
    const openDist = bfsDistanceMap(grid, size, start.x, start.y);
    const leverPool = [];
    for (let ly = 1; ly < size - 1; ly++) {
      for (let lx = 1; lx < size - 1; lx++) {
        const lIdx = cellIndex(lx, ly, size);
        if (grid[lIdx] !== TILE_FLOOR || zoneTag[lIdx] !== 0) continue;
        if (openDist[lIdx] < 4) continue;
        const alreadyUsed = sluices.some((s) => s.lever.x === lx && s.lever.y === ly);
        if (alreadyUsed) continue;
        const dGate = Math.abs(lx - cand.x) + Math.abs(ly - cand.y);
        if (dGate >= 4) leverPool.push({ x: lx, y: ly, score: dGate + openDist[lIdx] * 0.3 });
      }
    }

    if (leverPool.length === 0) {
      grid[gateIdx] = TILE_FLOOR;
      zoneTag[gateIdx] = 0;
      for (const c of cand.pocketCells) zoneTag[cellIndex(c.x, c.y, size)] = 0;
      continue;
    }

    leverPool.sort((a, b) => b.score - a.score);
    const pick = leverPool[Math.floor(rng() * Math.min(4, leverPool.length))];

    sluices.push({
      id: gateId,
      gate: { x: cand.x, y: cand.y },
      lever: { x: pick.x, y: pick.y },
      opened: false,
      pocketCells: cand.pocketCells,
    });
  }

  return { sluices, zoneTag };
}

/** Add controlled loops while preserving Sluice Gate isolation zones. */
function braidCorridors(grid, size, zoneTag, braidChance, rng) {
  const wallCandidates = [];
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      if (grid[cellIndex(x, y, size)] !== TILE_WALL_MAIN) continue;
      const horiz = (x % 2 === 0 && y % 2 === 1);
      const vert = (x % 2 === 1 && y % 2 === 0);
      if (!horiz && !vert) continue;
      const aIdx = horiz ? cellIndex(x - 1, y, size) : cellIndex(x, y - 1, size);
      const bIdx = horiz ? cellIndex(x + 1, y, size) : cellIndex(x, y + 1, size);
      if (!isWalkableTile(grid[aIdx]) || !isWalkableTile(grid[bIdx])) continue;
      if (zoneTag[aIdx] !== zoneTag[bIdx]) continue;
      wallCandidates.push({ x, y, aIdx, bIdx });
    }
  }

  shuffleInPlace(wallCandidates, rng);
  for (const w of wallCandidates) {
    if (rng() > braidChance) continue;
    // Prefer opening dead-end cells to create genuine multi-route loops.
    const degA = countWalkableNeighbors(grid, size, w.aIdx % size, (w.aIdx / size) | 0);
    const degB = countWalkableNeighbors(grid, size, w.bIdx % size, (w.bIdx / size) | 0);
    if (degA === 1 || degB === 1 || rng() < 0.35) {
      grid[cellIndex(w.x, w.y, size)] = TILE_FLOOR;
    }
  }
}

function countWalkableNeighbors(grid, size, x, y) {
  let deg = 0;
  for (let d = 0; d < 4; d++) {
    const nx = x + CARDINALS[d][0];
    const ny = y + CARDINALS[d][1];
    if (nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1 && isWalkableTile(grid[cellIndex(nx, ny, size)])) {
      deg++;
    }
  }
  return deg;
}

/** Place 1-tile Prism-Rift walls across large topological shortcuts. */
function placePrismWalls(grid, size, zoneTag, exit, count) {
  const candidates = [];
  for (let y = 2; y < size - 2; y++) {
    for (let x = 2; x < size - 2; x++) {
      const idx = cellIndex(x, y, size);
      if (grid[idx] !== TILE_WALL_MAIN) continue;
      if (Math.abs(x - exit.x) + Math.abs(y - exit.y) <= 1) continue;

      const horiz = isWalkableTile(grid[cellIndex(x - 1, y, size)]) &&
                    isWalkableTile(grid[cellIndex(x + 1, y, size)]) &&
                    isWallTile(grid[cellIndex(x, y - 1, size)]) &&
                    isWallTile(grid[cellIndex(x, y + 1, size)]);
      const vert = isWalkableTile(grid[cellIndex(x, y - 1, size)]) &&
                   isWalkableTile(grid[cellIndex(x, y + 1, size)]) &&
                   isWallTile(grid[cellIndex(x - 1, y, size)]) &&
                   isWallTile(grid[cellIndex(x + 1, y, size)]);
      if (!horiz && !vert) continue;

      const ax = horiz ? x - 1 : x;
      const ay = horiz ? y : y - 1;
      const bx = horiz ? x + 1 : x;
      const by = horiz ? y : y + 1;
      if (zoneTag[cellIndex(ax, ay, size)] !== 0 || zoneTag[cellIndex(bx, by, size)] !== 0) continue;

      const distMap = bfsDistanceMap(grid, size, ax, ay);
      const detour = distMap[cellIndex(bx, by, size)];
      if (detour >= 6) {
        candidates.push({ x, y, detour });
      }
    }
  }

  candidates.sort((a, b) => b.detour - a.detour);
  const chosen = [];
  for (const cand of candidates) {
    if (chosen.length >= count) break;
    const tooClose = chosen.some((c) => Math.abs(c.x - cand.x) + Math.abs(c.y - cand.y) < 4);
    if (tooClose) continue;
    grid[cellIndex(cand.x, cand.y, size)] = TILE_PRISM_WALL;
    chosen.push({ x: cand.x, y: cand.y, detour: cand.detour });
  }
  return chosen;
}

/** Accent architectural pilasters and carved reliefs along junctions and corners. */
function applyArchitecturalWallAccents(grid, size) {
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = cellIndex(x, y, size);
      if (grid[idx] !== TILE_WALL_MAIN) continue;
      if ((x + y) % 3 === 0 && (x % 2 === 0 || y % 2 === 0)) {
        grid[idx] = TILE_WALL_ACCENT;
      }
    }
  }
}

/** Tag each dead-end branch cell with steps remaining to its cul-de-sac wall cap. */
export function computeDeadEndMap(grid, size) {
  const degrees = new Uint8Array(size * size);
  const pruned = new Uint8Array(size * size);
  const deadEndDepth = new Uint8Array(size * size);
  const queue = [];

  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = cellIndex(x, y, size);
      if (!isWalkableTile(grid[idx]) && grid[idx] !== TILE_SLUICE_CLOSED) continue;
      let deg = 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + CARDINALS[d][0];
        const ny = y + CARDINALS[d][1];
        const nIdx = cellIndex(nx, ny, size);
        if (isWalkableTile(grid[nIdx]) || grid[nIdx] === TILE_SLUICE_CLOSED) deg++;
      }
      degrees[idx] = deg;
      if (deg === 1) {
        queue.push(idx);
        deadEndDepth[idx] = 1;
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (pruned[cur]) continue;
    pruned[cur] = 1;
    const cx = cur % size;
    const cy = (cur / size) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = cx + CARDINALS[d][0];
      const ny = cy + CARDINALS[d][1];
      const nIdx = cellIndex(nx, ny, size);
      if (pruned[nIdx] || degrees[nIdx] === 0) continue;
      degrees[nIdx]--;
      if (degrees[nIdx] === 1) {
        deadEndDepth[nIdx] = deadEndDepth[cur] + 1;
        queue.push(nIdx);
      }
    }
  }

  return deadEndDepth;
}

/** Exact multi-state BFS solving optimal Seal + Sluice Lever + Exit route and Par steps. */
export function computeOptimalRoute(grid, size, start, seals, sluices, exit) {
  const numSeals = seals.length;
  const numSluices = sluices.length;
  const sealAt = new Int8Array(size * size).fill(-1);
  for (let i = 0; i < numSeals; i++) {
    sealAt[cellIndex(seals[i].x, seals[i].y, size)] = i;
  }
  const leverAt = new Int8Array(size * size).fill(-1);
  const sluiceGateAt = new Int8Array(size * size).fill(-1);
  for (let i = 0; i < numSluices; i++) {
    leverAt[cellIndex(sluices[i].lever.x, sluices[i].lever.y, size)] = i;
    sluiceGateAt[cellIndex(sluices[i].gate.x, sluices[i].gate.y, size)] = i;
  }

  const fullSealMask = (1 << numSeals) - 1;
  const sealShifts = 1 << numSeals;
  const leverShifts = 1 << numSluices;
  const stateStride = sealShifts * leverShifts;
  const totalStates = size * size * stateStride;

  const visited = new Uint8Array(totalStates);
  const parent = new Int32Array(totalStates).fill(-1);
  const queue = new Int32Array(totalStates);
  let head = 0;
  let tail = 0;

  const encode = (cellIdx, sMask, lMask) => cellIdx * stateStride + sMask * leverShifts + lMask;

  const startCellIdx = cellIndex(start.x, start.y, size);
  let initSealMask = 0;
  let initLeverMask = 0;
  if (sealAt[startCellIdx] !== -1) initSealMask |= 1 << sealAt[startCellIdx];
  if (leverAt[startCellIdx] !== -1) initLeverMask |= 1 << leverAt[startCellIdx];

  const startState = encode(startCellIdx, initSealMask, initLeverMask);
  visited[startState] = 1;
  queue[tail++] = startState;

  const exitCellIdx = cellIndex(exit.x, exit.y, size);
  let goalState = -1;

  while (head < tail) {
    const state = queue[head++];
    const cellIdx = (state / stateStride) | 0;
    const rem = state % stateStride;
    const sMask = (rem / leverShifts) | 0;
    const lMask = rem % leverShifts;

    if (cellIdx === exitCellIdx && sMask === fullSealMask) {
      goalState = state;
      break;
    }

    const cx = cellIdx % size;
    const cy = (cellIdx / size) | 0;
    if (cellIdx === exitCellIdx) continue;
    for (let d = 0; d < 4; d++) {
      const nx = cx + CARDINALS[d][0];
      const ny = cy + CARDINALS[d][1];
      if (nx <= 0 || ny <= 0 || nx >= size - 1 || ny >= size - 1) continue;
      const nIdx = cellIndex(nx, ny, size);
      const tile = grid[nIdx];
      if (nIdx === exitCellIdx && sMask !== fullSealMask) continue;
      if (!isWalkableTile(tile)) {
        const gIdx = sluiceGateAt[nIdx];
        if (gIdx === -1 || !(lMask & (1 << gIdx))) continue;
      }
      let nextSMask = sMask;
      let nextLMask = lMask;
      if (sealAt[nIdx] !== -1) nextSMask |= 1 << sealAt[nIdx];
      if (leverAt[nIdx] !== -1) nextLMask |= 1 << leverAt[nIdx];

      const nState = encode(nIdx, nextSMask, nextLMask);
      if (!visited[nState]) {
        visited[nState] = 1;
        parent[nState] = state;
        queue[tail++] = nState;
      }
    }
  }

  if (goalState === -1) return { solvable: false, parSteps: 0, optimalPath: [] };

  const optimalPath = [];
  let trace = goalState;
  while (trace !== -1) {
    const cellIdx = (trace / stateStride) | 0;
    optimalPath.push({ x: cellIdx % size, y: (cellIdx / size) | 0 });
    trace = parent[trace];
  }
  optimalPath.reverse();
  return {
    solvable: true,
    parSteps: Math.max(1, optimalPath.length - 1),
    optimalPath,
  };
}

/** Build patrolling Bronze Sentinel routes along clear corridors distant from spawn. */
function placeSentinelPatrols(grid, size, start, exit, sluices, count, rng) {
  if (count <= 0) return [];
  const distFromStart = bfsDistanceMap(grid, size, start.x, start.y, true);
  const patrols = [];
  const candidates = [];

  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = cellIndex(x, y, size);
      if (grid[idx] !== TILE_FLOOR) continue;
      if (distFromStart[idx] < 6) continue;
      if (Math.abs(x - exit.x) + Math.abs(y - exit.y) <= 1) continue;

      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const line = [{ x, y }];
        for (let step = 1; step <= 4; step++) {
          const nx = x + dx * step;
          const ny = y + dy * step;
          if (nx <= 0 || ny <= 0 || nx >= size - 1 || ny >= size - 1) break;
          const nTile = grid[cellIndex(nx, ny, size)];
          if (nTile !== TILE_FLOOR) break;
          if (sluices.some((s) => s.lever.x === nx && s.lever.y === ny)) break;
          line.push({ x: nx, y: ny });
        }
        if (line.length >= 3) {
          candidates.push(line);
        }
      }
    }
  }

  shuffleInPlace(candidates, rng);
  for (const line of candidates) {
    if (patrols.length >= count) break;
    const mid = line[Math.floor(line.length / 2)];
    const tooClose = patrols.some(
      (p) => Math.abs(p.waypoints[0].x - mid.x) + Math.abs(p.waypoints[0].y - mid.y) < 5,
    );
    if (tooClose) continue;
    const waypoints = [...line, ...line.slice(1, -1).reverse()];
    patrols.push({
      id: patrols.length + 1,
      waypoints,
      speed: 1.18 + patrols.length * 0.14,
      startOffset: rng(),
    });
  }
  return patrols;
}

/** Generate a complete, verified Wing maze with Seals, Sluices, Prism Walls, Sentinels, and Par route. */
export function generateWingMaze(wingIndex, baseSeed) {
  const config = WING_CONFIGS[wingIndex] ?? WING_CONFIGS[0];
  const size = config.size;

  for (let attempt = 0; attempt < 16; attempt++) {
    const rng = createSeededRng(baseSeed + wingIndex * 7919 + attempt * 101);
    const grid = carveSpanningMaze(size, rng);
    const start = { x: 1, y: 1 };

    const { sluices, zoneTag } = installSluiceGates(grid, size, config.sluices, start, rng);
    braidCorridors(grid, size, zoneTag, config.braidChance, rng);

    const fullDist = bfsDistanceMap(grid, size, start.x, start.y, true);
    let exit = null;
    let bestExitScore = -1;

    for (let pass = 0; pass < 2 && !exit; pass++) {
      for (let y = 1; y < size - 1; y++) {
        for (let x = 1; x < size - 1; x++) {
          const idx = cellIndex(x, y, size);
          if (grid[idx] !== TILE_FLOOR || zoneTag[idx] !== 0) continue;
          if (sluices.some((s) => Math.abs(x - s.gate.x) + Math.abs(y - s.gate.y) <= 1)) continue;
          if (pass === 0 && countWalkableNeighbors(grid, size, x, y) !== 1) continue;
          const d = fullDist[idx];
          if (d > bestExitScore) {
            bestExitScore = d;
            exit = { x, y };
          }
        }
      }
    }
    if (!exit) exit = { x: size - 2, y: size - 2 };
    grid[cellIndex(exit.x, exit.y, size)] = TILE_EXIT;

    // Place Sun Seals inside Sluice pockets first, then across distinct distant sectors.
    const seals = [];
    for (const sluice of sluices) {
      if (seals.length >= config.seals) break;
      const pocketSorted = [...sluice.pocketCells].sort((a, b) => b.dist - a.dist);
      const target = pocketSorted[0];
      if (target && (target.x !== exit.x || target.y !== exit.y)) {
        seals.push({ id: seals.length + 1, x: target.x, y: target.y, collected: false });
      }
    }

    const sealCandidates = [];
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const idx = cellIndex(x, y, size);
        if (grid[idx] !== TILE_FLOOR || zoneTag[idx] !== 0) continue;
        const d = fullDist[idx];
        if (d < Math.floor(size * 0.6)) continue;
        if (x === exit.x && y === exit.y) continue;
        if (sluices.some((s) => s.lever.x === x && s.lever.y === y)) continue;
        sealCandidates.push({ x, y, dist: d });
      }
    }
    sealCandidates.sort((a, b) => b.dist - a.dist);

    for (const cand of sealCandidates) {
      if (seals.length >= config.seals) break;
      const minGap = Math.floor(size * 0.32);
      const farEnough = seals.every((s) => Math.abs(s.x - cand.x) + Math.abs(s.y - cand.y) >= minGap) &&
                        (Math.abs(exit.x - cand.x) + Math.abs(exit.y - cand.y) >= 4);
      if (farEnough) {
        seals.push({ id: seals.length + 1, x: cand.x, y: cand.y, collected: false });
      }
    }

    // Fallback fill if spacing constraint was too strict.
    for (const cand of sealCandidates) {
      if (seals.length >= config.seals) break;
      if (!seals.some((s) => s.x === cand.x && s.y === cand.y)) {
        seals.push({ id: seals.length + 1, x: cand.x, y: cand.y, collected: false });
      }
    }

    if (seals.length < config.seals) continue;

    const optimal = computeOptimalRoute(grid, size, start, seals, sluices, exit);
    if (!optimal.solvable) continue;

    const prismWalls = placePrismWalls(grid, size, zoneTag, exit, config.prismWalls);
    applyArchitecturalWallAccents(grid, size);
    const deadEndDepth = computeDeadEndMap(grid, size);
    const sentinels = placeSentinelPatrols(grid, size, start, exit, sluices, config.sentinels, rng);

    // Choose initial player orientation looking down the first open corridor.
    let startAngle = 0;
    if (isWalkableTile(grid[cellIndex(start.x + 1, start.y, size)])) startAngle = 0;
    else if (isWalkableTile(grid[cellIndex(start.x, start.y + 1, size)])) startAngle = Math.PI * 0.5;

    return {
      config,
      size,
      seed: baseSeed,
      grid,
      start,
      startAngle,
      exit,
      seals,
      sluices,
      prismWalls,
      sentinels,
      deadEndDepth,
      parSteps: optimal.parSteps,
      optimalPath: optimal.optimalPath,
    };
  }

  throw new Error(`Failed to generate solvable maze for Wing ${wingIndex + 1}`);
}
