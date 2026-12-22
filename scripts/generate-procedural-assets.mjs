import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const OUT_DIR = path.resolve('public/assets');

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

async function generateGroundTile() {
  const size = 512;
  const rng = seededRandom(101);
  const shapes = [];
  // 荒野の暗い苔むした土ベース
  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 8 + rng() * 34;
    const roll = rng();
    const col =
      roll < 0.35
        ? 'rgba(42,46,33,0.45)'
        : roll < 0.7
          ? 'rgba(58,52,40,0.42)'
          : 'rgba(26,28,22,0.55)';
    shapes.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${col}" />`);
  }
  // 古代石畳の破片
  for (let i = 0; i < 60; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 18 + rng() * 36;
    const h = 14 + rng() * 28;
    const rot = (rng() - 0.5) * 40;
    const lum = 54 + Math.floor(rng() * 26);
    shapes.push(
      `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3" transform="rotate(${rot.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="rgba(${lum},${lum - 3},${lum - 10},0.48)" stroke="rgba(18,16,13,0.45)" stroke-width="1.5"/>`
    );
  }
  // 細かい草の筋と灰
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 4 + rng() * 10;
    const ang = rng() * Math.PI * 2;
    const col = rng() < 0.7 ? 'rgba(68,74,48,0.45)' : 'rgba(130,115,82,0.22)';
    shapes.push(
      `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + Math.cos(ang) * len).toFixed(1)}" y2="${(y + Math.sin(ang) * len).toFixed(1)}" stroke="${col}" stroke-width="1.3"/>`
    );
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <rect width="${size}" height="${size}" fill="#2b2c23"/>
    ${shapes.join('')}
  </svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 86 }).toFile(path.join(OUT_DIR, 'ground_tile.webp'));
  console.log('[OK] Procedural ground_tile.webp');
}

async function generateStoneTile() {
  const size = 512;
  const rng = seededRandom(202);
  const shapes = [];
  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = r % 2 === 0 ? 0 : -44;
    while (x < size) {
      const w = 78 + rng() * 54;
      const shade = 78 + Math.floor(rng() * 34);
      const warm = Math.floor(rng() * 10);
      shapes.push(
        `<rect x="${x.toFixed(1)}" y="${(r * rowH + 2).toFixed(1)}" width="${(w - 4).toFixed(1)}" height="${(rowH - 4).toFixed(1)}" rx="2" fill="rgb(${shade + warm},${shade + 2},${shade - 6})" stroke="#26231e" stroke-width="3"/>`
      );
      // 苔・風化斑点
      if (rng() < 0.55) {
        shapes.push(
          `<ellipse cx="${(x + w * rng()).toFixed(1)}" cy="${(r * rowH + rowH * rng()).toFixed(1)}" rx="${(8 + rng() * 18).toFixed(1)}" ry="${(4 + rng() * 8).toFixed(1)}" fill="rgba(54,62,40,0.38)"/>`
        );
      }
      x += w;
    }
  }
  // ひび割れ
  for (let i = 0; i < 45; i++) {
    const x1 = rng() * size;
    const y1 = rng() * size;
    const x2 = x1 + (rng() - 0.5) * 60;
    const y2 = y1 + (rng() - 0.5) * 60;
    shapes.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(22,20,16,0.45)" stroke-width="1.2"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <rect width="${size}" height="${size}" fill="#312e29"/>
    ${shapes.join('')}
  </svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 86 }).toFile(path.join(OUT_DIR, 'stone_tile.webp'));
  console.log('[OK] Procedural stone_tile.webp');
}

async function generateErdtreeBackdrop() {
  const size = 1024;
  const rng = seededRandom(303);
  const branches = [];
  // 幹から広がる黄金の枝葉と光の粒子
  for (let i = 0; i < 180; i++) {
    const angle = -Math.PI * 0.92 + rng() * Math.PI * 0.84;
    const len = 140 + rng() * 290;
    const x2 = 512 + Math.cos(angle) * len * 1.15;
    const y2 = 430 + Math.sin(angle) * len * 0.92;
    const op = 0.16 + rng() * 0.34;
    const w = 3 + rng() * 11;
    branches.push(
      `<path d="M512 520 Q ${((512 + x2) / 2 + (rng() - 0.5) * 60).toFixed(1)} ${((520 + y2) / 2).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="rgba(255,216,120,${op.toFixed(2)})" stroke-width="${w.toFixed(1)}" fill="none" stroke-linecap="round"/>`
    );
  }
  const sparks = [];
  for (let i = 0; i < 320; i++) {
    const a = rng() * Math.PI * 2;
    const rad = rng() * 340;
    const cx = 512 + Math.cos(a) * rad * 1.08;
    const cy = 370 + Math.sin(a) * rad * 0.78;
    const r = 1.5 + rng() * 5.2;
    sparks.push(
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="rgba(255,232,160,${(0.2 + rng() * 0.6).toFixed(2)})"/>`
    );
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs>
      <radialGradient id="halo" cx="50%" cy="40%" r="48%">
        <stop offset="0%" stop-color="#fff4c4" stop-opacity="0.95"/>
        <stop offset="28%" stop-color="#f2c45e" stop-opacity="0.72"/>
        <stop offset="62%" stop-color="#b8842a" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="trunk" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#c99335" stop-opacity="0.4"/>
        <stop offset="50%" stop-color="#fff5c8" stop-opacity="0.98"/>
        <stop offset="100%" stop-color="#c99335" stop-opacity="0.4"/>
      </linearGradient>
    </defs>
    <circle cx="512" cy="400" r="460" fill="url(#halo)"/>
    <ellipse cx="512" cy="340" rx="340" ry="240" fill="rgba(248,200,90,0.28)"/>
    ${branches.join('')}
    <path d="M460 1000 C468 820, 480 650, 486 450 C492 310, 532 310, 538 450 C544 650, 556 820, 568 1000 Z" fill="url(#trunk)"/>
    <path d="M360 1000 Q455 900 475 760 L545 760 Q570 900 675 1000 Z" fill="rgba(235,180,75,0.45)"/>
    ${sparks.join('')}
  </svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 90, alphaQuality: 92 }).toFile(path.join(OUT_DIR, 'erdtree_backdrop.webp'));
  console.log('[OK] Procedural erdtree_backdrop.webp');
}

async function generateTitleBg() {
  const w = 1280;
  const h = 720;
  const rng = seededRandom(404);
  const sparks = [];
  for (let i = 0; i < 180; i++) {
    sparks.push(
      `<circle cx="${(rng() * w).toFixed(1)}" cy="${(rng() * h).toFixed(1)}" r="${(1 + rng() * 2.8).toFixed(1)}" fill="rgba(245,212,126,${(0.15 + rng() * 0.5).toFixed(2)})"/>`
    );
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs>
      <linearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#0d1117"/>
        <stop offset="48%" stop-color="#1e1c16"/>
        <stop offset="74%" stop-color="#3c2f1a"/>
        <stop offset="100%" stop-color="#0a0907"/>
      </linearGradient>
      <radialGradient id="treeGlow" cx="50%" cy="38%" r="42%">
        <stop offset="0%" stop-color="#ffe7a0" stop-opacity="0.72"/>
        <stop offset="35%" stop-color="#d49e3a" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#000" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    <circle cx="640" cy="270" r="460" fill="url(#treeGlow)"/>
    <!-- 遠景の黄金樹シルエット -->
    <ellipse cx="640" cy="220" rx="220" ry="150" fill="rgba(245,200,90,0.38)"/>
    <path d="M608 560 C618 440 622 330 628 240 L652 240 C658 330 662 440 676 560 Z" fill="#f7d988" opacity="0.88"/>
    <!-- 遠景の山脈と廃墟 -->
    <path d="M0 540 L180 460 L360 500 L520 470 L640 505 L800 455 L980 495 L1140 450 L1280 510 L1280 720 L0 720 Z" fill="#181612"/>
    <rect x="210" y="385" width="38" height="170" fill="#12100d"/>
    <rect x="262" y="425" width="26" height="130" fill="#12100d"/>
    <rect x="970" y="395" width="44" height="160" fill="#12100d"/>
    <rect x="1032" y="440" width="28" height="115" fill="#12100d"/>
    <path d="M0 590 Q320 530 640 570 Q960 610 1280 560 L1280 720 L0 720 Z" fill="#0e0d0b"/>
    ${sparks.join('')}
  </svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 86 }).toFile(path.join(OUT_DIR, 'title_bg.webp'));
  console.log('[OK] Procedural title_bg.webp');
}

async function generateChestAndGrace() {
  const chestSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="384" viewBox="0 0 384 384">
    <defs>
      <radialGradient id="g" cx="50%" cy="46%" r="48%">
        <stop offset="0%" stop-color="#ffe899" stop-opacity="0.95"/>
        <stop offset="48%" stop-color="#d49b36" stop-opacity="0.35"/>
        <stop offset="100%" stop-color="#000" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="192" cy="180" r="165" fill="url(#g)"/>
    <path d="M84 180 L300 180 L292 292 L92 292 Z" fill="#3a2a1a" stroke="#c8a96e" stroke-width="8"/>
    <path d="M84 180 Q192 108 300 180 Z" fill="#4f3923" stroke="#e3c078" stroke-width="8"/>
    <rect x="88" y="176" width="208" height="20" fill="#ffe082" opacity="0.85"/>
    <rect x="176" y="168" width="32" height="58" rx="4" fill="#c8a96e" stroke="#2d2112" stroke-width="4"/>
    <circle cx="192" cy="197" r="7" fill="#2d2112"/>
    <rect x="116" y="182" width="14" height="108" fill="#a88446"/>
    <rect x="254" y="182" width="14" height="108" fill="#a88446"/>
  </svg>`;
  await sharp(Buffer.from(chestSvg)).webp({ quality: 90, alphaQuality: 95 }).toFile(path.join(OUT_DIR, 'obj_chest.webp'));

  const graceSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="384" viewBox="0 0 384 384">
    <defs>
      <radialGradient id="gg" cx="50%" cy="42%" r="48%">
        <stop offset="0%" stop-color="#fff7cc" stop-opacity="1"/>
        <stop offset="30%" stop-color="#f5c962" stop-opacity="0.72"/>
        <stop offset="68%" stop-color="#b8842a" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="#000" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="192" cy="164" r="168" fill="url(#gg)"/>
    <path d="M132 340 L164 252 L220 252 L252 340 Z" fill="#3b362e" stroke="#6f634c" stroke-width="5"/>
    <path d="M192 260 C165 210 158 148 192 64 C226 148 219 210 192 260 Z" fill="#ffe699"/>
    <path d="M192 238 C176 202 174 156 192 104 C210 156 208 202 192 238 Z" fill="#fffdf0"/>
    <ellipse cx="192" cy="164" rx="58" ry="12" fill="none" stroke="#ffe7a0" stroke-width="4" opacity="0.78"/>
  </svg>`;
  await sharp(Buffer.from(graceSvg)).webp({ quality: 90, alphaQuality: 95 }).toFile(path.join(OUT_DIR, 'obj_grace.webp'));

  const potSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="384" viewBox="0 0 384 384">
    <defs>
      <radialGradient id="pg" cx="50%" cy="54%" r="46%">
        <stop offset="0%" stop-color="#ffe899" stop-opacity="0.72"/>
        <stop offset="50%" stop-color="#c89336" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#000" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="192" cy="206" r="158" fill="url(#pg)"/>
    <ellipse cx="192" cy="222" rx="94" ry="104" fill="#5e4b38" stroke="#2c2116" stroke-width="7"/>
    <ellipse cx="192" cy="218" rx="82" ry="88" fill="#735b43" opacity="0.65"/>
    <rect x="132" y="96" width="120" height="38" rx="10" fill="#4f3e2d" stroke="#c8a96e" stroke-width="5"/>
    <ellipse cx="192" cy="96" rx="64" ry="16" fill="#2c2116" stroke="#e0c27d" stroke-width="4"/>
    <path d="M138 176 L168 206 L154 248 L178 286" fill="none" stroke="#ffeb99" stroke-width="5" stroke-linecap="round"/>
    <path d="M238 168 L216 208 L244 242" fill="none" stroke="#ffd86e" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="192" cy="218" rx="92" ry="14" fill="none" stroke="#b89652" stroke-width="4" opacity="0.8"/>
  </svg>`;
  await sharp(Buffer.from(potSvg)).webp({ quality: 90, alphaQuality: 95 }).toFile(path.join(OUT_DIR, 'obj_pot.webp'));

  const scarabSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="384" viewBox="0 0 384 384">
    <defs>
      <radialGradient id="sg" cx="50%" cy="48%" r="48%">
        <stop offset="0%" stop-color="#fff4b8" stop-opacity="0.9"/>
        <stop offset="42%" stop-color="#f0b842" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#000" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="192" cy="192" r="168" fill="url(#sg)"/>
    <!-- 脚 -->
    <path d="M110 176 L62 152 M106 210 L56 212 M116 244 L72 276 M274 176 L322 152 M278 210 L328 212 M268 244 L312 276" stroke="#805e20" stroke-width="10" stroke-linecap="round"/>
    <!-- 黄金の球体 -->
    <circle cx="192" cy="192" r="78" fill="#d9a43b" stroke="#fff0b0" stroke-width="6"/>
    <ellipse cx="192" cy="184" rx="58" ry="64" fill="#f5cc66" opacity="0.82"/>
    <path d="M192 114 L192 270" stroke="#7d5816" stroke-width="5"/>
    <circle cx="164" cy="158" r="16" fill="#fffbe0" opacity="0.78"/>
    <!-- 甲虫の頭部 -->
    <ellipse cx="192" cy="272" rx="34" ry="26" fill="#4f3915" stroke="#e5c068" stroke-width="4"/>
    <path d="M168 292 L152 322 M216 292 L232 322" stroke="#e5c068" stroke-width="7" stroke-linecap="round"/>
  </svg>`;
  await sharp(Buffer.from(scarabSvg)).webp({ quality: 90, alphaQuality: 95 }).toFile(path.join(OUT_DIR, 'enemy_scarab.webp'));

  console.log('[OK] Procedural obj_chest.webp, obj_grace.webp, obj_pot.webp & enemy_scarab.webp');
}

async function generateWeaponIcons() {
  const icons = {
    icon_greatsword: {
      bg: '#1c1813',
      glow: 'rgba(220,190,120,0.32)',
      art: `<path d="M188 46 L208 66 L104 170 L84 150 Z" fill="#d8d2c5" stroke="#5d574c" stroke-width="4"/>
            <path d="M74 134 L120 180 L108 192 L62 146 Z" fill="#c8a96e" stroke="#47381f" stroke-width="3"/>
            <path d="M88 166 L54 200 L44 190 L78 156 Z" fill="#5e4326"/>
            <circle cx="48" cy="196" r="8" fill="#c8a96e"/>`,
    },
    icon_glintstone: {
      bg: '#101822',
      glow: 'rgba(90,210,255,0.4)',
      art: `<path d="M64 208 L168 92" stroke="#6c5233" stroke-width="11" stroke-linecap="round"/>
            <polygon points="178,44 204,78 182,114 154,84" fill="#74e8ff" stroke="#d8fbff" stroke-width="4"/>
            <circle cx="178" cy="78" r="20" fill="#a8f5ff" opacity="0.45"/>`,
    },
    icon_discus: {
      bg: '#1f190e',
      glow: 'rgba(245,205,98,0.45)',
      art: `<circle cx="128" cy="128" r="68" fill="none" stroke="#f2c866" stroke-width="14"/>
            <circle cx="128" cy="128" r="46" fill="none" stroke="#fff0b5" stroke-width="5"/>
            <path d="M128 38 L128 218 M38 128 L218 128" stroke="#f2c866" stroke-width="4" opacity="0.7"/>`,
    },
    icon_bell: {
      bg: '#14171f',
      glow: 'rgba(180,210,245,0.36)',
      art: `<circle cx="128" cy="64" r="14" fill="none" stroke="#cbd8e8" stroke-width="8"/>
            <path d="M78 176 C84 114 96 80 128 80 C160 80 172 114 178 176 Z" fill="#8e9eb0" stroke="#e4eef8" stroke-width="5"/>
            <rect x="66" y="172" width="124" height="16" rx="6" fill="#c8a96e"/>
            <circle cx="128" cy="196" r="10" fill="#dce8f5"/>`,
    },
    icon_frenzy: {
      bg: '#21130b',
      glow: 'rgba(255,140,42,0.52)',
      art: `<path d="M128 210 C70 185 68 118 106 72 C102 106 122 104 128 42 C152 88 186 112 174 166 C168 192 150 206 128 210 Z" fill="#ff9824" stroke="#ffe188" stroke-width="5"/>
            <path d="M128 196 C100 182 100 140 128 96 C156 140 156 182 128 196 Z" fill="#fff2a6"/>`,
    },
    icon_blood: {
      bg: '#200e10',
      glow: 'rgba(215,38,48,0.48)',
      art: `<path d="M58 198 Q128 134 202 52" fill="none" stroke="#d92b35" stroke-width="14" stroke-linecap="round"/>
            <path d="M58 198 Q128 134 202 52" fill="none" stroke="#ff949c" stroke-width="4" stroke-linecap="round"/>
            <path d="M72 156 L108 192" stroke="#c8a96e" stroke-width="8" stroke-linecap="round"/>
            <circle cx="148" cy="168" r="10" fill="#c41f29"/>
            <circle cx="176" cy="144" r="6" fill="#ff424e"/>`,
    },
  };

  for (const [name, cfg] of Object.entries(icons)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
      <defs>
        <radialGradient id="ig" cx="50%" cy="50%" r="52%">
          <stop offset="0%" stop-color="${cfg.glow}"/>
          <stop offset="100%" stop-color="${cfg.bg}"/>
        </radialGradient>
      </defs>
      <rect width="256" height="256" fill="${cfg.bg}"/>
      <rect width="256" height="256" fill="url(#ig)"/>
      ${cfg.art}
      <rect x="6" y="6" width="244" height="244" fill="none" stroke="#c8a96e" stroke-width="4" opacity="0.72"/>
    </svg>`;
    await sharp(Buffer.from(svg)).webp({ quality: 90 }).toFile(path.join(OUT_DIR, `${name}.webp`));
  }
  console.log('[OK] Procedural weapon icons (6)');
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await generateGroundTile();
  await generateStoneTile();
  await generateErdtreeBackdrop();
  await generateTitleBg();
  await generateChestAndGrace();
  await generateWeaponIcons();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
