import { describe, expect, it } from 'vitest';
import {
  buyMetaUpgrade,
  createDefaultMetaProgress,
  resetMetaUpgrades,
} from '../game/meta';
import { getMetaUpgradeCost, META_UPGRADES } from '../game/content';

describe('MetaProgress', () => {
  it('永続強化を購入して上限で止まり、リセットで全額返還される', () => {
    let meta = createDefaultMetaProgress();
    meta.runes = 5000;

    const vigor = META_UPGRADES.find((u) => u.id === 'vigor')!;
    const expectedTotal =
      getMetaUpgradeCost(vigor, 0) +
      getMetaUpgradeCost(vigor, 1) +
      getMetaUpgradeCost(vigor, 2) +
      getMetaUpgradeCost(vigor, 3) +
      getMetaUpgradeCost(vigor, 4);

    for (let i = 0; i < 6; i++) {
      meta = buyMetaUpgrade(meta, 'vigor');
    }
    expect(meta.upgrades.vigor).toBe(5);
    expect(meta.runes).toBe(5000 - expectedTotal);

    const reset = resetMetaUpgrades(meta);
    expect(reset.upgrades.vigor).toBe(0);
    expect(reset.runes).toBe(5000);
  });

  it('ルーン不足時は強化できない', () => {
    const meta = createDefaultMetaProgress();
    const after = buyMetaUpgrade(meta, 'might');
    expect(after.upgrades.might).toBe(0);
    expect(after.runes).toBe(0);
  });
});
