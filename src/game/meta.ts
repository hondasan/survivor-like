import {
  META_UPGRADES,
  createEmptyMetaLevels,
  getMetaUpgradeCost,
} from './content';
import type { MetaProgress, MetaUpgradeId } from './types';

const STORAGE_KEY = 'ashen_survivor_meta_v1';

const memoryStore = new Map<string, string>();

function readRaw(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {
    // fallback
  }
  return memoryStore.get(key) ?? null;
}

function writeRaw(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      return;
    }
  } catch {
    // fallback
  }
  memoryStore.set(key, value);
}

export function createDefaultMetaProgress(): MetaProgress {
  return {
    runes: 0,
    upgrades: createEmptyMetaLevels(),
    stats: {
      runs: 0,
      clears: 0,
      totalKills: 0,
      bestTimeSec: 0,
    },
  };
}

export function loadMetaProgress(): MetaProgress {
  const raw = readRaw(STORAGE_KEY);
  if (!raw) return createDefaultMetaProgress();
  try {
    const parsed = JSON.parse(raw) as Partial<MetaProgress>;
    const defaults = createDefaultMetaProgress();
    const upgrades = { ...defaults.upgrades };
    if (parsed.upgrades) {
      for (const def of META_UPGRADES) {
        const val = parsed.upgrades[def.id];
        if (typeof val === 'number' && Number.isFinite(val)) {
          upgrades[def.id] = Math.max(0, Math.min(def.maxLevel, Math.floor(val)));
        }
      }
    }
    return {
      runes: typeof parsed.runes === 'number' && parsed.runes >= 0 ? Math.floor(parsed.runes) : 0,
      upgrades,
      stats: {
        runs: parsed.stats?.runs ?? 0,
        clears: parsed.stats?.clears ?? 0,
        totalKills: parsed.stats?.totalKills ?? 0,
        bestTimeSec: parsed.stats?.bestTimeSec ?? 0,
      },
    };
  } catch {
    return createDefaultMetaProgress();
  }
}

export function saveMetaProgress(meta: MetaProgress): void {
  writeRaw(STORAGE_KEY, JSON.stringify(meta));
}

export function buyMetaUpgrade(meta: MetaProgress, id: MetaUpgradeId): MetaProgress {
  const def = META_UPGRADES.find((u) => u.id === id);
  if (!def) return meta;
  const current = meta.upgrades[id] ?? 0;
  if (current >= def.maxLevel) return meta;
  const cost = getMetaUpgradeCost(def, current);
  if (meta.runes < cost) return meta;

  const updated: MetaProgress = {
    ...meta,
    runes: meta.runes - cost,
    upgrades: {
      ...meta.upgrades,
      [id]: current + 1,
    },
  };
  saveMetaProgress(updated);
  return updated;
}

export function resetMetaUpgrades(meta: MetaProgress): MetaProgress {
  let refund = 0;
  for (const def of META_UPGRADES) {
    const lv = meta.upgrades[def.id] ?? 0;
    for (let i = 0; i < lv; i++) {
      refund += getMetaUpgradeCost(def, i);
    }
  }
  const updated: MetaProgress = {
    ...meta,
    runes: meta.runes + refund,
    upgrades: createEmptyMetaLevels(),
  };
  saveMetaProgress(updated);
  return updated;
}

export function recordRunResult(
  meta: MetaProgress,
  earnedRunes: number,
  kills: number,
  elapsedSec: number,
  cleared: boolean
): MetaProgress {
  const updated: MetaProgress = {
    ...meta,
    runes: meta.runes + Math.max(0, Math.floor(earnedRunes)),
    stats: {
      runs: meta.stats.runs + 1,
      clears: meta.stats.clears + (cleared ? 1 : 0),
      totalKills: meta.stats.totalKills + Math.max(0, Math.floor(kills)),
      bestTimeSec: Math.max(meta.stats.bestTimeSec, Math.floor(elapsedSec)),
    },
  };
  saveMetaProgress(updated);
  return updated;
}
