import type { WorldObstacle } from './types';

export const FIELD_RADIUS = 88;
export const TERRAIN_SIZE = 200;

/**
 * シミュレーションと3Dメッシュが共有する決定論的ハイトマップ。
 * 中央付近（半径14m）はほぼ平坦にして視認性と初期戦闘の快適さを確保し、
 * 外周にかけて緩やかな丘陵を作る。
 */
export function getTerrainHeight(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const centerBlend = Math.min(1, Math.max(0, (dist - 10) / 20));
  const wave =
    Math.sin(x * 0.045) * Math.cos(z * 0.042) * 1.15 +
    Math.sin((x + z) * 0.028) * 0.75 +
    Math.cos((x - z) * 0.075) * 0.25;
  const rimRise = Math.max(0, (dist - 68) / 24);
  return wave * centerBlend + rimRise * rimRise * 1.4;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generateObstacles(): WorldObstacle[] {
  const rng = createSeededRandom(20261222);
  const list: WorldObstacle[] = [];

  // 中央から少し北に寄った祝福の祭壇
  list.push({
    id: 0,
    x: 0,
    z: -9,
    radius: 1.5,
    height: 1.4,
    kind: 'grace_altar',
    rotation: 0,
  });

  // 黄金樹へ向かう参道風の対になった石柱
  const avenueZ = [-22, -38, -56, -72];
  for (const z of avenueZ) {
    for (const side of [-1, 1]) {
      list.push({
        id: list.length,
        x: side * 8.5,
        z,
        radius: 1.35,
        height: 4.5 + rng() * 3.8,
        kind: 'pillar',
        rotation: rng() * Math.PI * 2,
      });
    }
  }

  // 外周荒野に点在する崩れた廃墟の柱・壁
  let attempts = 0;
  while (list.length < 28 && attempts < 300) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const dist = 18 + rng() * 58;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const rRoll = rng();
    const kind: WorldObstacle['kind'] =
      rRoll < 0.52 ? 'pillar' : rRoll < 0.8 ? 'ruin_wall' : 'broken_arch';
    const radius = kind === 'pillar' ? 1.3 + rng() * 0.5 : kind === 'ruin_wall' ? 2.1 : 2.0;

    let overlap = false;
    for (const existing of list) {
      if (Math.hypot(x - existing.x, z - existing.z) < radius + existing.radius + 7.5) {
        overlap = true;
        break;
      }
    }
    if (overlap) continue;

    list.push({
      id: list.length,
      x,
      z,
      radius,
      height: kind === 'pillar' ? 3.2 + rng() * 4.5 : kind === 'ruin_wall' ? 2.8 + rng() * 2.0 : 5.2,
      kind,
      rotation: rng() * Math.PI * 2,
    });
  }

  return list;
}

export const WORLD_OBSTACLES: readonly WorldObstacle[] = generateObstacles();

/**
 * 円形境界と障害物に対する衝突解決。
 */
export function resolveObstacleCollision(
  x: number,
  z: number,
  entityRadius: number
): { x: number; z: number } {
  let nx = x;
  let nz = z;

  for (const obs of WORLD_OBSTACLES) {
    const minDist = obs.radius + entityRadius;
    const dx = nx - obs.x;
    const dz = nz - obs.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDist * minDist) {
      const d = Math.sqrt(dSq);
      if (d > 0.0001) {
        const push = minDist - d;
        nx += (dx / d) * push;
        nz += (dz / d) * push;
      } else {
        nx += minDist;
      }
    }
  }

  const maxR = FIELD_RADIUS - entityRadius;
  const distFromCenter = Math.hypot(nx, nz);
  if (distFromCenter > maxR) {
    const scale = maxR / distFromCenter;
    nx *= scale;
    nz *= scale;
  }

  return { x: nx, z: nz };
}
