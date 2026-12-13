import {
  TILE_EXIT,
  TILE_PRISM_OPEN,
  TILE_PRISM_WALL,
  TILE_SLUICE_CLOSED,
  TILE_WALL_ACCENT,
  TILE_WALL_MAIN,
  isWallTile,
} from './maze-generator.js';
import { TEX_SIZE, getWingTextureSet } from './textures.js';

const FOV_SCALE = 0.66;
const SENTINEL_CONE_ANGLE = (32 * Math.PI) / 180;
const SENTINEL_CONE_RANGE = 3.6;

/** Fast little-endian ABGR pixel fog blend with strict [0, 255] channel clamping. */
function blendPixelWithFog(abgr, fogR, fogG, fogB, shade, fogFactor) {
  const r0 = (abgr & 0xff) * shade;
  const g0 = ((abgr >>> 8) & 0xff) * shade;
  const b0 = ((abgr >>> 16) & 0xff) * shade;
  const inv = 1 - fogFactor;
  let r = (r0 * inv + fogR * fogFactor) | 0;
  let g = (g0 * inv + fogG * fogFactor) | 0;
  let b = (b0 * inv + fogB * fogFactor) | 0;
  if (r > 255) r = 255; else if (r < 0) r = 0;
  if (g > 255) g = 255; else if (g < 0) g = 0;
  if (b > 255) b = 255; else if (b < 0) b = 0;
  return (0xff << 24) | (b << 16) | (g << 8) | r;
}

/** Alpha-blend a semi-transparent overlay pixel over an existing buffer pixel with fog. */
function alphaBlendOverlay(dstAbgr, srcAbgr, fogR, fogG, fogB, shade, fogFactor) {
  const a = (srcAbgr >>> 24) / 255;
  const litSrc = blendPixelWithFog(srcAbgr, fogR, fogG, fogB, shade, fogFactor);
  const invA = 1 - a;
  const sr = litSrc & 0xff;
  const sg = (litSrc >>> 8) & 0xff;
  const sb = (litSrc >>> 16) & 0xff;
  const dr = dstAbgr & 0xff;
  const dg = (dstAbgr >>> 8) & 0xff;
  const db = (dstAbgr >>> 16) & 0xff;
  const r = (sr * a + dr * invA) | 0;
  const g = (sg * a + dg * invA) | 0;
  const b = (sb * a + db * invA) | 0;
  return (0xff << 24) | (b << 16) | (g << 8) | r;
}

export class Raycaster3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.width = canvas.width;
    this.height = canvas.height;
    this.imageData = this.ctx.createImageData(this.width, this.height);
    this.buf32 = new Uint32Array(this.imageData.data.buffer);
    this.zBuffer = new Float32Array(this.width);
    this.colCellX = new Int16Array(this.width);
    this.colCellY = new Int16Array(this.width);
    this.colSide = new Int8Array(this.width);
    this.colWallU = new Float32Array(this.width);
    this.colTop = new Int16Array(this.width);
    this.colBottom = new Int16Array(this.width);
    this.colDist = new Float32Array(this.width);
  }

  /** Render the full 2.5D maze viewport including floor, ceiling, walls, decals, beams, and sprites. */
  render(state) {
    const w = this.width;
    const h = this.height;
    const texSet = getWingTextureSet(state.wingIndex);
    const theme = texSet.theme;
    const [fogR, fogG, fogB] = theme.fogRgb;
    const [skyTopR, skyTopG, skyTopB] = theme.skyTop;
    const [skyHorR, skyHorG, skyHorB] = theme.skyHorizon;

    const px = state.player.x;
    const py = state.player.y;
    const dirX = Math.cos(state.player.angle);
    const dirY = Math.sin(state.player.angle);
    const planeX = -dirY * FOV_SCALE;
    const planeY = dirX * FOV_SCALE;

    const horizonY = (h >> 1) + Math.round(state.bobOffset || 0);
    const posZ = 0.5 * h;
    const rayDirX0 = dirX - planeX;
    const rayDirY0 = dirY - planeY;
    const rayDirX1 = dirX + planeX;
    const rayDirY1 = dirY + planeY;
    const deltaRayX = (rayDirX1 - rayDirX0) / w;
    const deltaRayY = (rayDirY1 - rayDirY0) / w;
    const fogDist = theme.fogDist;

    // 1. Floor & Ceiling scanline casting into Uint32 buffer.
    const floorTex = texSet.floor;
    const ceilTex = texSet.ceiling;
    const buf = this.buf32;

    for (let y = 0; y < h; y++) {
      const isFloor = y >= horizonY;
      const p = isFloor ? Math.max(1, y - horizonY) : Math.max(1, horizonY - y);
      const rowDist = posZ / p;
      const fog = Math.min(1, Math.pow(rowDist / fogDist, 1.32));
      const invFog = 1 - fog;

      let floorX = px + rowDist * rayDirX0;
      let floorY = py + rowDist * rayDirY0;
      const stepX = rowDist * deltaRayX;
      const stepY = rowDist * deltaRayY;

      let bgR = fogR;
      let bgG = fogG;
      let bgB = fogB;
      if (!isFloor) {
        const skyT = Math.min(1, y / Math.max(1, horizonY));
        bgR = skyTopR + (skyHorR - skyTopR) * skyT;
        bgG = skyTopG + (skyHorG - skyTopG) * skyT;
        bgB = skyTopB + (skyHorB - skyTopB) * skyT;
      }

      const rowOffset = y * w;
      const tex = isFloor ? floorTex : ceilTex;
      const shade = isFloor ? 0.94 : 0.86;

      for (let x = 0; x < w; x++) {
        const tx = ((floorX * TEX_SIZE) | 0) & (TEX_SIZE - 1);
        const ty = ((floorY * TEX_SIZE) | 0) & (TEX_SIZE - 1);
        const abgr = tex[ty * TEX_SIZE + tx];
        let r = (((abgr & 0xff) * shade) * invFog + bgR * fog) | 0;
        let g = ((((abgr >>> 8) & 0xff) * shade) * invFog + bgG * fog) | 0;
        let b = ((((abgr >>> 16) & 0xff) * shade) * invFog + bgB * fog) | 0;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
        buf[rowOffset + x] = (0xff << 24) | (b << 16) | (g << 8) | r;
        floorX += stepX;
        floorY += stepY;
      }
    }

    // 2. Column DDA wall casting with transparent mid-wall Prism Portals & Sluice Portcullises.
    const grid = state.maze.grid;
    const size = state.maze.size;
    const exitOpen = state.sealsCollected >= state.maze.seals.length;

    for (let x = 0; x < w; x++) {
      const cameraX = (2 * x) / w - 1;
      const rayDirX = dirX + planeX * cameraX;
      const rayDirY = dirY + planeY * cameraX;

      let mapX = px | 0;
      let mapY = py | 0;
      const deltaDistX = rayDirX === 0 ? 1e6 : Math.abs(1 / rayDirX);
      const deltaDistY = rayDirY === 0 ? 1e6 : Math.abs(1 / rayDirY);

      let stepX = 1;
      let sideDistX = 0;
      if (rayDirX < 0) {
        stepX = -1;
        sideDistX = (px - mapX) * deltaDistX;
      } else {
        sideDistX = (mapX + 1.0 - px) * deltaDistX;
      }

      let stepY = 1;
      let sideDistY = 0;
      if (rayDirY < 0) {
        stepY = -1;
        sideDistY = (py - mapY) * deltaDistY;
      } else {
        sideDistY = (mapY + 1.0 - py) * deltaDistY;
      }

      let hitTile = TILE_WALL_MAIN;
      let side = 0;
      const overlays = [];

      for (let step = 0; step < 48; step++) {
        if (sideDistX < sideDistY) {
          sideDistX += deltaDistX;
          mapX += stepX;
          side = 0;
        } else {
          sideDistY += deltaDistY;
          mapY += stepY;
          side = 1;
        }

        if (mapX < 0 || mapY < 0 || mapX >= size || mapY >= size) {
          hitTile = TILE_WALL_MAIN;
          break;
        }

        const tile = grid[mapY * size + mapX];
        if (tile === TILE_SLUICE_CLOSED || tile === TILE_PRISM_OPEN) {
          const dist = Math.max(0.12, side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY);
          let wallX = side === 0 ? py + dist * rayDirY : px + dist * rayDirX;
          wallX -= Math.floor(wallX);
          overlays.push({ tile, dist, side, wallX });
          continue;
        }
        if (isWallTile(tile) || tile === TILE_EXIT) {
          hitTile = tile;
          break;
        }
      }

      const perpDist = Math.max(0.1, side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY);
      this.zBuffer[x] = perpDist;

      let wallX = side === 0 ? py + perpDist * rayDirY : px + perpDist * rayDirX;
      wallX -= Math.floor(wallX);
      let texX = (wallX * TEX_SIZE) | 0;
      if (side === 0 && rayDirX > 0) texX = TEX_SIZE - texX - 1;
      if (side === 1 && rayDirY < 0) texX = TEX_SIZE - texX - 1;
      texX = Math.max(0, Math.min(TEX_SIZE - 1, texX));

      const lineHeight = (h / perpDist) | 0;
      const drawStart = Math.max(0, horizonY - (lineHeight >> 1));
      const drawEnd = Math.min(h - 1, horizonY + (lineHeight >> 1));

      this.colCellX[x] = mapX;
      this.colCellY[x] = mapY;
      this.colSide[x] = side;
      this.colWallU[x] = wallX;
      this.colTop[x] = horizonY - (lineHeight >> 1);
      this.colBottom[x] = horizonY + (lineHeight >> 1);
      this.colDist[x] = perpDist;

      let wallTex = texSet.wallMain;
      if (hitTile === TILE_WALL_ACCENT) wallTex = texSet.wallAccent;
      else if (hitTile === TILE_PRISM_WALL) wallTex = texSet.prismWall;
      else if (hitTile === TILE_EXIT) wallTex = texSet.exitPortal;

      let shade = side === 1 ? 0.78 : 1.0;
      let fog = Math.min(1, Math.pow(perpDist / fogDist, 1.38));
      if (hitTile === TILE_EXIT) {
        shade = exitOpen ? 1.22 : 0.96;
        fog *= exitOpen ? 0.34 : 0.48;
      } else if (hitTile === TILE_PRISM_WALL) {
        fog *= 0.68;
      }

      const texStep = TEX_SIZE / Math.max(1, lineHeight);
      let texPos = (drawStart - horizonY + (lineHeight >> 1)) * texStep;

      for (let y = drawStart; y <= drawEnd; y++) {
        const texY = (texPos | 0) & (TEX_SIZE - 1);
        texPos += texStep;
        const abgr = wallTex[texY * TEX_SIZE + texX];
        // Sculptural ambient occlusion near wall ceiling/floor junctions.
        let ao = 1.0;
        if (hitTile !== TILE_EXIT) {
          if (texY < 10) ao = 0.78 + texY * 0.022;
          else if (texY > 114) ao = 0.76 + (127 - texY) * 0.018;
        }
        buf[y * w + x] = blendPixelWithFog(abgr, fogR, fogG, fogB, shade * ao, fog);
      }

      // Draw mid-wall transparent Sluice Portcullis / Prism Portal overlays back-to-front.
      for (let k = overlays.length - 1; k >= 0; k--) {
        const ov = overlays[k];
        const ovTex = ov.tile === TILE_SLUICE_CLOSED ? texSet.sluiceClosed : texSet.prismOpenFrame;
        let ovTexX = (ov.wallX * TEX_SIZE) | 0;
        if (ov.side === 0 && rayDirX > 0) ovTexX = TEX_SIZE - ovTexX - 1;
        if (ov.side === 1 && rayDirY < 0) ovTexX = TEX_SIZE - ovTexX - 1;
        ovTexX = Math.max(0, Math.min(TEX_SIZE - 1, ovTexX));

        const ovHeight = (h / ov.dist) | 0;
        const ovStart = Math.max(0, horizonY - (ovHeight >> 1));
        const ovEnd = Math.min(h - 1, horizonY + (ovHeight >> 1));
        const ovStep = TEX_SIZE / Math.max(1, ovHeight);
        let ovPos = (ovStart - horizonY + (ovHeight >> 1)) * ovStep;
        const ovShade = ov.side === 1 ? 0.85 : 1.0;
        const ovFog = Math.min(1, Math.pow(ov.dist / fogDist, 1.35)) * 0.65;

        for (let y = ovStart; y <= ovEnd; y++) {
          const ovTexY = (ovPos | 0) & (TEX_SIZE - 1);
          ovPos += ovStep;
          const abgr = ovTex[ovTexY * TEX_SIZE + ovTexX];
          const alpha = abgr >>> 24;
          if (alpha > 16) {
            if (alpha >= 245) {
              buf[y * w + x] = blendPixelWithFog(abgr, fogR, fogG, fogB, ovShade, ovFog);
            } else {
              buf[y * w + x] = alphaBlendOverlay(buf[y * w + x], abgr, fogR, fogG, fogB, ovShade, ovFog);
            }
          }
        }
      }
    }

    // Blit pixel buffer to 3D viewport canvas.
    this.ctx.putImageData(this.imageData, 0, 0);

    // 3. Crisp vector atmospheric shafts, floor decals, wall chalks, and depth-sorted 3D sprites.
    const ctx = this.ctx;
    this.drawAtmosphericShafts(ctx, theme, state.elapsed);
    this.drawSentinelCones(ctx, state, dirX, dirY, planeX, planeY, horizonY);
    this.drawCompassFloorTrail(ctx, state, dirX, dirY, planeX, planeY, horizonY);
    this.drawWallChalkSignets(ctx, state);
    this.drawSprites(ctx, state, dirX, dirY, planeX, planeY, horizonY);
    this.drawDamageOrPhaseFlash(ctx, state);
  }

  /** Diagonal clerestory sunbeams and gently drifting luminous dust motes. */
  drawAtmosphericShafts(ctx, theme, elapsed) {
    const w = this.width;
    const h = this.height;
    ctx.save();
    ctx.fillStyle = theme.beamColor;
    for (let i = 0; i < 4; i++) {
      const drift = Math.sin(elapsed * 0.35 + i * 1.4) * 18;
      const xTop = 100 + i * 210 + drift;
      ctx.beginPath();
      ctx.moveTo(xTop, 0);
      ctx.lineTo(xTop + 92, 0);
      ctx.lineTo(xTop + 290, h);
      ctx.lineTo(xTop + 140, h);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = theme.moteColor;
    for (let i = 0; i < 24; i++) {
      const mx = ((i * 173 + elapsed * (12 + (i % 5) * 4)) % (w + 40)) - 20;
      const my = ((i * 97 + Math.sin(elapsed * 0.8 + i) * 26) % (h * 0.82)) + 20;
      const radius = 1.1 + (i % 3) * 0.65;
      ctx.globalAlpha = 0.25 + 0.3 * Math.sin(elapsed * 1.6 + i);
      ctx.beginPath();
      ctx.arc(mx, my, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Project world coordinate (wx, wy) at vertical offset zLift (0 = horizon, 0.5 = floor) to screen. */
  projectWorldPoint(wx, wy, zLift, px, py, dirX, dirY, planeX, planeY, horizonY) {
    const dx = wx - px;
    const dy = wy - py;
    const invDet = 1 / (planeX * dirY - dirX * planeY);
    const tx = invDet * (dirY * dx - dirX * dy);
    const ty = invDet * (-planeY * dx + planeX * dy);
    if (ty <= 0.14) return null;
    const sx = (this.width * 0.5) * (1 + tx / ty);
    const sy = horizonY + (this.height * zLift) / ty;
    return { sx, sy, depth: ty };
  }

  /** Project Bronze Sentinels' crimson sight-cones across the 3D floor clipped by walls. */
  drawSentinelCones(ctx, state, dirX, dirY, planeX, planeY, horizonY) {
    if (!state.sentinels || state.sentinels.length === 0) return;
    const grid = state.maze.grid;
    const size = state.maze.size;
    const px = state.player.x;
    const py = state.player.y;

    ctx.save();
    for (const s of state.sentinels) {
      const origin = this.projectWorldPoint(s.x, s.y, 0.46, px, py, dirX, dirY, planeX, planeY, horizonY);
      const pts = [];
      if (origin && origin.sx >= -120 && origin.sx <= this.width + 120) {
        pts.push(origin);
      }

      const rays = 10;
      for (let i = 0; i <= rays; i++) {
        const frac = i / rays - 0.5;
        const a = s.angle + frac * SENTINEL_CONE_ANGLE * 2;
        const rdx = Math.cos(a);
        const rdy = Math.sin(a);
        let reach = SENTINEL_CONE_RANGE;
        for (let d = 0.2; d <= SENTINEL_CONE_RANGE; d += 0.18) {
          const cx = (s.x + rdx * d) | 0;
          const cy = (s.y + rdy * d) | 0;
          if (cx < 0 || cy < 0 || cx >= size || cy >= size || isWallTile(grid[cy * size + cx])) {
            reach = Math.max(0.2, d - 0.12);
            break;
          }
        }
        const ex = s.x + rdx * reach;
        const ey = s.y + rdy * reach;
        const p = this.projectWorldPoint(ex, ey, 0.47, px, py, dirX, dirY, planeX, planeY, horizonY);
        if (p) pts.push(p);
      }

      if (pts.length < 3) continue;

      // Clip cone against zBuffer horizontally so walls never bleed through.
      let minX = this.width;
      let maxX = 0;
      let minDepth = Infinity;
      for (const p of pts) {
        if (p.sx < minX) minX = p.sx;
        if (p.sx > maxX) maxX = p.sx;
        if (p.depth < minDepth) minDepth = p.depth;
      }
      const x0 = Math.max(0, Math.floor(minX));
      const x1 = Math.min(this.width - 1, Math.ceil(maxX));
      if (x1 <= x0) continue;

      ctx.save();
      ctx.beginPath();
      for (let x = x0; x <= x1; x += 2) {
        if (minDepth < this.zBuffer[x] + 0.45) {
          ctx.rect(x, 0, 2, this.height);
        }
      }
      ctx.clip();

      const pulse = 0.28 + 0.08 * Math.sin(state.elapsed * 5.2 + s.id);
      if (origin) {
        const rad = Math.max(40, Math.min(340, (this.height * 1.45) / Math.max(0.4, origin.depth)));
        const grad = ctx.createRadialGradient(origin.sx, origin.sy, 6, origin.sx, origin.sy, rad);
        grad.addColorStop(0, `rgba(255, 76, 76, ${(pulse + 0.16).toFixed(3)})`);
        grad.addColorStop(0.65, `rgba(232, 38, 38, ${pulse.toFixed(3)})`);
        grad.addColorStop(1, 'rgba(180, 20, 20, 0.08)');
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = `rgba(242, 48, 48, ${pulse.toFixed(3)})`;
      }
      ctx.strokeStyle = 'rgba(255, 132, 132, 0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  /** Draw glowing golden Aether Compass trail orbs & directional chevrons on the 3D floor. */
  drawCompassFloorTrail(ctx, state, dirX, dirY, planeX, planeY, horizonY) {
    if (state.compassTimer <= 0 || !state.compassPath || state.compassPath.length < 2) return;
    const px = state.player.x;
    const py = state.player.y;
    const fade = Math.min(1, state.compassTimer / 0.8);
    const maxNodes = Math.min(state.compassPath.length, 10);

    const screenNodes = [];
    for (let i = 0; i < maxNodes; i++) {
      const c = state.compassPath[i];
      const wx = c.x + 0.5;
      const wy = c.y + 0.5;
      const p = this.projectWorldPoint(wx, wy, 0.41, px, py, dirX, dirY, planeX, planeY, horizonY);
      if (!p) continue;
      const sxClamped = Math.max(0, Math.min(this.width - 1, p.sx | 0));
      if (p.depth < this.zBuffer[sxClamped] + 0.12) {
        screenNodes.push({ ...p, idx: i });
      }
    }

    if (screenNodes.length === 0) return;
    ctx.save();
    ctx.globalAlpha = fade;

    // Connecting luminous floor ribbon.
    if (screenNodes.length >= 2) {
      ctx.strokeStyle = 'rgba(255, 212, 92, 0.68)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      screenNodes.forEach((n, idx) => (idx === 0 ? ctx.moveTo(n.sx, n.sy) : ctx.lineTo(n.sx, n.sy)));
      ctx.stroke();
    }

    for (const n of screenNodes) {
      const r = Math.max(4, Math.min(20, 26 / n.depth));
      const wave = 0.72 + 0.28 * Math.sin(state.elapsed * 7 - n.idx * 0.9);
      const grad = ctx.createRadialGradient(n.sx, n.sy, r * 0.15, n.sx, n.sy, r * 1.9);
      grad.addColorStop(0, `rgba(255, 248, 198, ${(0.95 * wave).toFixed(2)})`);
      grad.addColorStop(0.5, `rgba(247, 189, 58, ${(0.55 * wave).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(247, 189, 58, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(n.sx, n.sy, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Crisp inner gold diamond.
      ctx.fillStyle = '#fff5bd';
      ctx.beginPath();
      ctx.moveTo(n.sx, n.sy - r * 0.75);
      ctx.lineTo(n.sx + r * 0.75, n.sy);
      ctx.lineTo(n.sx, n.sy + r * 0.75);
      ctx.lineTo(n.sx - r * 0.75, n.sy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Composite hand-drawn Chalk Signets directly onto matching 3D wall column spans. */
  drawWallChalkSignets(ctx, state) {
    if (!state.chalkMarks || state.chalkMarks.size === 0) return;
    const w = this.width;
    let x = 0;

    ctx.save();
    while (x < w) {
      const key = `${this.colCellX[x]},${this.colCellY[x]},${this.colSide[x]}`;
      const mark = state.chalkMarks.get(key);
      if (!mark) {
        x++;
        continue;
      }
      let endX = x + 1;
      while (endX < w && `${this.colCellX[endX]},${this.colCellY[endX]},${this.colSide[endX]}` === key) {
        endX++;
      }

      // Find columns whose texture U sits near the middle of the wall block (0.28..0.72).
      let uStart = -1;
      let uEnd = -1;
      for (let cx = x; cx < endX; cx++) {
        const u = this.colWallU[cx];
        if (u >= 0.3 && u <= 0.7) {
          if (uStart === -1) uStart = cx;
          uEnd = cx;
        }
      }

      if (uStart !== -1 && uEnd - uStart >= 6) {
        const midX = (uStart + uEnd) * 0.5;
        const wallH = this.colBottom[midX | 0] - this.colTop[midX | 0];
        const midY = this.colTop[midX | 0] + wallH * 0.5;
        const spanW = (uEnd - uStart) * 0.58;
        const halfH = Math.min(spanW * 1.15, wallH * 0.16);
        const halfW = Math.min(spanW * 0.85, halfH);

        if (halfH >= 5 && this.colDist[midX | 0] < 9.5) {
          const isDeadEnd = mark.kind === 'deadend';
          ctx.strokeStyle = isDeadEnd ? '#ff5252' : '#40f0e6';
          ctx.shadowColor = isDeadEnd ? 'rgba(255, 60, 60, 0.85)' : 'rgba(64, 240, 230, 0.85)';
          ctx.shadowBlur = 10;
          ctx.lineWidth = Math.max(2.5, halfH * 0.22);
          ctx.lineCap = 'round';

          if (isDeadEnd) {
            ctx.beginPath();
            ctx.moveTo(midX - halfW, midY - halfH);
            ctx.lineTo(midX + halfW, midY + halfH);
            ctx.moveTo(midX + halfW, midY - halfH);
            ctx.lineTo(midX - halfW, midY + halfH);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.moveTo(midX, midY - halfH);
            ctx.lineTo(midX + halfW, midY);
            ctx.lineTo(midX, midY + halfH);
            ctx.lineTo(midX - halfW, midY);
            ctx.closePath();
            ctx.stroke();
          }
        }
      }
      x = endX;
    }
    ctx.restore();
  }

  /** Depth-sort and render billboard sprites with column-exact zBuffer occlusion. */
  drawSprites(ctx, state, dirX, dirY, planeX, planeY, horizonY) {
    const px = state.player.x;
    const py = state.player.y;
    const sprites = [];

    for (const seal of state.maze.seals) {
      if (seal.collected) continue;
      const sx = seal.x + 0.5;
      const sy = seal.y + 0.5;
      sprites.push({ kind: 'seal', x: sx, y: sy, d2: (sx - px) ** 2 + (sy - py) ** 2, data: seal });
    }

    for (const sluice of state.maze.sluices) {
      const lx = sluice.lever.x + 0.5;
      const ly = sluice.lever.y + 0.5;
      sprites.push({ kind: 'lever', x: lx, y: ly, d2: (lx - px) ** 2 + (ly - py) ** 2, data: sluice });
    }

    for (const sentinel of state.sentinels) {
      sprites.push({
        kind: 'sentinel',
        x: sentinel.x,
        y: sentinel.y,
        d2: (sentinel.x - px) ** 2 + (sentinel.y - py) ** 2,
        data: sentinel,
      });
    }

    // Floating Astrolabe beacon right at the Exit entrance so Exit pops down corridors.
    const ex = state.maze.exit.x + 0.5;
    const ey = state.maze.exit.y + 0.5;
    sprites.push({ kind: 'exitBeacon', x: ex, y: ey, d2: (ex - px) ** 2 + (ey - py) ** 2 });

    sprites.sort((a, b) => b.d2 - a.d2);

    const invDet = 1 / (planeX * dirY - dirX * planeY);
    const exitOpen = state.sealsCollected >= state.maze.seals.length;

    for (const sp of sprites) {
      const dx = sp.x - px;
      const dy = sp.y - py;
      const tx = invDet * (dirY * dx - dirX * dy);
      const ty = invDet * (-planeY * dx + planeX * dy);
      if (ty <= 0.16) continue;

      const screenX = (this.width * 0.5) * (1 + tx / ty);
      const spriteSize = Math.min(this.height * 1.15, this.height / ty);
      const halfSpan = spriteSize * 0.42;
      const leftCol = Math.max(0, Math.floor(screenX - halfSpan));
      const rightCol = Math.min(this.width - 1, Math.ceil(screenX + halfSpan));
      if (rightCol < 0 || leftCol >= this.width || leftCol > rightCol) continue;

      // Build column visibility clip mask using zBuffer.
      let visibleCount = 0;
      ctx.save();
      ctx.beginPath();
      let spanStart = -1;
      for (let col = leftCol; col <= rightCol; col++) {
        const visible = ty < this.zBuffer[col] + (sp.kind === 'exitBeacon' ? 0.52 : 0.05);
        if (visible) {
          visibleCount++;
          if (spanStart === -1) spanStart = col;
        } else if (spanStart !== -1) {
          ctx.rect(spanStart, 0, col - spanStart, this.height);
          spanStart = -1;
        }
      }
      if (spanStart !== -1) {
        ctx.rect(spanStart, 0, rightCol - spanStart + 1, this.height);
      }
      if (visibleCount === 0) {
        ctx.restore();
        continue;
      }
      ctx.clip();

      if (sp.kind === 'seal') {
        this.drawSunSealSprite(ctx, screenX, horizonY, spriteSize, state.elapsed + sp.data.id);
      } else if (sp.kind === 'lever') {
        this.drawSluiceLeverSprite(ctx, screenX, horizonY, spriteSize, sp.data.opened);
      } else if (sp.kind === 'sentinel') {
        this.drawSentinelSprite(ctx, screenX, horizonY, spriteSize, state.elapsed + sp.data.id);
      } else if (sp.kind === 'exitBeacon') {
        this.drawExitBeaconSprite(ctx, screenX, horizonY, spriteSize, state.elapsed, exitOpen);
      }

      ctx.restore();
    }
  }

  drawSunSealSprite(ctx, cx, horizonY, size, t) {
    const hover = Math.sin(t * 3.1) * size * 0.05;
    const cy = horizonY - size * 0.02 + hover;
    const r = size * 0.24;

    // Warm golden aura + floor reflection.
    const aura = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 1.9);
    aura.addColorStop(0, 'rgba(255, 244, 175, 0.92)');
    aura.addColorStop(0.45, 'rgba(247, 186, 48, 0.45)');
    aura.addColorStop(1, 'rgba(247, 186, 48, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Floor reflection glow.
    const floorY = horizonY + size * 0.42;
    const fGrad = ctx.createRadialGradient(cx, floorY, 1, cx, floorY, r * 1.2);
    fGrad.addColorStop(0, 'rgba(255, 206, 86, 0.45)');
    fGrad.addColorStop(1, 'rgba(255, 206, 86, 0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.ellipse(cx, floorY, r * 1.2, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // Faceted rotating gold Sun Seal medallion.
    const spin = 0.55 + 0.45 * Math.cos(t * 2.2);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(Math.max(0.28, spin), 1);

    ctx.fillStyle = '#ffcf48';
    ctx.strokeStyle = '#fff6c4';
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r * 1.05 : r * 0.58;
      const vx = Math.cos(ang) * rad;
      const vy = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff9d9';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSluiceLeverSprite(ctx, cx, horizonY, size, opened) {
    const baseY = horizonY + size * 0.44;
    const pedW = size * 0.18;
    const pedH = size * 0.38;

    // Carved bronze pedestal.
    ctx.fillStyle = '#382a1b';
    ctx.strokeStyle = '#c89744';
    ctx.lineWidth = Math.max(1.5, size * 0.015);
    ctx.fillRect(cx - pedW * 0.5, baseY - pedH, pedW, pedH);
    ctx.strokeRect(cx - pedW * 0.5, baseY - pedH, pedW, pedH);

    // Lever arm & luminous orb.
    const leverTopX = cx + (opened ? pedW * 0.65 : -pedW * 0.65);
    const leverTopY = baseY - pedH - size * 0.16;
    ctx.strokeStyle = '#e5b963';
    ctx.lineWidth = Math.max(2.5, size * 0.032);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, baseY - pedH);
    ctx.lineTo(leverTopX, leverTopY);
    ctx.stroke();

    const orbColor = opened ? '#36f5b4' : '#ffb845';
    const aura = ctx.createRadialGradient(leverTopX, leverTopY, 2, leverTopX, leverTopY, size * 0.16);
    aura.addColorStop(0, orbColor);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(leverTopX, leverTopY, size * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  drawSentinelSprite(ctx, cx, horizonY, size, t) {
    const bob = Math.sin(t * 3.8) * size * 0.035;
    const cy = horizonY - size * 0.04 + bob;
    const r = size * 0.24;

    // Crimson ambient threat aura.
    const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.9);
    glow.addColorStop(0, 'rgba(255, 72, 72, 0.72)');
    glow.addColorStop(0.55, 'rgba(200, 32, 32, 0.28)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Rotating brass astrolabe gimbal ring.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 1.4);
    ctx.strokeStyle = '#d9a44a';
    ctx.lineWidth = Math.max(2, r * 0.14);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.02, 0, Math.PI * 2);
    ctx.stroke();
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75);
      ctx.lineTo(Math.cos(a) * r * 1.24, Math.sin(a) * r * 1.24);
      ctx.stroke();
    }
    ctx.restore();

    // Dark bronze sphere & glowing crimson eye lens.
    ctx.fillStyle = '#241a12';
    ctx.strokeStyle = '#b47f2e';
    ctx.lineWidth = Math.max(1.5, r * 0.1);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.74, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ff3838';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd4d4';
    ctx.beginPath();
    ctx.arc(cx - r * 0.08, cy - r * 0.08, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  drawExitBeaconSprite(ctx, cx, horizonY, size, t, exitOpen) {
    const cy = horizonY - size * 0.06;
    const r = size * 0.34;
    const primary = exitOpen ? '#2ef7b2' : '#f0b649';
    const glowRgba = exitOpen ? 'rgba(46, 247, 178, 0.58)' : 'rgba(240, 182, 73, 0.35)';

    const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 1.7);
    grad.addColorStop(0, exitOpen ? 'rgba(218, 255, 242, 0.92)' : 'rgba(255, 224, 150, 0.55)');
    grad.addColorStop(0.5, glowRgba);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * (exitOpen ? 1.2 : 0.35));
    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(2, r * 0.11);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(-t * 2.1);
    ctx.strokeStyle = '#f8e3a3';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.62, r * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawDamageOrPhaseFlash(ctx, state) {
    if (state.damageFlash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(220, 38, 38, ${(state.damageFlash * 0.42).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
    if (state.phaseFlash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(62, 238, 255, ${(state.phaseFlash * 0.32).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
    if (state.echoIntensity > 0.05) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, this.height * 0.72, 0, this.height);
      grad.addColorStop(0, 'rgba(42, 168, 210, 0)');
      grad.addColorStop(1, `rgba(42, 168, 210, ${(state.echoIntensity * 0.3).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, this.height * 0.72, this.width, this.height * 0.28);
      ctx.restore();
    }
  }
}
