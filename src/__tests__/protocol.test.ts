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
    sim.spawnPickup('magnet', 2.5, 1.5);
    sim.graceZone = { id: 777, x: 4, y: 0, z: -6, radius: 4.6, progress: 0.4, timeLeft: 30 };
    sim.step();

    const original = sim.getSnapshot();
    const packed = packSnapshot(original);
    const restored = unpackSnapshot(packed);

    expect(restored.tick).toBe(original.tick);
    expect(restored.phase).toBe(original.phase);
    expect(restored.players.length).toBe(2);
    expect(restored.enemies.length).toBe(original.enemies.length);
    expect(restored.props.length).toBe(original.props.length);
    expect(restored.pickups.length).toBe(original.pickups.length);
    expect(restored.graceZone?.progress).toBeCloseTo(original.graceZone!.progress, 2);

    const boss = restored.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    expect(boss?.kind).toBe('boss_demigod');
    expect(boss?.x).toBeCloseTo(original.enemies.find((e) => e.isBoss)!.x, 1);
  });
});
