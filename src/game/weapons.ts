import { WEAPONS } from './content';
import { getTerrainHeight } from './terrain';
import type { EnemyState, PlayerState, WeaponSlot } from './types';
import type { GameSimulation } from './simulation';

function findNearestEnemies(
  enemies: EnemyState[],
  x: number,
  z: number,
  count: number,
  maxDist = 36
): EnemyState[] {
  const candidates: { enemy: EnemyState; distSq: number }[] = [];
  const maxDistSq = maxDist * maxDist;
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const dx = e.x - x;
    const dz = e.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= maxDistSq) {
      candidates.push({ enemy: e, distSq: dSq });
    }
  }
  candidates.sort((a, b) => a.distSq - b.distSq);
  return candidates.slice(0, count).map((c) => c.enemy);
}

function findHighestHpEnemy(
  enemies: EnemyState[],
  x: number,
  z: number,
  maxDist = 30
): EnemyState | null {
  let best: EnemyState | null = null;
  const maxDistSq = maxDist * maxDist;
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const dx = e.x - x;
    const dz = e.z - z;
    if (dx * dx + dz * dz > maxDistSq) continue;
    if (!best || e.hp > best.hp) best = e;
  }
  return best;
}

function rollDamage(baseDamage: number, player: PlayerState): { damage: number; isCrit: boolean } {
  const critChance = player.feverTimer > 0 ? 0.38 : 0.18;
  const isCrit = Math.random() < critChance;
  return {
    damage: isCrit ? baseDamage * 1.6 : baseDamage,
    isCrit,
  };
}

function fireWeapon(sim: GameSimulation, player: PlayerState, slot: WeaponSlot): void {
  const def = WEAPONS[slot.id];
  const lv = slot.level;
  const evolved = slot.evolved;
  const dmgMult = player.stats.damageMult * (1 + (lv - 1) * 0.24) * (evolved ? 1.65 : 1.0);
  const area = player.stats.areaMult * (1 + (lv - 1) * 0.08) * (evolved ? 1.32 : 1.0);
  const baseDmg = def.baseDamage * dmgMult;
  const py = getTerrainHeight(player.x, player.z) + 1.15;

  sim.emitEvent({
    type: 'attack',
    playerId: player.id,
    weaponId: slot.id,
  });

  switch (slot.id) {
    case 'greatsword': {
      // 最寄りの敵を自動照準（逃げながらでも背後の追手を確実に一閃）
      const nearest = findNearestEnemies(sim.enemies, player.x, player.z, 1, 14)[0];
      const baseAngle = nearest
        ? Math.atan2(nearest.z - player.z, nearest.x - player.x)
        : Math.atan2(player.facingZ, player.facingX);
      const radius = def.baseRadius * area;

      if (evolved) {
        // 神狩りの黒炎大剣：360度の黒炎斬撃＋黒炎DoT
        sim.spawnProjectile({
          ownerId: player.id,
          kind: 'slash_blackflame',
          x: player.x,
          y: py,
          z: player.z,
          vx: 0,
          vz: 0,
          angle: baseAngle,
          radius: radius * 1.18,
          damage: baseDmg,
          maxLife: 0.34,
          pierce: 999,
        });
        sim.emitSfx('blackflame', player.x, player.z);
        for (const e of sim.enemies) {
          if (e.hp <= 0) continue;
          const d = Math.hypot(e.x - player.x, e.z - player.z);
          if (d <= radius * 1.18 + e.radius) {
            const hit = rollDamage(baseDmg, player);
            sim.damageEnemy(e, hit.damage, player, true);
            sim.knockbackEnemy(e, player.x, player.z, 8.2);
            e.burnTimer = Math.max(e.burnTimer, 3.2);
            e.burnDps = Math.max(e.burnDps, baseDmg * 0.28);
          }
        }
        sim.hitPropsInRadius(player.x, player.z, radius * 1.18);
      } else {
        // 前方弧状斬撃（Lv4以上で前後2連撃）
        const swings = lv >= 4 ? [0, Math.PI] : [0];
        for (const offset of swings) {
          const ang = baseAngle + offset;
          const dirX = Math.cos(ang);
          const dirZ = Math.sin(ang);
          const cx = player.x + dirX * (radius * 0.52);
          const cz = player.z + dirZ * (radius * 0.52);
          sim.spawnProjectile({
            ownerId: player.id,
            kind: 'slash',
            x: cx,
            y: py,
            z: cz,
            vx: 0,
            vz: 0,
            angle: ang,
            radius: radius * 0.78,
            damage: baseDmg,
            maxLife: 0.26,
            pierce: 999,
          });
          for (const e of sim.enemies) {
            if (e.hp <= 0) continue;
            const d = Math.hypot(e.x - cx, e.z - cz);
            if (d <= radius * 0.78 + e.radius) {
              const hit = rollDamage(baseDmg, player);
              sim.damageEnemy(e, hit.damage, player, hit.isCrit);
              sim.knockbackEnemy(e, player.x, player.z, 7.4);
            }
          }
          sim.hitPropsInRadius(cx, cz, radius * 0.78);
        }
        sim.emitSfx('slash', player.x, player.z);
      }
      break;
    }

    case 'glintstone': {
      const count = evolved ? 3 + Math.min(2, Math.floor(lv / 2)) : 1 + Math.floor((lv - 1) / 2);
      const targets = findNearestEnemies(sim.enemies, player.x, player.z, count, 40);
      const fallbackAngle = Math.atan2(player.facingZ, player.facingX);
      for (let i = 0; i < count; i++) {
        let ang = fallbackAngle + (i - (count - 1) / 2) * 0.16;
        if (targets[i]) {
          ang = Math.atan2(targets[i].z - player.z, targets[i].x - player.x);
        } else if (targets[0]) {
          ang = Math.atan2(targets[0].z - player.z, targets[0].x - player.x) + (i - (count - 1) / 2) * 0.14;
        }
        const speed = evolved ? 30 : 24;
        const hit = rollDamage(baseDmg, player);
        sim.spawnProjectile({
          ownerId: player.id,
          kind: evolved ? 'azur_beam' : 'glintstone',
          x: player.x + Math.cos(ang) * 0.8,
          y: py,
          z: player.z + Math.sin(ang) * 0.8,
          vx: Math.cos(ang) * speed,
          vz: Math.sin(ang) * speed,
          angle: ang,
          radius: (evolved ? 1.15 : def.baseRadius) * Math.min(1.4, area),
          damage: hit.damage,
          maxLife: evolved ? 1.65 : 1.5,
          pierce: evolved ? 18 : 1 + Math.floor(lv / 3),
        });
      }
      sim.emitSfx(evolved ? 'azur' : 'glintstone', player.x, player.z);
      break;
    }

    case 'discus': {
      const count = evolved ? 3 : lv >= 4 ? 2 : 1;
      const nearest = findNearestEnemies(sim.enemies, player.x, player.z, 1, 34)[0];
      const baseAngle = nearest
        ? Math.atan2(nearest.z - player.z, nearest.x - player.x)
        : Math.atan2(player.facingZ, player.facingX);

      for (let i = 0; i < count; i++) {
        const ang = baseAngle + (i - (count - 1) / 2) * (evolved ? 0.42 : 0.35);
        const speed = evolved ? 17.5 : 15.5;
        const hit = rollDamage(baseDmg, player);
        sim.spawnProjectile({
          ownerId: player.id,
          kind: evolved ? 'discus_triple' : 'discus',
          x: player.x,
          y: py,
          z: player.z,
          vx: Math.cos(ang) * speed,
          vz: Math.sin(ang) * speed,
          angle: ang,
          radius: (evolved ? 1.95 : def.baseRadius) * area,
          damage: hit.damage,
          maxLife: evolved ? 2.6 : 2.1,
          pierce: 999,
          returning: false,
        });
      }
      sim.emitSfx('discus', player.x, player.z);
      break;
    }

    case 'bell': {
      const count = evolved ? 4 : Math.min(4, 1 + Math.floor((lv + 1) / 2));
      const orbitRadius = (evolved ? 4.8 : 3.9) * Math.min(1.45, area);
      const duration = evolved ? 4.0 : 2.8 + lv * 0.22;
      for (let i = 0; i < count; i++) {
        const orbAngle = (Math.PI * 2 * i) / count;
        const hit = rollDamage(baseDmg, player);
        sim.spawnProjectile({
          ownerId: player.id,
          kind: evolved ? 'tiche_orb' : 'spirit_orb',
          x: player.x + Math.cos(orbAngle) * orbitRadius,
          y: py + 0.15,
          z: player.z + Math.sin(orbAngle) * orbitRadius,
          vx: 0,
          vz: 0,
          angle: orbAngle,
          radius: (evolved ? 1.3 : def.baseRadius) * Math.min(1.4, area),
          damage: hit.damage,
          maxLife: duration,
          pierce: 999,
          orbitAngle: orbAngle,
          orbitRadius,
        });
      }
      sim.emitSfx('bell', player.x, player.z);
      break;
    }

    case 'frenzy': {
      const count = evolved ? 4 : Math.min(3, 1 + Math.floor(lv / 2));
      const targets = findNearestEnemies(sim.enemies, player.x, player.z, count, 28);
      for (let i = 0; i < count; i++) {
        const t = targets[i];
        const tx = t ? t.x : player.x + (Math.random() - 0.5) * 12;
        const tz = t ? t.z : player.z + (Math.random() - 0.5) * 12;
        const hit = rollDamage(baseDmg, player);
        sim.spawnHazard({
          kind: evolved ? 'shabriri_pillar' : 'frenzy_pillar',
          x: tx,
          y: getTerrainHeight(tx, tz),
          z: tz,
          radius: (evolved ? 4.2 : def.baseRadius) * area,
          damage: hit.damage,
          delay: 0.4 + i * 0.1,
          duration: evolved ? 1.05 : 0.65,
          ownerId: player.id,
        });
      }
      sim.emitSfx('frenzy', player.x, player.z);
      break;
    }

    case 'blood': {
      const target = findHighestHpEnemy(sim.enemies, player.x, player.z, 34);
      const count = evolved ? 2 : lv >= 5 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const ang = target
          ? Math.atan2(target.z - player.z, target.x - player.x) + (i - (count - 1) / 2) * 0.22
          : Math.atan2(player.facingZ, player.facingX) + (i - (count - 1) / 2) * 0.25;
        const speed = 20;
        const hit = rollDamage(baseDmg, player);
        sim.spawnProjectile({
          ownerId: player.id,
          kind: evolved ? 'blood_river' : 'blood_blade',
          x: player.x,
          y: py,
          z: player.z,
          vx: Math.cos(ang) * speed,
          vz: Math.sin(ang) * speed,
          angle: ang,
          radius: (evolved ? 1.5 : def.baseRadius) * Math.min(1.4, area),
          damage: hit.damage,
          maxLife: 1.5,
          pierce: evolved ? 4 : 2,
        });
      }
      sim.emitSfx('blood', player.x, player.z);
      break;
    }
  }
}

export function updatePlayerWeapons(sim: GameSimulation, player: PlayerState, dt: number): void {
  if (player.downed) return;
  const feverCdMult = player.feverTimer > 0 ? 0.5 : 1.0;
  for (const slot of player.weapons) {
    slot.cooldown -= dt;
    if (slot.cooldown <= 0) {
      fireWeapon(sim, player, slot);
      const def = WEAPONS[slot.id];
      const lvCdMult = Math.max(0.68, 1 - (slot.level - 1) * 0.06);
      const evoCdMult = slot.evolved ? 0.82 : 1.0;
      slot.cooldown = Math.max(
        0.14,
        def.baseCooldown * lvCdMult * evoCdMult * player.stats.cooldownMult * feverCdMult
      );
    }
  }
}
