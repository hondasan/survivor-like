import { describe, expect, it } from 'vitest';
import { FINAL_BOSS_TIME_SEC, WEAPONS } from '../game/content';
import { GameSimulation } from '../game/simulation';
import { FIELD_RADIUS, WORLD_OBSTACLES, resolveObstacleCollision } from '../game/terrain';

describe('GameSimulation', () => {
  it('WASD入力で移動し、障害物や境界でクランプされる', () => {
    const sim = new GameSimulation([{ id: 'p1', name: 'Tarnished', classId: 'vagabond' }]);
    const p = sim.players[0];
    const startZ = p.z;
    sim.setInput('p1', { moveX: 0, moveZ: -1, yaw: 0 });
    for (let i = 0; i < 30; i++) sim.step();
    expect(p.z).toBeLessThan(startZ);

    const out = resolveObstacleCollision(500, 0, 0.65);
    expect(Math.hypot(out.x, out.z)).toBeLessThanOrEqual(FIELD_RADIUS);

    const obs = WORLD_OBSTACLES[0];
    const pushed = resolveObstacleCollision(obs.x, obs.z, 0.65);
    expect(Math.hypot(pushed.x - obs.x, pushed.z - obs.z)).toBeGreaterThanOrEqual(obs.radius + 0.64);
  });

  it('ルーン共有で同時レベルアップ一時停止し、2人とも選択すると再開する', () => {
    const sim = new GameSimulation([
      { id: 'p1', name: 'Host', classId: 'vagabond' },
      { id: 'p2', name: 'Guest', classId: 'astrologer' },
    ]);
    sim.addTeamXp(sim.nextLevelXp);
    expect(sim.phase).toBe('level_up');
    expect(sim.teamLevel).toBe(2);
    expect(sim.players[0].pendingChoices?.length).toBe(3);
    expect(sim.players[1].pendingChoices?.length).toBe(3);

    sim.pickUpgrade('p1', 0);
    expect(sim.phase).toBe('level_up');

    sim.pickUpgrade('p2', 0);
    expect(sim.phase).toBe('playing');
  });

  it('武器Lv5と対応タリスマン所持で宝箱を開けると武器進化する', () => {
    const sim = new GameSimulation([{ id: 'p1', name: 'Hero', classId: 'vagabond' }]);
    const p = sim.players[0];
    p.weapons[0].level = WEAPONS.greatsword.maxLevel;
    p.talismans.push({ id: WEAPONS.greatsword.pairTalisman, level: 1 });

    sim.openChest(p);
    expect(p.weapons[0].evolved).toBe(true);
    const events = sim.drainEvents();
    expect(events.some((e) => e.type === 'chest_opened' && e.evolved === true)).toBe(true);
  });

  it('Co-opで片方ダウン時に相方が近づくと高速蘇生し、全員ダウンで敗北になる', () => {
    const sim = new GameSimulation([
      { id: 'p1', name: 'Host', classId: 'vagabond' },
      { id: 'p2', name: 'Guest', classId: 'prophet' },
    ]);
    const [p1, p2] = sim.players;
    p2.x = p1.x + 2.0;
    p2.z = p1.z;
    p1.invulnTimer = 0;
    sim.damagePlayer(p1, 9999);
    expect(p1.downed).toBe(true);
    expect(sim.phase).toBe('playing');

    // 相方が近くにいると約5秒で蘇生完了（通常20秒の4倍速）
    for (let i = 0; i < 60 * 6; i++) {
      sim.step();
      if (!p1.downed) break;
    }
    expect(p1.downed).toBe(false);
    expect(p1.hp).toBeGreaterThan(0);

    // 全員ダウンでdefeat
    p1.invulnTimer = 0;
    p2.invulnTimer = 0;
    sim.damagePlayer(p1, 9999);
    sim.damagePlayer(p2, 9999);
    sim.step();
    expect(sim.phase).toBe('defeat');
  });

  it('10分経過で大ボスが出現し、撃破でvictoryになる', () => {
    const sim = new GameSimulation([{ id: 'p1', name: 'Hero', classId: 'vagabond' }]);
    sim.elapsed = FINAL_BOSS_TIME_SEC;
    sim.step();

    const boss = sim.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    expect(sim.getSnapshot().bossName).toContain('黄金樹');

    if (boss) {
      sim.damageEnemy(boss, boss.maxHp + 100, sim.players[0], true);
    }
    sim.step();
    expect(sim.phase).toBe('victory');
  });

  it('オート攻撃発動時にplayerIdとweaponId付きのattackイベントが発火する', () => {
    const sim = new GameSimulation([{ id: 'p1', name: 'Hero', classId: 'vagabond' }]);
    for (let i = 0; i < 30; i++) {
      sim.step();
    }
    const events = sim.drainEvents();
    const atk = events.find((e) => e.type === 'attack');
    expect(atk).toBeDefined();
    expect(atk?.playerId).toBe('p1');
    expect(atk?.weaponId).toBe('greatsword');
  });

  it('大剣は逃げ方向と逆でも最寄り敵を自動照準して命中させる', () => {
    const sim = new GameSimulation([{ id: 'p1', name: 'Hero', classId: 'vagabond' }]);
    const p = sim.players[0];
    p.facingX = 0;
    p.facingZ = -1; // 北向き
    // 背後の南側(+Z)に敵を配置
    const enemy = sim.spawnEnemy('hollow', p.x, p.z + 3.2, 1.0);
    const startHp = enemy.hp;
    for (let i = 0; i < 30; i++) sim.step();
    expect(enemy.hp).toBeLessThan(startHp);
  });

  it('壺破壊→ピックアップ取得（マグネット全吸引・フィーバー）とコンボが機能する', () => {
    const sim = new GameSimulation([{ id: 'p1', name: 'Hero', classId: 'vagabond' }]);
    const p = sim.players[0];
    const pot = sim.spawnPot(p.x + 1.0, p.z);
    expect(pot).toBeDefined();
    sim.hitPropsInRadius(p.x + 1.0, p.z, 2.0);
    expect(sim.pickups.length).toBeGreaterThanOrEqual(1);

    // 遠くのルーンをマグネット取得で吸引状態にする
    sim.gems.push({ id: 9999, x: p.x + 40, y: 0, z: p.z, value: 10, tier: 0 });
    sim.applyPickup({ id: 1, kind: 'magnet', x: p.x, y: 0, z: p.z, life: 10 }, p);
    expect(sim.gems.every((g) => g.magnetized === true)).toBe(true);

    // フィーバー付与で攻撃速度2倍状態
    sim.applyPickup({ id: 2, kind: 'fever', x: p.x, y: 0, z: p.z, life: 10 }, p);
    expect(p.feverTimer).toBeGreaterThan(7);

    // 撃破でコンボが増える
    const e = sim.spawnEnemy('hollow', p.x + 10, p.z, 1.0);
    sim.damageEnemy(e, 999, p, true);
    sim.step();
    expect(sim.comboCount).toBeGreaterThanOrEqual(1);
  });

  it('黄金スカラベがプレイヤーから逃走し、祝福の陣は5秒滞在で制圧完了する', () => {
    const sim = new GameSimulation([{ id: 'p1', name: 'Hero', classId: 'vagabond' }]);
    const p = sim.players[0];
    const scarab = sim.spawnEnemy('gold_scarab', p.x + 5, p.z, 1.0);
    const startDist = Math.hypot(scarab.x - p.x, scarab.z - p.z);
    for (let i = 0; i < 40; i++) sim.step();
    const endDist = Math.hypot(scarab.x - p.x, scarab.z - p.z);
    expect(endDist).toBeGreaterThan(startDist);

    // 祝福の陣制圧テスト（中心をプレイヤーに置くので同ティックで即宝箱取得＋フィーバー付与）
    sim.drainEvents();
    sim.graceZone = { id: 888, x: p.x, y: p.y, z: p.z, radius: 5, progress: 0, timeLeft: 30 };
    for (let i = 0; i < 60 * 6; i++) {
      sim.step();
      if (!sim.graceZone) break;
    }
    expect(sim.graceZone).toBeNull();
    expect(p.feverTimer).toBeGreaterThan(7);
    const gEvents = sim.drainEvents();
    expect(gEvents.some((e) => e.type === 'grace_complete')).toBe(true);
    expect(sim.chests.length >= 1 || gEvents.some((e) => e.type === 'chest_opened')).toBe(true);
  });
});
