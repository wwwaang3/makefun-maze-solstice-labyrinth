import { createSeededRng } from './maze-generator.js';

export const TEX_SIZE = 128;

export const WING_THEMES = [
  {
    id: 1,
    name: 'Sunlit Atrium',
    fogRgb: [228, 198, 138],
    fogDist: 10.5,
    skyTop: [188, 224, 244],
    skyHorizon: [248, 226, 174],
    beamColor: 'rgba(255, 232, 165, 0.16)',
    moteColor: 'rgba(255, 244, 196, 0.72)',
    stoneBase: '#d4b57c',
    stoneLight: '#ecd3a2',
    stoneDark: '#9e7d47',
    mortar: '#6e542e',
    trimAccent: '#e7b854',
    floorA: '#d9be8b',
    floorB: '#c3a46e',
    ceilBase: '#9e8458',
    ceilCoffer: '#e6d8b5',
  },
  {
    id: 2,
    name: 'Tidewater Cloister',
    fogRgb: [28, 48, 58],
    fogDist: 9.2,
    skyTop: [14, 28, 42],
    skyHorizon: [40, 74, 86],
    beamColor: 'rgba(130, 210, 235, 0.11)',
    moteColor: 'rgba(162, 238, 250, 0.58)',
    stoneBase: '#45616a',
    stoneLight: '#688994',
    stoneDark: '#2a3d45',
    mortar: '#1a272d',
    trimAccent: '#63b4a8',
    floorA: '#31464f',
    floorB: '#263840',
    ceilBase: '#203138',
    ceilCoffer: '#38545f',
  },
  {
    id: 3,
    name: 'Obsidian Orrery',
    fogRgb: [22, 15, 24],
    fogDist: 8.6,
    skyTop: [10, 8, 16],
    skyHorizon: [44, 24, 28],
    beamColor: 'rgba(255, 166, 72, 0.11)',
    moteColor: 'rgba(255, 198, 102, 0.65)',
    stoneBase: '#2b2530',
    stoneLight: '#433a4a',
    stoneDark: '#17131a',
    mortar: '#0d0a10',
    trimAccent: '#f29b38',
    floorA: '#231e28',
    floorB: '#18141c',
    ceilBase: '#131018',
    ceilCoffer: '#2c2230',
  },
];

const textureCache = new Map();

function makeCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  return canvas;
}

function addSurfaceGrain(ctx, seed, intensity = 12) {
  const img = ctx.getImageData(0, 0, TEX_SIZE, TEX_SIZE);
  const data = img.data;
  const rng = createSeededRng(seed);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 220) continue;
    const delta = ((rng() - 0.5) * 2 * intensity) | 0;
    data[i] = Math.max(0, Math.min(255, data[i] + delta));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + delta));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + delta));
  }
  ctx.putImageData(img, 0, 0);
  return new Uint32Array(img.data.buffer);
}

function drawAshlarWall(theme, accentMedallion) {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = theme.stoneBase;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Courses of carved stone blocks.
  const rows = [0, 26, 56, 86, 112, 128];
  for (let r = 0; r < rows.length - 1; r++) {
    const y0 = rows[r];
    const h = rows[r + 1] - y0;
    const offset = (r % 2) * 32;
    for (let bx = -offset; bx < TEX_SIZE; bx += 64) {
      const w = 64;
      ctx.fillStyle = (r + (bx >> 6)) % 2 === 0 ? theme.stoneBase : theme.stoneLight;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(bx + 2, y0 + 2, w - 4, h - 4);
      ctx.globalAlpha = 1;

      // Top & left sunlit bevel.
      ctx.fillStyle = theme.stoneLight;
      ctx.fillRect(bx + 1, y0 + 1, w - 2, 2);
      ctx.fillRect(bx + 1, y0 + 1, 2, h - 2);

      // Bottom & right shadow bevel.
      ctx.fillStyle = theme.stoneDark;
      ctx.fillRect(bx + 1, y0 + h - 3, w - 2, 2);
      ctx.fillRect(bx + w - 3, y0 + 1, 2, h - 2);

      // Mortar joints.
      ctx.fillStyle = theme.mortar;
      ctx.fillRect(bx, y0, w, 2);
      ctx.fillRect(bx, y0, 2, h);
    }
  }

  // Top entablature cornice & bottom plinth molding.
  ctx.fillStyle = theme.stoneDark;
  ctx.fillRect(0, 0, TEX_SIZE, 12);
  ctx.fillStyle = theme.trimAccent;
  ctx.fillRect(0, 12, TEX_SIZE, 3);
  ctx.fillStyle = theme.stoneDark;
  ctx.fillRect(0, 114, TEX_SIZE, 14);
  ctx.fillStyle = theme.stoneLight;
  ctx.fillRect(0, 112, TEX_SIZE, 2);

  // Wing III Obsidian Orrery: subtle glowing molten-amber astronomical rune veins.
  if (theme.id === 3) {
    ctx.strokeStyle = 'rgba(246, 158, 52, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(22, 30, 84, 52);
    ctx.beginPath();
    ctx.arc(64, 56, 10, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (accentMedallion) {
    // Fluted left & right architectural pilasters.
    for (const px of [4, 110]) {
      ctx.fillStyle = theme.stoneDark;
      ctx.fillRect(px, 15, 14, 97);
      ctx.fillStyle = theme.stoneLight;
      ctx.fillRect(px + 2, 16, 3, 95);
      ctx.fillRect(px + 8, 16, 3, 95);
    }

    // Center carved relief medallion.
    const cx = 64;
    const cy = 62;
    ctx.strokeStyle = theme.trimAccent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = theme.stoneDark;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = theme.trimAccent;
    ctx.lineWidth = 2;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6);
      ctx.lineTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16);
      ctx.stroke();
    }
    ctx.fillStyle = theme.trimAccent;
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  return addSurfaceGrain(ctx, theme.id * 97 + (accentMedallion ? 19 : 3), 13);
}

function drawPrismWallTexture(theme) {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = theme.stoneDark;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.strokeStyle = theme.mortar;
  ctx.lineWidth = 2;
  for (let y = 0; y < TEX_SIZE; y += 32) {
    ctx.strokeRect(1, y + 1, TEX_SIZE - 2, 30);
  }

  // Luminous cyan crystalline fault lines indicating Prism Phase target.
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 56);
  grad.addColorStop(0, 'rgba(130, 252, 255, 0.72)');
  grad.addColorStop(0.5, 'rgba(34, 212, 240, 0.28)');
  grad.addColorStop(1, 'rgba(10, 40, 56, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  const fissures = [
    [[64, 14], [58, 38], [67, 62], [54, 92], [65, 118]],
    [[20, 42], [44, 54], [67, 62], [92, 52], [114, 66]],
    [[26, 98], [48, 80], [67, 62], [88, 86], [108, 102]],
  ];
  for (const line of fissures) {
    ctx.strokeStyle = '#18cce8';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    line.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();

    ctx.strokeStyle = '#c8fdff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    line.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
  }

  // Cyan diamond crystal core.
  ctx.fillStyle = '#d8feff';
  ctx.beginPath();
  ctx.moveTo(64, 48);
  ctx.lineTo(76, 64);
  ctx.lineTo(64, 80);
  ctx.lineTo(52, 64);
  ctx.closePath();
  ctx.fill();

  return addSurfaceGrain(ctx, theme.id * 313 + 7, 10);
}

function drawPrismOpenPortalTexture(theme) {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Outer carved jagged stone jambs leaving center transparent to see next corridor!
  ctx.fillStyle = theme.stoneDark;
  ctx.fillRect(0, 0, 18, TEX_SIZE);
  ctx.fillRect(110, 0, 18, TEX_SIZE);
  ctx.fillRect(0, 0, TEX_SIZE, 16);

  // Shimmering cyan crystal frame hugging the portal opening.
  ctx.strokeStyle = '#19d6f2';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(20, 128);
  ctx.lineTo(22, 34);
  ctx.quadraticCurveTo(64, 6, 106, 34);
  ctx.lineTo(108, 128);
  ctx.stroke();

  ctx.strokeStyle = '#d4feff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(21, 128);
  ctx.lineTo(23, 35);
  ctx.quadraticCurveTo(64, 9, 105, 35);
  ctx.lineTo(107, 128);
  ctx.stroke();

  return addSurfaceGrain(ctx, theme.id * 409, 6);
}

function drawSluiceClosedTexture(theme) {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Outer stone lintel & side piers (transparent between bronze bars).
  ctx.fillStyle = theme.stoneDark;
  ctx.fillRect(0, 0, TEX_SIZE, 18);
  ctx.fillRect(0, 0, 14, TEX_SIZE);
  ctx.fillRect(114, 0, 14, TEX_SIZE);

  // Heavy bronze portcullis bars.
  for (let x = 22; x <= 106; x += 21) {
    ctx.fillStyle = '#4b3316';
    ctx.fillRect(x - 4, 16, 8, 112);
    ctx.fillStyle = '#c89542';
    ctx.fillRect(x - 2, 16, 4, 112);
  }
  for (const y of [38, 76, 112]) {
    ctx.fillStyle = '#4b3316';
    ctx.fillRect(12, y - 4, 104, 9);
    ctx.fillStyle = '#d5a34e';
    ctx.fillRect(12, y - 2, 104, 4);
  }

  // Center lock seal crest.
  ctx.fillStyle = '#24180c';
  ctx.beginPath();
  ctx.arc(64, 66, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f2b84b';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#f2b84b';
  ctx.fillRect(61, 58, 6, 16);

  const img = ctx.getImageData(0, 0, TEX_SIZE, TEX_SIZE);
  return new Uint32Array(img.data.buffer);
}

function drawExitPortalTexture(theme) {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = theme.stoneDark;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Carved golden archway border.
  ctx.fillStyle = '#d6a447';
  ctx.beginPath();
  ctx.moveTo(12, 128);
  ctx.lineTo(12, 46);
  ctx.arc(64, 46, 52, Math.PI, 0, false);
  ctx.lineTo(116, 128);
  ctx.closePath();
  ctx.fill();

  // Radiant emerald-turquoise celestial vortex inside archway.
  const portalGrad = ctx.createRadialGradient(64, 66, 6, 64, 66, 52);
  portalGrad.addColorStop(0, '#dcfff4');
  portalGrad.addColorStop(0.32, '#2ef7b2');
  portalGrad.addColorStop(0.72, '#089e72');
  portalGrad.addColorStop(1, '#053b2c');
  ctx.fillStyle = portalGrad;
  ctx.beginPath();
  ctx.moveTo(20, 128);
  ctx.lineTo(20, 48);
  ctx.arc(64, 48, 44, Math.PI, 0, false);
  ctx.lineTo(108, 128);
  ctx.closePath();
  ctx.fill();

  // Concentric astrolabe celestial rings inside the doorway.
  ctx.strokeStyle = '#b4ffe4';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(64, 66, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ffd56a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(64, 66, 18, 0, Math.PI * 2);
  ctx.stroke();

  return addSurfaceGrain(ctx, theme.id * 617, 7);
}

function drawFloorTexture(theme) {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');

  const half = TEX_SIZE / 2;
  for (let gy = 0; gy < 2; gy++) {
    for (let gx = 0; gx < 2; gx++) {
      const px = gx * half;
      const py = gy * half;
      ctx.fillStyle = (gx + gy) % 2 === 0 ? theme.floorA : theme.floorB;
      ctx.fillRect(px, py, half, half);

      ctx.strokeStyle = theme.mortar;
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, py + 1, half - 2, half - 2);

      // Subtle inlaid brass corner dots on floor tiles.
      ctx.fillStyle = theme.trimAccent;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(px + 5, py + 5, 4, 4);
      ctx.globalAlpha = 1;
    }
  }
  return addSurfaceGrain(ctx, theme.id * 211, 9);
}

function drawCeilingTexture(theme) {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = theme.ceilBase;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Coffered architectural vault recesses.
  for (let cy = 0; cy < 2; cy++) {
    for (let cx = 0; cx < 2; cx++) {
      const x = cx * 64;
      const y = cy * 64;
      ctx.fillStyle = theme.mortar;
      ctx.fillRect(x + 6, y + 6, 52, 52);
      ctx.fillStyle = theme.ceilCoffer;
      ctx.fillRect(x + 12, y + 12, 40, 40);
      ctx.strokeStyle = theme.trimAccent;
      ctx.globalAlpha = 0.4;
      ctx.strokeRect(x + 12, y + 12, 40, 40);
      ctx.globalAlpha = 1;
    }
  }
  return addSurfaceGrain(ctx, theme.id * 503, 8);
}

/** Return cached 128x128 Uint32 texture set and atmosphere palette for Wing index (0..2). */
export function getWingTextureSet(wingIndex) {
  const theme = WING_THEMES[wingIndex] ?? WING_THEMES[0];
  if (textureCache.has(theme.id)) {
    return textureCache.get(theme.id);
  }
  const set = {
    theme,
    wallMain: drawAshlarWall(theme, false),
    wallAccent: drawAshlarWall(theme, true),
    prismWall: drawPrismWallTexture(theme),
    prismOpenFrame: drawPrismOpenPortalTexture(theme),
    sluiceClosed: drawSluiceClosedTexture(theme),
    exitPortal: drawExitPortalTexture(theme),
    floor: drawFloorTexture(theme),
    ceiling: drawCeilingTexture(theme),
  };
  textureCache.set(theme.id, set);
  return set;
}
