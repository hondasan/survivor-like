import { describe, expect, it } from 'vitest';
import { GameSimulation } from '../game/simulation';
import { packSnapshot, unpackSnapshot } from '../net/protocol';

describe('P2P Protocol', () => {
  it('スナップショットを圧縮・復元して一致する', () => {
    const sim = new GameSimulation([
      { id: 'p1', name: 'Host', classId: 'vagabond' },
      { id: 'p2', name: 'Guest', classId: 'astrologer' },
    ]);
    sim.spawnEnemy('hollow', 5.4, -3.2, 1.0);
    sim.spawnEnemy('boss_demigod', -10.5, 8.7, 1.0);
    sim.step();

    const original = sim.getSnapshot();
    const packed = packSnapshot(original);
    const restored = unpackSnapshot(packed);

    expect(restored.tick).toBe(original.tick);
    expect(restored.phase).toBe(original.phase);
    expect(restored.players.length).toBe(2);
    expect(restored.enemies.length).toBe(original.enemies.length);

    const boss = restored.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    expect(boss?.kind).toBe('boss_demigod');
    expect(boss?.x).toBeCloseTo(original.enemies.find((e) => e.isBoss)!.x, 1);
  });
});
