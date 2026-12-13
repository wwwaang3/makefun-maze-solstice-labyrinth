import {
  TILE_EXIT,
  TILE_PRISM_OPEN,
  TILE_PRISM_WALL,
  TILE_SLUICE_CLOSED,
  TILE_SLUICE_OPEN,
  createSeededRng,
  isWallTile,
} from './maze-generator.js';

const substrateCache = new Map();

/** Build and cache warm cream vellum parchment substrate with cartographic grid & border. */
function getParchmentSubstrate(width, height) {
  const key = `${width}x${height}`;
  if (substrateCache.has(key)) return substrateCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Aged vellum gradient.
  const rad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    Math.min(width, height) * 0.15,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72,
  );
  rad.addColorStop(0, '#f7edd4');
  rad.addColorStop(0.68, '#eddcb6');
  rad.addColorStop(1, '#d3ba88');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, width, height);

  // Subtle parchment grain speckles.
  const rng = createSeededRng(width * 31 + height * 17);
  for (let i = 0; i < Math.floor((width * height) / 140); i++) {
    const x = rng() * width;
    const y = rng() * height;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(130, 92, 46, 0.08)' : 'rgba(255, 250, 236, 0.25)';
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // Cartographic latitude/longitude hairlines.
  ctx.strokeStyle = 'rgba(116, 82, 42, 0.14)';
  ctx.lineWidth = 1;
  const step = Math.round(Math.min(width, height) / 7);
  for (let x = step; x < width - 10; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, height - 12);
    ctx.stroke();
  }
  for (let y = step; y < height - 10; y += step) {
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(width - 12, y);
    ctx.stroke();
  }

  // Double walnut-ink border & corner brass flourishes.
  ctx.strokeStyle = '#4a321c';
  ctx.lineWidth = 2;
  ctx.strokeRect(7, 7, width - 14, height - 14);
  ctx.strokeStyle = 'rgba(74, 50, 28, 0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(11, 11, width - 22, height - 22);

  for (const [cx, cy] of [[11, 11], [width - 11, 11], [11, height - 11], [width - 11, height - 11]]) {
    ctx.fillStyle = '#9c6e26';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  substrateCache.set(key, canvas);
  return canvas;
}

/** Draw an ornate 8-point brass & walnut-ink Compass Rose. */
function drawCompassRose(ctx, cx, cy, radius) {
  ctx.save();
  ctx.translate(cx, cy);

  ctx.strokeStyle = 'rgba(62, 42, 22, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.68, 0, Math.PI * 2);
  ctx.stroke();

  // Minor diagonal needles.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = '#9f7634';
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.66);
    ctx.lineTo(radius * 0.12, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#47301b';
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.66);
    ctx.lineTo(-radius * 0.12, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Cardinal needles.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = i === 0 ? '#b83228' : '#d29c3b';
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.lineTo(radius * 0.17, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#332112';
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.lineTo(-radius * 0.17, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = '#332112';
  ctx.font = `700 ${Math.max(9, Math.round(radius * 0.34))}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -radius - radius * 0.25);
  ctx.fillText('S', 0, radius + radius * 0.26);
  ctx.fillText('E', radius + radius * 0.26, 0);
  ctx.fillText('W', -radius - radius * 0.28, 0);
  ctx.restore();
}

export class CartographyMapRenderer {
  constructor(sideCanvas, blueprintCanvas) {
    this.sideCanvas = sideCanvas;
    this.sideCtx = sideCanvas.getContext('2d');
    this.blueprintCanvas = blueprintCanvas;
    this.blueprintCtx = blueprintCanvas ? blueprintCanvas.getContext('2d') : null;
  }

  computeBoardRect(canvasWidth, canvasHeight, mazeSize, margin = 22) {
    const availW = canvasWidth - margin * 2;
    const availH = canvasHeight - margin * 2;
    const cell = Math.floor(Math.min(availW, availH) / mazeSize);
    const boardW = cell * mazeSize;
    const boardH = cell * mazeSize;
    const x0 = Math.floor((canvasWidth - boardW) * 0.5);
    const y0 = Math.floor((canvasHeight - boardH) * 0.5);
    return { x0, y0, cell, boardW, boardH };
  }

  /** Convert canvas pixel coordinates to maze grid cell coordinates (or null). */
  hitTestCell(canvas, mazeSize, clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const px = (clientX - rect.left) * scaleX;
    const py = (clientY - rect.top) * scaleY;
    const board = this.computeBoardRect(canvas.width, canvas.height, mazeSize, 20);
    const gx = Math.floor((px - board.x0) / board.cell);
    const gy = Math.floor((py - board.y0) / board.cell);
    if (gx < 0 || gy < 0 || gx >= mazeSize || gy >= mazeSize) return null;
    return { x: gx, y: gy };
  }

  /** Render live side-panel parchment automap. */
  renderSideMap(state, hoverCell = null) {
    this.drawParchmentMap(this.sideCtx, this.sideCanvas.width, this.sideCanvas.height, state, {
      margin: 20,
      revealAll: false,
      showOptimal: false,
      compassRosePos: 'corner',
      hoverCell,
    });
  }

  /** Render full-screen [M] Architect's Blueprint Folio. */
  renderBlueprintFolio(state) {
    if (!this.blueprintCanvas || !this.blueprintCtx) return;
    const w = this.blueprintCanvas.width;
    const h = this.blueprintCanvas.height;
    const ctx = this.blueprintCtx;

    this.drawParchmentMap(ctx, w, h, state, {
      margin: 28,
      revealAll: false,
      showOptimal: false,
      compassRosePos: 'leftPanel',
      hoverCell: null,
    });

    // Draw parchment survey inscription box on left margin of wide blueprint sheet.
    ctx.save();
    ctx.fillStyle = '#332112';
    ctx.font = '700 13px Georgia, serif';
    ctx.fillText('SOLSTICE OBSERVATORY SURVEY', 28, 42);
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.fillStyle = '#62482c';
    ctx.fillText(`${state.maze.config.name.toUpperCase()}`, 28, 60);
    ctx.fillText(`GRID ${state.maze.size}×${state.maze.size} · PAR ${state.maze.parSteps}`, 28, 76);
    ctx.fillText(`MAPPED ${state.mappedPct}%`, 28, 92);
    ctx.fillText(`SEALS ${state.sealsCollected}/${state.maze.seals.length}`, 28, 108);
    ctx.restore();
  }

  /** Render completed parchment maze comparing Player Route (Amber) vs Optimal BFS Route (Emerald Dashed). */
  renderVictoryComparison(canvas, state, finalWingSnapshot) {
    const ctx = canvas.getContext('2d');
    const maze = finalWingSnapshot ? finalWingSnapshot.maze : state.maze;
    const trail = finalWingSnapshot ? finalWingSnapshot.trail : state.trail;
    const chalkMarks = finalWingSnapshot ? finalWingSnapshot.chalkMarks : state.chalkMarks;
    const victoryState = {
      ...state,
      maze,
      trail,
      chalkMarks,
      explored: new Uint8Array(maze.size * maze.size).fill(1),
      compassTimer: 0,
    };

    this.drawParchmentMap(ctx, canvas.width, canvas.height, victoryState, {
      margin: 22,
      revealAll: true,
      showOptimal: true,
      compassRosePos: 'corner',
      hoverCell: null,
    });
  }

  drawParchmentMap(ctx, width, height, state, opts) {
    const substrate = getParchmentSubstrate(width, height);
    ctx.drawImage(substrate, 0, 0);

    const maze = state.maze;
    const size = maze.size;
    const grid = maze.grid;
    const explored = state.explored;
    const board = this.computeBoardRect(width, height, size, opts.margin);
    const { x0, y0, cell } = board;
    const revealAll = opts.revealAll;
    const exitOpen = state.sealsCollected >= maze.seals.length;

    // 1. Draw cells & ink-wash fog-of-war.
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        const cx = x0 + x * cell;
        const cy = y0 + y * cell;
        const seen = revealAll || explored[idx] === 1;

        if (!seen) {
          // Smooth sepia ink-wash cloud veil with delicate cartographic hatching.
          ctx.fillStyle = '#c8b38a';
          ctx.fillRect(cx, cy, cell, cell);
          ctx.strokeStyle = 'rgba(116, 86, 48, 0.14)';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(cx, cy + cell);
          ctx.lineTo(cx + cell, cy);
          ctx.stroke();
          continue;
        }

        const tile = grid[idx];
        if (isWallTile(tile)) {
          if (tile === TILE_PRISM_WALL) {
            ctx.fillStyle = '#253944';
            ctx.fillRect(cx, cy, cell, cell);
            ctx.strokeStyle = '#25e4fc';
            ctx.lineWidth = Math.max(1.4, cell * 0.12);
            ctx.setLineDash([Math.max(2, cell * 0.22), Math.max(2, cell * 0.16)]);
            ctx.beginPath();
            ctx.moveTo(cx + 2, cy + 2);
            ctx.lineTo(cx + cell - 2, cy + cell - 2);
            ctx.stroke();
            ctx.setLineDash([]);
          } else if (tile === TILE_SLUICE_CLOSED) {
            ctx.fillStyle = '#f5ead0';
            ctx.fillRect(cx, cy, cell, cell);
            ctx.fillStyle = '#9e6318';
            ctx.fillRect(cx + 2, cy + cell * 0.34, cell - 4, Math.max(3, cell * 0.32));
            ctx.strokeStyle = '#3a2409';
            ctx.lineWidth = 1;
            ctx.strokeRect(cx + 2, cy + cell * 0.34, cell - 4, Math.max(3, cell * 0.32));
          } else {
            // Crisp walnut-ink masonry walls.
            ctx.fillStyle = '#332316';
            ctx.fillRect(cx, cy, cell, cell);
            ctx.fillStyle = '#4c3624';
            ctx.fillRect(cx + 1, cy + 1, Math.max(1, cell - 2), Math.max(1, cell * 0.24));
          }
        } else {
          // Explored corridor floor.
          ctx.fillStyle = maze.deadEndDepth[idx] > 0 ? '#efe0bc' : '#faf2de';
          ctx.fillRect(cx, cy, cell, cell);
          ctx.strokeStyle = 'rgba(130, 96, 52, 0.16)';
          ctx.lineWidth = 0.6;
          ctx.strokeRect(cx, cy, cell, cell);

          if (tile === TILE_PRISM_OPEN) {
            ctx.fillStyle = 'rgba(34, 224, 248, 0.26)';
            ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);
            ctx.strokeStyle = '#07a6c2';
            ctx.lineWidth = Math.max(1.5, cell * 0.12);
            ctx.beginPath();
            ctx.moveTo(cx + cell * 0.5, cy + 2);
            ctx.lineTo(cx + cell - 2, cy + cell * 0.5);
            ctx.lineTo(cx + cell * 0.5, cy + cell - 2);
            ctx.lineTo(cx + 2, cy + cell * 0.5);
            ctx.closePath();
            ctx.stroke();
          } else if (tile === TILE_SLUICE_OPEN) {
            ctx.strokeStyle = '#129c6e';
            ctx.lineWidth = 1.4;
            ctx.strokeRect(cx + 2, cy + 2, cell - 4, cell - 4);
          } else if (tile === TILE_EXIT) {
            ctx.fillStyle = exitOpen ? 'rgba(20, 226, 154, 0.32)' : 'rgba(218, 160, 56, 0.24)';
            ctx.fillRect(cx, cy, cell, cell);
          }
        }
      }
    }

    // Hover indicator for click-to-step interaction.
    if (opts.hoverCell && explored[opts.hoverCell.y * size + opts.hoverCell.x]) {
      const hx = x0 + opts.hoverCell.x * cell;
      const hy = y0 + opts.hoverCell.y * cell;
      ctx.strokeStyle = '#c87d12';
      ctx.lineWidth = 2;
      ctx.strokeRect(hx + 1.5, hy + 1.5, cell - 3, cell - 3);
    }

    // 2. Draw Player Breadcrumb Trail (Amber Solid).
    if (state.trail && state.trail.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#e28b16';
      ctx.lineWidth = Math.max(2.2, cell * (opts.showOptimal ? 0.28 : 0.22));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < state.trail.length; i++) {
        const t = state.trail[i];
        const tx = x0 + (t.x + 0.5) * cell;
        const ty = y0 + (t.y + 0.5) * cell;
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 3. Draw Optimal BFS Route (Emerald Dashed) on Victory comparison.
    if (opts.showOptimal && maze.optimalPath && maze.optimalPath.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#0dc98a';
      ctx.lineWidth = Math.max(1.8, cell * 0.16);
      ctx.setLineDash([Math.max(4, cell * 0.34), Math.max(3, cell * 0.24)]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < maze.optimalPath.length; i++) {
        const p = maze.optimalPath[i];
        const px = x0 + (p.x + 0.5) * cell;
        const py = y0 + (p.y + 0.5) * cell;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 4. Draw Active Aether Compass Path (Gold Pulsing Dotted).
    if (state.compassTimer > 0 && state.compassPath && state.compassPath.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#ffd13b';
      ctx.lineWidth = Math.max(2.2, cell * 0.22);
      ctx.setLineDash([Math.max(3, cell * 0.25), Math.max(3, cell * 0.25)]);
      ctx.beginPath();
      state.compassPath.forEach((p, idx) => {
        const px = x0 + (p.x + 0.5) * cell;
        const py = y0 + (p.y + 0.5) * cell;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 5. Draw Sluice Levers + Link lines.
    for (const sl of maze.sluices) {
      const lIdx = sl.lever.y * size + sl.lever.x;
      if (!revealAll && !explored[lIdx]) continue;
      const lx = x0 + (sl.lever.x + 0.5) * cell;
      const ly = y0 + (sl.lever.y + 0.5) * cell;
      const gx = x0 + (sl.gate.x + 0.5) * cell;
      const gy = y0 + (sl.gate.y + 0.5) * cell;

      if (revealAll || explored[sl.gate.y * size + sl.gate.x]) {
        ctx.save();
        ctx.strokeStyle = sl.opened ? 'rgba(15, 168, 120, 0.5)' : 'rgba(176, 114, 24, 0.55)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(gx, gy);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = sl.opened ? '#14b885' : '#d18e24';
      ctx.strokeStyle = '#2d1c0c';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(3.5, cell * 0.26), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 6. Draw Chalk Signets (× or ◆) on map.
    if (state.chalkMarks) {
      for (const mark of state.chalkMarks.values()) {
        const mx = x0 + (mark.tileX + 0.5) * cell;
        const my = y0 + (mark.tileY + 0.5) * cell;
        const r = Math.max(3.5, cell * 0.26);
        ctx.save();
        ctx.strokeStyle = mark.kind === 'deadend' ? '#c92626' : '#0b8a8a';
        ctx.lineWidth = Math.max(1.8, cell * 0.14);
        ctx.lineCap = 'round';
        if (mark.kind === 'deadend') {
          ctx.beginPath();
          ctx.moveTo(mx - r, my - r);
          ctx.lineTo(mx + r, my + r);
          ctx.moveTo(mx + r, my - r);
          ctx.lineTo(mx - r, my + r);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(mx, my - r);
          ctx.lineTo(mx + r, my);
          ctx.lineTo(mx, my + r);
          ctx.lineTo(mx - r, my);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 7. Draw Sun Seals (Gold 8-point diamonds).
    for (const seal of maze.seals) {
      if (seal.collected && !revealAll) continue;
      const sIdx = seal.y * size + seal.x;
      if (!revealAll && !explored[sIdx]) continue;
      const sx = x0 + (seal.x + 0.5) * cell;
      const sy = y0 + (seal.y + 0.5) * cell;
      const r = Math.max(4.5, cell * 0.34);

      ctx.save();
      ctx.fillStyle = seal.collected ? 'rgba(218, 165, 32, 0.45)' : '#f7ba22';
      ctx.strokeStyle = '#472c08';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r * 0.88, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r * 0.88, sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 8. Draw Astrolabe Exit Star Beacon.
    const exIdx = maze.exit.y * size + maze.exit.x;
    if (revealAll || explored[exIdx]) {
      const ex = x0 + (maze.exit.x + 0.5) * cell;
      const ey = y0 + (maze.exit.y + 0.5) * cell;
      const r = Math.max(5, cell * 0.4);

      ctx.save();
      if (exitOpen) {
        ctx.strokeStyle = 'rgba(15, 198, 138, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ex, ey, r * 1.25, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = exitOpen ? '#0fd696' : '#d6992e';
      ctx.strokeStyle = '#14382a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? r : r * 0.44;
        const vx = ex + Math.cos(ang) * rad;
        const vy = ey + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 9. Draw Bronze Sentinels + crimson sight wedge (when on explored tiles).
    if (!revealAll && state.sentinels) {
      for (const s of state.sentinels) {
        const sxCell = Math.max(0, Math.min(size - 1, s.x | 0));
        const syCell = Math.max(0, Math.min(size - 1, s.y | 0));
        const nearPlayer = Math.hypot(s.x - state.player.x, s.y - state.player.y) < 5.5;
        if (!explored[syCell * size + sxCell] && !nearPlayer) continue;

        const sx = x0 + s.x * cell;
        const sy = y0 + s.y * cell;
        const wedgeR = cell * 2.4;

        ctx.save();
        ctx.fillStyle = 'rgba(220, 42, 42, 0.28)';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.arc(sx, sy, wedgeR, s.angle - 0.52, s.angle + 0.52);
        ctx.closePath();
        ctx.fill();

        ctx.translate(sx, sy);
        ctx.rotate(s.angle);
        const triR = Math.max(4, cell * 0.32);
        ctx.fillStyle = '#d92828';
        ctx.strokeStyle = '#3b0909';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(triR, 0);
        ctx.lineTo(-triR * 0.75, triR * 0.7);
        ctx.lineTo(-triR * 0.75, -triR * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 10. Draw Player Directional Chevron & FOV cone.
    if (!revealAll) {
      const px = x0 + state.player.x * cell;
      const py = y0 + state.player.y * cell;
      const ang = state.player.angle;

      ctx.save();
      ctx.fillStyle = 'rgba(232, 162, 24, 0.25)';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, cell * 2.8, ang - 0.56, ang + 0.56);
      ctx.closePath();
      ctx.fill();

      ctx.translate(px, py);
      ctx.rotate(ang);
      const r = Math.max(5, cell * 0.38);
      ctx.fillStyle = '#ffb824';
      ctx.strokeStyle = '#2d1c0c';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.lineTo(-r * 0.8, r * 0.68);
      ctx.lineTo(-r * 0.4, 0);
      ctx.lineTo(-r * 0.8, -r * 0.68);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 11. Ornate Compass Rose.
    if (opts.compassRosePos === 'leftPanel') {
      drawCompassRose(ctx, 118, height - 105, 42);
    } else {
      drawCompassRose(ctx, width - 38, height - 38, 20);
    }
  }
}
