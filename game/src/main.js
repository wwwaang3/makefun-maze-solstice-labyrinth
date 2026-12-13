import { AudioSynth } from './audio-synth.js';
import { CartographyMapRenderer } from './cartography-map.js';
import { HudLedgerController, formatClock } from './hud-ledger.js';
import { InputController } from './input-controller.js';
import {
  TILE_EXIT,
  WING_CONFIGS,
  findShortestCellPath,
  generateWingMaze,
  getDailySeed,
  isWalkableTile,
  isWallTile,
} from './maze-generator.js';
import { Raycaster3D } from './raycaster.js';
import { updateSentinelsAndHazards, createSentinelEntities } from './sentinels-hazards.js';
import {
  activateAetherCompass,
  activatePrismPhase,
  evaluateDeadEndEcho,
  findBreachableWallTarget,
  toggleChalkSignet,
} from './tools-mechanics.js';

const PLAYER_RADIUS = 0.24;
const MOVE_SPEED = 3.15;
const TURN_SPEED = 2.45;
const FIXED_DT = 1 / 60;

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class SolsticeLabyrinthApp {
  constructor() {
    this.viewportCanvas = document.getElementById('viewport-3d');
    this.mapCanvas = document.getElementById('map-canvas');
    this.blueprintCanvas = document.getElementById('blueprint-canvas');

    this.raycaster = new Raycaster3D(this.viewportCanvas);
    this.mapRenderer = new CartographyMapRenderer(this.mapCanvas, this.blueprintCanvas);
    this.hud = new HudLedgerController();
    this.audio = new AudioSynth();

    this.hoverCell = null;
    this.autoStepQueue = [];
    this.lastFrameTime = 0;
    this.accumulator = 0;
    this.stepCadence = 0;
    this.bobPhase = 0;

    const params = new URLSearchParams(window.location.search);
    const daily = params.get('daily') === '1';
    const seedParam = Number(params.get('seed'));
    const initialSeed = daily
      ? getDailySeed()
      : Number.isInteger(seedParam) && seedParam > 0
        ? seedParam
        : 2026;

    this.input = new InputController(this.viewportCanvas, this.mapCanvas, {
      onCompass: () => this.triggerCompass(),
      onPrism: () => this.triggerPrismPhase(),
      onChalk: () => this.triggerChalkSignet(),
      onToggleFolio: (escOnly) => this.toggleFolio(escOnly),
      onRestart: () => this.startExpedition(this.state.seed, this.state.dailyMode),
      onNewSeed: () => this.startNewRandomSeed(),
      onMouseLook: (delta) => {
        if (!this.state.victory && !this.state.folioOpen) {
          this.state.player.angle = normalizeAngle(this.state.player.angle + delta);
        }
      },
      onMapHover: (cx, cy) => this.handleMapHover(cx, cy),
      onMapClick: (cx, cy) => this.handleMapClick(cx, cy),
    });

    this.bindUiButtons();
    this.startExpedition(initialSeed, daily);
    requestAnimationFrame((ts) => this.frame(ts));
  }

  bindUiButtons() {
    document.getElementById('btn-folio').addEventListener('click', () => this.toggleFolio(false));
    document.getElementById('btn-close-folio').addEventListener('click', () => this.toggleFolio(true));
    document.getElementById('btn-restart').addEventListener('click', () => {
      this.startExpedition(this.state.seed, this.state.dailyMode);
    });
    document.getElementById('btn-new-seed').addEventListener('click', () => this.startNewRandomSeed());
    const btnAudio = document.getElementById('btn-audio');
    btnAudio.addEventListener('click', () => {
      const on = this.audio.toggle();
      btnAudio.textContent = on ? 'Audio: On' : 'Audio: Off';
    });

    document.getElementById('tool-compass').addEventListener('click', () => this.triggerCompass());
    document.getElementById('tool-prism').addEventListener('click', () => this.triggerPrismPhase());
    document.getElementById('tool-chalk').addEventListener('click', () => this.triggerChalkSignet());

    document.getElementById('btn-victory-new').addEventListener('click', () => this.startNewRandomSeed());
    document.getElementById('btn-victory-replay').addEventListener('click', () => {
      this.startExpedition(this.state.seed, this.state.dailyMode);
    });
  }

  startNewRandomSeed() {
    const nextSeed = ((this.state?.seed ?? 2026) * 1664525 + 1013904223) >>> 0;
    this.startExpedition((nextSeed % 90000) + 1000, false);
  }

  startExpedition(seed, dailyMode = false) {
    this.hud.hideVictoryLedger();
    this.autoStepQueue = [];
    this.state = {
      seed,
      dailyMode,
      wingIndex: 0,
      elapsed: 0,
      penaltySeconds: 0,
      steps: 0,
      cumulativePar: 0,
      penalties: 0,
      totalBreaches: 0,
      victory: false,
      folioOpen: false,
      logs: [],
      wingSplits: [],
      finalWingSnapshot: null,
    };
    this.loadWing(0);
    this.addLog(`Entered ${this.state.maze.config.name} (Seed #${seed})`, 'good');
  }

  loadWing(wingIndex) {
    const maze = generateWingMaze(wingIndex, this.state.seed);
    const size = maze.size;
    this.autoStepQueue = [];

    this.state.wingIndex = wingIndex;
    this.state.maze = maze;
    this.state.cumulativePar += maze.parSteps;
    this.state.wingStartElapsed = this.state.elapsed + this.state.penaltySeconds;
    this.state.wingSteps = 0;
    this.state.wingPenalties = 0;
    this.state.sealsCollected = 0;
    this.state.prismCharges = maze.config.prismCharges;
    this.state.prismBreaches = 0;
    this.state.compassTimer = 0;
    this.state.compassCooldown = 0;
    this.state.compassPath = [];
    this.state.echoIntensity = 0;
    this.state.echoDistance = 0;
    this.state.wasInEcho = false;
    this.state.sentinelGrace = 0;
    this.state.damageFlash = 0;
    this.state.phaseFlash = 0;
    this.state.bobOffset = 0;
    this.state.lastSealedGateLogAt = -10;

    this.state.player = {
      x: maze.start.x + 0.5,
      y: maze.start.y + 0.5,
      angle: maze.startAngle,
      cellX: maze.start.x,
      cellY: maze.start.y,
    };

    this.state.explored = new Uint8Array(size * size);
    this.state.trail = [{ x: maze.start.x, y: maze.start.y }];
    this.state.chalkMarks = new Map();
    this.state.sentinels = createSentinelEntities(maze.sentinels);

    this.updateExploration();
  }

  addLog(text, tone = '') {
    const t = formatClock(this.state.elapsed + this.state.penaltySeconds);
    this.state.logs.unshift({ time: t, text, tone });
    if (this.state.logs.length > 10) this.state.logs.length = 10;
    this.hud.renderLogs(this.state.logs);
  }

  toggleFolio(closeOnly) {
    if (this.state.victory) return;
    this.state.folioOpen = closeOnly ? false : !this.state.folioOpen;
    if (this.state.folioOpen) {
      this.mapRenderer.renderBlueprintFolio(this.state);
    }
  }

  triggerCompass() {
    if (this.state.victory || this.state.folioOpen) return;
    const res = activateAetherCompass(this.state);
    if (res.ok) {
      this.audio.playCompassPing();
      this.addLog(`Aether Compass traced ${res.steps} steps toward ${res.targetLabel}`, 'good');
    } else {
      this.addLog(res.reason);
    }
  }

  triggerPrismPhase() {
    if (this.state.victory || this.state.folioOpen) return;
    const res = activatePrismPhase(this.state);
    if (res.ok) {
      this.state.totalBreaches += 1;
      this.audio.playPrismPhase();
      this.updateExploration();
      const tag = res.target.isPrismRift ? 'Cyan Rift shattered' : 'Partition breached';
      this.addLog(`${tag} — permanent Prism Portal opened!`, 'prism');
    } else {
      this.addLog(res.reason);
    }
  }

  triggerChalkSignet() {
    if (this.state.victory || this.state.folioOpen) return;
    const res = toggleChalkSignet(this.state);
    if (res.ok) {
      if (res.action === 'deadend') this.addLog('Etched scarlet Chalk × (Dead End) on stone wall');
      else if (res.action === 'waypoint') this.addLog('Etched teal Chalk ◆ (Waypoint) on stone wall', 'prism');
      else this.addLog('Cleared Chalk Signet');
    } else {
      this.addLog(res.reason);
    }
  }

  handleMapHover(clientX, clientY) {
    if (clientX === null || clientY === null || this.state.victory) {
      this.hoverCell = null;
      return;
    }
    const cell = this.mapRenderer.hitTestCell(this.mapCanvas, this.state.maze.size, clientX, clientY);
    if (!cell) {
      this.hoverCell = null;
      return;
    }
    const idx = cell.y * this.state.maze.size + cell.x;
    if (this.state.explored[idx] && isWalkableTile(this.state.maze.grid[idx])) {
      this.hoverCell = cell;
    } else {
      this.hoverCell = null;
    }
  }

  handleMapClick(clientX, clientY) {
    if (this.state.victory || this.state.folioOpen) return;
    const cell = this.mapRenderer.hitTestCell(this.mapCanvas, this.state.maze.size, clientX, clientY);
    if (!cell) return;
    const size = this.state.maze.size;
    const idx = cell.y * size + cell.x;
    if (!this.state.explored[idx] || !isWalkableTile(this.state.maze.grid[idx])) return;

    const px = this.state.player.x | 0;
    const py = this.state.player.y | 0;
    const path = findShortestCellPath(this.state.maze.grid, size, px, py, cell.x, cell.y);
    if (path.length >= 2 && path.length <= 16) {
      const allExplored = path.every((p) => this.state.explored[p.y * size + p.x] === 1);
      if (allExplored) {
        this.autoStepQueue = path.slice(1);
      }
    }
  }

  /** Reveal explored tiles along player sightlines and update % MAPPED. */
  updateExploration() {
    const maze = this.state.maze;
    const size = maze.size;
    const px = this.state.player.x;
    const py = this.state.player.y;
    const explored = this.state.explored;

    // Immediate neighborhood around player.
    const cx = px | 0;
    const cy = py | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx >= 0 && ny >= 0 && nx < size && ny < size) {
          explored[ny * size + nx] = 1;
        }
      }
    }

    // Cast radial visibility rays for clean line-of-sight fog clearing.
    const rayCount = 48;
    for (let i = 0; i < rayCount; i++) {
      const ang = (i / rayCount) * Math.PI * 2;
      const rdx = Math.cos(ang);
      const rdy = Math.sin(ang);
      for (let dist = 0.25; dist <= 4.3; dist += 0.22) {
        const rx = (px + rdx * dist) | 0;
        const ry = (py + rdy * dist) | 0;
        if (rx < 0 || ry < 0 || rx >= size || ry >= size) break;
        const rIdx = ry * size + rx;
        explored[rIdx] = 1;
        if (isWallTile(maze.grid[rIdx]) || maze.grid[rIdx] === TILE_EXIT) break;
      }
    }

    // Compute mapped percentage over interior cells (1..size-2).
    let interiorTotal = 0;
    let interiorSeen = 0;
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        interiorTotal++;
        if (explored[y * size + x]) interiorSeen++;
      }
    }
    this.state.mappedPct = Math.min(100, Math.round((interiorSeen / Math.max(1, interiorTotal)) * 100));
  }

  canOccupy(nx, ny) {
    const grid = this.state.maze.grid;
    const size = this.state.maze.size;
    const corners = [
      [nx - PLAYER_RADIUS, ny - PLAYER_RADIUS],
      [nx + PLAYER_RADIUS, ny - PLAYER_RADIUS],
      [nx - PLAYER_RADIUS, ny + PLAYER_RADIUS],
      [nx + PLAYER_RADIUS, ny + PLAYER_RADIUS],
    ];
    for (const [cx, cy] of corners) {
      const gx = cx | 0;
      const gy = cy | 0;
      if (gx < 0 || gy < 0 || gx >= size || gy >= size) return false;
      const tile = grid[gy * size + gx];
      if (isWallTile(tile) || tile === TILE_EXIT) return false;
    }
    return true;
  }

  movePlayerWithSlide(dx, dy) {
    const p = this.state.player;
    const movedX = this.canOccupy(p.x + dx, p.y);
    if (movedX) p.x += dx;
    const movedY = this.canOccupy(p.x, p.y + dy);
    if (movedY) p.y += dy;
    return movedX || movedY;
  }

  stepSimulation(dt) {
    const st = this.state;
    if (st.victory || st.folioOpen) return;

    st.elapsed += dt;
    if (st.compassTimer > 0) st.compassTimer = Math.max(0, st.compassTimer - dt);
    if (st.compassCooldown > 0) st.compassCooldown = Math.max(0, st.compassCooldown - dt);

    const axes = this.input.getAxes();
    if (axes.forward !== 0 || axes.strafe !== 0 || axes.turn !== 0) {
      this.autoStepQueue = [];
    }

    let forwardInput = axes.forward;
    let strafeInput = axes.strafe;
    let turnInput = axes.turn;

    // Auto-step along parchment map click route when active.
    if (this.autoStepQueue.length > 0 && forwardInput === 0 && turnInput === 0) {
      const target = this.autoStepQueue[0];
      const tx = target.x + 0.5;
      const ty = target.y + 0.5;
      const dx = tx - st.player.x;
      const dy = ty - st.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.16) {
        this.autoStepQueue.shift();
      } else {
        const wantAngle = Math.atan2(dy, dx);
        const diff = normalizeAngle(wantAngle - st.player.angle);
        if (Math.abs(diff) > 0.12) {
          turnInput = Math.sign(diff) * Math.min(1, Math.abs(diff) * 2.2);
        }
        if (Math.abs(diff) < 0.7) {
          forwardInput = 0.92;
        }
      }
    }

    if (turnInput !== 0) {
      st.player.angle = normalizeAngle(st.player.angle + turnInput * TURN_SPEED * dt);
    }

    const dirX = Math.cos(st.player.angle);
    const dirY = Math.sin(st.player.angle);
    const rightX = -dirY;
    const rightY = dirX;

    let moveX = (dirX * forwardInput + rightX * strafeInput);
    let moveY = (dirY * forwardInput + rightY * strafeInput);
    const mag = Math.hypot(moveX, moveY);
    if (mag > 1) {
      moveX /= mag;
      moveY /= mag;
    }

    if (mag > 0.01) {
      const didMove = this.movePlayerWithSlide(moveX * MOVE_SPEED * dt, moveY * MOVE_SPEED * dt);
      if (didMove) {
        this.bobPhase += dt * 10.5;
        st.bobOffset = Math.sin(this.bobPhase) * 3.8;
        this.stepCadence += dt;
        if (this.stepCadence >= 0.36) {
          this.stepCadence = 0;
          this.audio.playFootstep();
        }
      }
    } else {
      st.bobOffset *= 0.85;
    }

    // Check cell transitions for step telemetry & breadcrumb trail.
    const curX = st.player.x | 0;
    const curY = st.player.y | 0;
    if (curX !== st.player.cellX || curY !== st.player.cellY) {
      st.player.cellX = curX;
      st.player.cellY = curY;
      st.steps += 1;
      st.wingSteps += 1;
      const lastTrail = st.trail[st.trail.length - 1];
      if (!lastTrail || lastTrail.x !== curX || lastTrail.y !== curY) {
        st.trail.push({ x: curX, y: curY });
      }
      this.updateExploration();
      if (st.compassTimer > 0) {
        st.compassCooldown = 0;
        activateAetherCompass(st);
      }
    }

    // Check Sun Seal attunement pickups.
    for (const seal of st.maze.seals) {
      if (seal.collected) continue;
      if (Math.hypot(st.player.x - (seal.x + 0.5), st.player.y - (seal.y + 0.5)) < 0.62) {
        seal.collected = true;
        st.sealsCollected += 1;
        this.audio.playSealAttune();
        const total = st.maze.seals.length;
        if (st.sealsCollected >= total) {
          this.addLog(`All ${total} Sun Seals attuned — Astrolabe Exit UNLOCKED!`, 'good');
        } else {
          this.addLog(`Sun Seal attuned (${st.sealsCollected}/${total})`, 'good');
        }
      }
    }

    // Update Bronze Sentinels & Sluice Levers.
    updateSentinelsAndHazards(st, dt, {
      onSluiceOpen: () => {
        this.audio.playSluiceLatch();
        this.addLog('Bronze Sluice Lever pulled — Portcullis raised!', 'good');
      },
      onSentinelHit: ({ nx, ny }) => {
        this.movePlayerWithSlide(nx, ny);
        this.audio.playSentinelAlert();
        this.addLog('Sentinel gaze struck you (+6.0s TIME, +8 STEPS)', 'warn');
      },
    });

    // Update Dead-End Echo cue.
    if (evaluateDeadEndEcho(st, dt)) {
      this.audio.playEchoCue();
    }

    // Check Astrolabe Exit archway transition / completion.
    const exitDist = Math.hypot(
      st.player.x - (st.maze.exit.x + 0.5),
      st.player.y - (st.maze.exit.y + 0.5),
    );
    if (exitDist < 0.84) {
      if (st.sealsCollected >= st.maze.seals.length) {
        this.completeCurrentWing();
      } else if (st.elapsed - st.lastSealedGateLogAt > 4.5) {
        st.lastSealedGateLogAt = st.elapsed;
        const rem = st.maze.seals.length - st.sealsCollected;
        this.addLog(`Astrolabe Exit sealed — attune ${rem} more Sun Seal${rem > 1 ? 's' : ''}`, 'warn');
      }
    }
  }

  completeCurrentWing() {
    const st = this.state;
    const totalNow = st.elapsed + st.penaltySeconds;
    st.wingSplits.push({
      name: st.maze.config.name,
      time: Math.max(1, totalNow - st.wingStartElapsed),
      steps: Math.max(1, st.wingSteps),
      parSteps: st.maze.parSteps,
      penalties: st.wingPenalties,
      mappedPct: st.mappedPct,
    });

    if (st.wingIndex < WING_CONFIGS.length - 1) {
      const nextIdx = st.wingIndex + 1;
      this.audio.playSealAttune();
      this.loadWing(nextIdx);
      this.addLog(`Ascended to ${this.state.maze.config.name}!`, 'good');
    } else {
      st.victory = true;
      st.mappedPct = 100;
      st.finalWingSnapshot = {
        maze: st.maze,
        trail: [...st.trail],
        chalkMarks: new Map(st.chalkMarks),
      };
      this.audio.playVictoryFanfare();
      this.addLog('Solstice Labyrinth cleared! Astrolabe aligned.', 'good');
      this.hud.showVictoryLedger(st, st.wingSplits, this.mapRenderer, st.finalWingSnapshot);
    }
  }

  frame(ts) {
    if (!this.lastFrameTime) this.lastFrameTime = ts;
    const delta = Math.min(0.1, (ts - this.lastFrameTime) / 1000);
    this.lastFrameTime = ts;
    this.accumulator += delta;

    while (this.accumulator >= FIXED_DT) {
      this.stepSimulation(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }

    this.raycaster.render(this.state);
    this.mapRenderer.renderSideMap(this.state, this.hoverCell);
    if (this.state.folioOpen && !this.state.victory) {
      this.mapRenderer.renderBlueprintFolio(this.state);
    }
    const breachTarget = findBreachableWallTarget(this.state);
    this.hud.update(this.state, breachTarget);

    requestAnimationFrame((nextTs) => this.frame(nextTs));
  }

  /** Expose read-only telemetry and spatial snapshot for automated verification & accessibility. */
  getStateSnapshot() {
    const st = this.state;
    return {
      seed: st.seed,
      dailyMode: st.dailyMode,
      wing: st.wingIndex + 1,
      wingName: st.maze.config.name,
      size: st.maze.size,
      elapsedSeconds: Number((st.elapsed + st.penaltySeconds).toFixed(2)),
      steps: st.steps,
      parSteps: st.cumulativePar,
      sealsCollected: st.sealsCollected,
      sealsTotal: st.maze.seals.length,
      penalties: st.penalties,
      mappedPct: st.mappedPct,
      prismCharges: st.prismCharges,
      prismBreaches: st.prismBreaches,
      folioOpen: st.folioOpen,
      victory: st.victory,
      player: { ...st.player },
      exit: { ...st.maze.exit },
      seals: st.maze.seals.map((s) => ({ ...s })),
      sluices: st.maze.sluices.map((s) => ({ gate: { ...s.gate }, lever: { ...s.lever }, opened: s.opened })),
      prismWalls: st.maze.prismWalls.map((p) => ({ ...p })),
      sentinels: st.sentinels.map((s) => ({ id: s.id, x: s.x, y: s.y, angle: s.angle })),
      breachTarget: findBreachableWallTarget(st),
    };
  }
}

window.solsticeApp = new SolsticeLabyrinthApp();
