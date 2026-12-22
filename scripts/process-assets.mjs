import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const RAW_DIR = path.resolve('assets_raw');
const OUT_DIR = path.resolve('public/assets');

const BILLBOARD_ASSETS = [
  'player_vagabond',
  'player_astrologer',
  'player_prophet',
  'enemy_hollow',
  'enemy_rot_hound',
  'enemy_soldier',
  'enemy_omen',
  'enemy_monk',
  'enemy_wraith',
  'boss_crucible',
  'boss_scion',
  'boss_godskin',
  'boss_demigod',
  'obj_chest',
  'obj_grace',
];

const SQUARE_ASSETS = [
  { name: 'ground_tile', size: 512, quality: 85 },
  { name: 'stone_tile', size: 512, quality: 85 },
  { name: 'icon_greatsword', size: 256, quality: 88 },
  { name: 'icon_glintstone', size: 256, quality: 88 },
  { name: 'icon_discus', size: 256, quality: 88 },
  { name: 'icon_bell', size: 256, quality: 88 },
  { name: 'icon_frenzy', size: 256, quality: 88 },
  { name: 'icon_blood', size: 256, quality: 88 },
];

const WIDE_ASSETS = [
  { name: 'title_bg', width: 1280, height: 720, quality: 86 },
];

async function findInputFile(baseName) {
  const candidates = ['.png', '.jpg', '.jpeg', '.webp'];
  for (const ext of candidates) {
    const p = path.join(RAW_DIR, `${baseName}${ext}`);
    try {
      await fs.access(p);
      return p;
    } catch {
      // continue
    }
  }
  return null;
}

function colorDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * 外周4辺からのBFSフラッドフィルでクロマキーグリーン背景のみを透過化し、
 * キャラ内部の緑色を保護しつつ境界のグリーンフリンジをデスピルする。
 */
async function processBillboard(name) {
  const inputPath = await findInputFile(name);
  if (!inputPath) {
    console.warn(`[SKIP] Missing billboard raw asset: ${name}`);
    return false;
  }

  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const buf = new Uint8ClampedArray(data);
  const visited = new Uint8Array(width * height);
  const bgMask = new Uint8Array(width * height);

  // 四隅付近から背景基準色をサンプリング
  const sampleCoords = [
    [2, 2],
    [width - 3, 2],
    [2, height - 3],
    [width - 3, height - 3],
    [Math.floor(width / 2), 2],
  ];
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;
  for (const [sx, sy] of sampleCoords) {
    if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
      const idx = (sy * width + sx) * channels;
      sumR += buf[idx];
      sumG += buf[idx + 1];
      sumB += buf[idx + 2];
      count++;
    }
  }
  const refR = sumR / Math.max(1, count);
  const refG = sumG / Math.max(1, count);
  const refB = sumB / Math.max(1, count);

  const isBgGreen = (r, g, b) => {
    const greenDominance = g - Math.max(r, b);
    if (g > 110 && greenDominance > 36) return true;
    if (g > 85 && greenDominance > 28 && colorDist(r, g, b, refR, refG, refB) < 105) return true;
    if (colorDist(r, g, b, refR, refG, refB) < 62 && refG > Math.max(refR, refB) + 30) return true;
    return false;
  };

  // BFS queue (Int32Arrayで高速化)
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const pushIfBg = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const p = y * width + x;
    if (visited[p]) return;
    const idx = p * channels;
    if (isBgGreen(buf[idx], buf[idx + 1], buf[idx + 2])) {
      visited[p] = 1;
      bgMask[p] = 1;
      queue[tail++] = p;
    } else {
      visited[p] = 1;
    }
  };

  for (let x = 0; x < width; x++) {
    pushIfBg(x, 0);
    pushIfBg(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    pushIfBg(0, y);
    pushIfBg(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) pushIfBg(x - 1, y);
    if (x + 1 < width) pushIfBg(x + 1, y);
    if (y > 0) pushIfBg(x, y - 1);
    if (y + 1 < height) pushIfBg(x, y + 1);
  }

  // 内側の小さな孤立グリーンホール（腕と体の隙間など）を限定的に抜く
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (bgMask[p]) continue;
      const idx = p * channels;
      const r = buf[idx];
      const g = buf[idx + 1];
      const b = buf[idx + 2];
      // 非常に鮮やかなネオングリーンのみ孤立背景として透過
      if (g > 175 && g - Math.max(r, b) > 78 && colorDist(r, g, b, refR, refG, refB) < 95) {
        bgMask[p] = 1;
      }
    }
  }

  // 透過適用
  for (let p = 0; p < width * height; p++) {
    if (bgMask[p]) {
      buf[p * channels + 3] = 0;
    }
  }

  // 境界デスピル（1〜3px以内）& ソフトエッジ
  const distToBg = new Uint8Array(width * height).fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (bgMask[p]) {
        distToBg[p] = 0;
        continue;
      }
      let minD = 255;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          if (bgMask[ny * width + nx]) {
            const d = Math.abs(dx) + Math.abs(dy);
            if (d < minD) minD = d;
          }
        }
      }
      distToBg[p] = minD;
    }
  }

  for (let p = 0; p < width * height; p++) {
    const d = distToBg[p];
    if (d === 0 || d > 4) continue;
    const idx = p * channels;
    const r = buf[idx];
    const g = buf[idx + 1];
    const b = buf[idx + 2];
    const maxRB = Math.max(r, b);
    const spill = g - maxRB;

    if (spill > 0) {
      const strength = d <= 1 ? 1.0 : d === 2 ? 0.8 : 0.45;
      buf[idx + 1] = Math.round(g - spill * strength);
      // 縁が緑に染まっていた場合、アルファを少し柔らかく落とす
      if (d === 1 && spill > 20) {
        const alphaFactor = Math.max(0.15, 1.0 - (spill - 18) / 110);
        buf[idx + 3] = Math.round(buf[idx + 3] * alphaFactor);
      }
    }
  }

  // 非透過バウンディングボックスを算出して余白付きトリミング
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = buf[(y * width + x) * channels + 3];
      if (a > 24) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    console.warn(`[WARN] Empty cutout for ${name}`);
    return false;
  }

  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const pad = Math.round(Math.max(boxW, boxH) * 0.04);
  const cropLeft = Math.max(0, minX - pad);
  const cropTop = Math.max(0, minY - pad);
  const cropRight = Math.min(width - 1, maxX + pad);
  const cropBottom = Math.min(height - 1, maxY + Math.round(pad * 0.5));
  const cropW = cropRight - cropLeft + 1;
  const cropH = cropBottom - cropTop + 1;

  const outPath = path.join(OUT_DIR, `${name}.webp`);
  await sharp(Buffer.from(buf), { raw: { width, height, channels } })
    .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
    .resize(512, 512, { fit: 'inside', withoutEnlargement: false })
    .webp({ quality: 88, alphaQuality: 95 })
    .toFile(outPath);

  console.log(`[OK] Billboard ${name}.webp (${cropW}x${cropH} -> <=512)`);
  return true;
}

/**
 * 純黒背景の黄金樹を輝度ベースで滑らかに透過化する。
 */
async function processErdtreeBackdrop() {
  const inputPath = await findInputFile('erdtree_backdrop');
  if (!inputPath) {
    console.warn('[SKIP] Missing raw asset: erdtree_backdrop');
    return false;
  }

  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const buf = new Uint8ClampedArray(data);

  for (let i = 0; i < width * height; i++) {
    const idx = i * channels;
    const r = buf[idx];
    const g = buf[idx + 1];
    const b = buf[idx + 2];
    const lum = Math.max(r, g, b);
    // 暗い背景は透過、黄金の光は美しく残す
    const alpha = lum <= 14 ? 0 : Math.min(255, Math.round(((lum - 14) / 140) * 255));
    buf[idx + 3] = alpha;
  }

  const outPath = path.join(OUT_DIR, 'erdtree_backdrop.webp');
  await sharp(Buffer.from(buf), { raw: { width, height, channels } })
    .resize(1024, 1024, { fit: 'inside' })
    .webp({ quality: 88, alphaQuality: 92 })
    .toFile(outPath);

  console.log('[OK] Backdrop erdtree_backdrop.webp');
  return true;
}

async function processSquare(spec) {
  const inputPath = await findInputFile(spec.name);
  if (!inputPath) {
    console.warn(`[SKIP] Missing raw asset: ${spec.name}`);
    return false;
  }
  const outPath = path.join(OUT_DIR, `${spec.name}.webp`);
  await sharp(inputPath)
    .resize(spec.size, spec.size, { fit: 'cover' })
    .webp({ quality: spec.quality })
    .toFile(outPath);
  console.log(`[OK] Square ${spec.name}.webp (${spec.size}x${spec.size})`);
  return true;
}

async function processWide(spec) {
  const inputPath = await findInputFile(spec.name);
  if (!inputPath) {
    console.warn(`[SKIP] Missing raw asset: ${spec.name}`);
    return false;
  }
  const outPath = path.join(OUT_DIR, `${spec.name}.webp`);
  await sharp(inputPath)
    .resize(spec.width, spec.height, { fit: 'cover' })
    .webp({ quality: spec.quality })
    .toFile(outPath);
  console.log(`[OK] Wide ${spec.name}.webp (${spec.width}x${spec.height})`);
  return true;
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.mkdir(RAW_DIR, { recursive: true });

  let ok = 0;
  let total = 0;

  for (const name of BILLBOARD_ASSETS) {
    total++;
    if (await processBillboard(name)) ok++;
  }
  total++;
  if (await processErdtreeBackdrop()) ok++;

  for (const spec of SQUARE_ASSETS) {
    total++;
    if (await processSquare(spec)) ok++;
  }
  for (const spec of WIDE_ASSETS) {
    total++;
    if (await processWide(spec)) ok++;
  }

  console.log(`\nAsset processing finished: ${ok}/${total} generated.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
