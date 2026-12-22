import {
  CLASSES,
  ENEMY_DEFS,
  FINAL_BOSS_TIME_SEC,
  MAX_ENEMIES,
  MINIBOSS_SCHEDULE,
  TALISMANS,
  TALISMAN_IDS,
  WAVES,
  WEAPONS,
  WEAPON_IDS,
  createEmptyMetaLevels,
} from './content';
import { getTerrainHeight, resolveObstacleCollision } from './terrain';
import type {
  ChestState,
  ClassId,
  ClientInput,
  ComputedStats,
  EnemyKind,
  EnemyState,
  GameEvent,
  GamePhase,
  HazardKind,
  HazardState,
  MetaUpgradeId,
  PlayerState,
  ProjectileKind,
  ProjectileState,
  RuneGemState,
  UpgradeChoice,
  WorldSnapshot,
} from './types';
import { updatePlayerWeapons } from './weapons';

export const FIXED_DT = 1 / 60;
const MAX_WEAPON_SLOTS = 6;
const MAX_TALISMAN_SLOTS = 6;
const BASE_REVIVE_SECONDS = 20;
const ALLY_REVIVE_RADIUS = 4.6;
const ALLY_REVIVE_SPEED_MULT = 4.0;
const PLAYER_RADIUS = 0.65;

export interface PlayerInitConfig {
  id: string;
  name: string;
  classId: ClassId;
  metaLevels?: Record<MetaUpgradeId, number>;
}

export class GameSimulation {
  phase: GamePhase = 'playing';
  tick = 0;
  elapsed = 0;
  teamLevel = 1;
  teamXp = 0;
  nextLevelXp = 45;
  totalRunesEarned = 0;
  kills = 0;

  players: PlayerState[] = [];
  enemies: EnemyState[] = [];
  projectiles: ProjectileState[] = [];
  hazards: HazardState[] = [];
  gems: RuneGemState[] = [];
  chests: ChestState[] = [];

  private inputs = new Map<string, ClientInput>();
  private events: GameEvent[] = [];
  private nextEntityId = 1;
  private spawnTimer = 0.4;
  private spawnedMiniBosses = new Set<number>();
  private finalBossSpawned = false;
  private finalBossId: number | null = null;
  private lastWaveIdx = 0;
  private pendingPauseBeforeLevel = false;

  constructor(playerConfigs: PlayerInitConfig[]) {
    const count = playerConfigs.length;
    playerConfigs.forEach((cfg, idx) => {
      const def = CLASSES[cfg.classId];
      const meta = cfg.metaLevels ?? createEmptyMetaLevels();
      const offsetX = count === 1 ? 0 : idx === 0 ? -2.2 : 2.2;
      const startX = offsetX;
      const startZ = 2;
      const p: PlayerState = {
        id: cfg.id,
        name: cfg.name,
        classId: cfg.classId,
        x: startX,
        y: getTerrainHeight(startX, startZ),
        z: startZ,
        vx: 0,
        vz: 0,
        facingX: 0,
        facingZ: -1,
        hp: def.baseHp,
        maxHp: def.baseHp,
        downed: false,
        reviveProgress: 0,
        invulnTimer: 1.5,
        hitFlash: 0,
        walkPhase: 0,
        weapons: [
          {
            id: def.startWeapon,
            level: 1,
            evolved: false,
            cooldown: 0.25,
          },
        ],
        talismans: [],
        pendingChoices: null,
        hasPickedLevelUp: false,
        metaLevels: { ...meta },
        stats: {
          maxHp: def.baseHp,
          damageMult: def.damageMult,
          moveSpeed: def.baseSpeed,
          cooldownMult: def.cooldownMult,
          areaMult: def.areaMult,
          xpMult: 1,
          pickupRadius: 4.5,
          regenPerSec: def.regenPerSec,
          armor: def.baseArmor,
          reviveMult: 1,
        },
      };
      this.recomputePlayerStats(p, true);
      this.players.push(p);
    });
  }

  recomputePlayerStats(player: PlayerState, healDiff = false): void {
    const def = CLASSES[player.classId];
    const m = player.metaLevels;
    const prevMax = player.maxHp;

    const stats: ComputedStats = {
      maxHp: def.baseHp + (m.vigor ?? 0) * 15,
      damageMult: def.damageMult * (1 + (m.might ?? 0) * 0.08),
      moveSpeed: def.baseSpeed * (1 + (m.endurance ?? 0) * 0.05),
      cooldownMult: def.cooldownMult * Math.max(0.5, 1 - (m.mind ?? 0) * 0.05),
      areaMult: def.areaMult,
      xpMult: 1 + (m.arcane ?? 0) * 0.12,
      pickupRadius: 4.6 * (1 + (m.arcane ?? 0) * 0.12),
      regenPerSec: def.regenPerSec * (1 + (m.grace ?? 0) * 0.2),
      armor: def.baseArmor,
      reviveMult: 1 + (m.grace ?? 0) * 0.2,
    };

    for (const t of player.talismans) {
      const lv = t.level;
      switch (t.id) {
        case 'crimson_amber':
          stats.maxHp += lv * 25;
          break;
        case 'radagon_icon':
          stats.cooldownMult *= Math.max(0.55, 1 - lv * 0.07);
          break;
        case 'erdtree_favor':
          stats.areaMult += lv * 0.1;
          break;
        case 'green_turtle':
          stats.moveSpeed *= 1 + lv * 0.08;
          stats.regenPerSec += lv * 0.35;
          break;
        case 'flock_canvas':
          stats.damageMult += lv * 0.12;
          break;
        case 'gold_scarab':
          stats.xpMult += lv * 0.15;
          stats.pickupRadius *= 1 + lv * 0.15;
          break;
      }
    }

    player.stats = stats;
    player.maxHp = Math.round(stats.maxHp);
    if (healDiff && player.maxHp > prevMax) {
      player.hp = Math.min(player.maxHp, player.hp + (player.maxHp - prevMax));
    } else if (healDiff && player.hp === 0 && !player.downed) {
      player.hp = player.maxHp;
    } else {
      player.hp = Math.min(player.maxHp, player.hp);
    }
    if (this.tick === 0) {
      player.hp = player.maxHp;
    }
  }

  setInput(playerId: string, input: ClientInput): void {
    const len = Math.hypot(input.moveX, input.moveZ);
    const nx = len > 1 ? input.moveX / len : input.moveX;
    const nz = len > 1 ? input.moveZ / len : input.moveZ;
    this.inputs.set(playerId, { moveX: nx, moveZ: nz, yaw: input.yaw });
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
  }

  drainEvents(): GameEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  emitEvent(event: GameEvent): void {
    this.events.push(event);
  }

  emitSfx(sfx: string, x?: number, z?: number): void {
    this.events.push({ type: 'sfx', sfx, x, z });
  }

  step(dt: number = FIXED_DT): void {
    if (this.phase !== 'playing') return;

    this.tick++;
    this.elapsed += dt;

    this.updateWaveSpawning(dt);
    this.updatePlayers(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateHazards(dt);
    this.updateGems(dt);
    this.updateChests();

    // 全員ダウンで敗北
    if (this.players.length > 0 && this.players.every((p) => p.downed)) {
      this.phase = 'defeat';
      this.emitEvent({ type: 'defeat' });
      this.emitSfx('defeat');
    }
  }

  private getCurrentWaveIndex(): number {
    let idx = 0;
    for (let i = 0; i < WAVES.length; i++) {
      if (this.elapsed >= WAVES[i].startSec) idx = i;
    }
    return idx;
  }

  private updateWaveSpawning(dt: number): void {
    const waveIdx = this.getCurrentWaveIndex();
    const wave = WAVES[waveIdx];
    if (waveIdx > this.lastWaveIdx) {
      this.lastWaveIdx = waveIdx;
      if (wave.banner) {
        this.emitEvent({ type: 'wave_banner', title: wave.banner });
      }
    }

    // 中ボススケジュール
    for (let i = 0; i < MINIBOSS_SCHEDULE.length; i++) {
      const sched = MINIBOSS_SCHEDULE[i];
      if (!this.spawnedMiniBosses.has(i) && this.elapsed >= sched.timeSec) {
        this.spawnedMiniBosses.add(i);
        const mb = this.spawnEnemyAroundPlayer(sched.kind, wave.hpScale * 0.9 + 0.3, 24);
        this.emitEvent({
          type: 'miniboss_spawn',
          title: ENEMY_DEFS[mb.kind].name,
          subtitle: '強敵が現れた',
        });
        this.emitSfx('boss_spawn');
      }
    }

    // 大ボス（10分）
    if (!this.finalBossSpawned && this.elapsed >= FINAL_BOSS_TIME_SEC) {
      this.finalBossSpawned = true;
      const coopScale = this.players.length > 1 ? 1.45 : 1.0;
      const boss = this.spawnEnemyAroundPlayer('boss_demigod', coopScale, 26);
      this.finalBossId = boss.id;
      this.emitEvent({
        type: 'boss_spawn',
        title: ENEMY_DEFS.boss_demigod.name,
        subtitle: 'デミゴッドが降臨した',
      });
      this.emitSfx('boss_spawn');
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = wave.spawnInterval;
      if (this.enemies.length < MAX_ENEMIES) {
        const coopExtra = this.players.length > 1 ? 2 : 0;
        const count = Math.min(wave.batchSize + coopExtra, MAX_ENEMIES - this.enemies.length);
        const totalWeight = wave.pool.reduce((s, p) => s + p.weight, 0);
        for (let i = 0; i < count; i++) {
          let r = Math.random() * totalWeight;
          let chosen: EnemyKind = wave.pool[0].kind;
          for (const item of wave.pool) {
            r -= item.weight;
            if (r <= 0) {
              chosen = item.kind;
              break;
            }
          }
          const hpMult = wave.hpScale * (this.players.length > 1 ? 1.25 : 1.0);
          this.spawnEnemyAroundPlayer(chosen, hpMult, 20 + Math.random() * 14);
        }
      }
    }
  }

  spawnEnemy(kind: EnemyKind, x: number, z: number, hpScale = 1.0): EnemyState {
    const def = ENEMY_DEFS[kind];
    const resolved = resolveObstacleCollision(x, z, def.radius);
    const enemy: EnemyState = {
      id: this.nextEntityId++,
      kind,
      x: resolved.x,
      y: getTerrainHeight(resolved.x, resolved.z),
      z: resolved.z,
      vx: 0,
      vz: 0,
      hp: Math.round(def.hp * hpScale),
      maxHp: Math.round(def.hp * hpScale),
      speed: def.speed,
      damage: def.damage,
      radius: def.radius,
      xpValue: def.xp,
      isMiniBoss: Boolean(def.isMiniBoss),
      isBoss: Boolean(def.isBoss),
      hitFlash: 0,
      burnTimer: 0,
      burnDps: 0,
      stunTimer: 0,
      attackTimer: 2.2 + Math.random() * 1.5,
      walkPhase: Math.random() * Math.PI * 2,
      facingX: 1,
      contactCooldown: 0,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  private spawnEnemyAroundPlayer(kind: EnemyKind, hpScale: number, dist: number): EnemyState {
    const alive = this.players.filter((p) => !p.downed);
    const anchor = alive.length > 0
      ? alive[Math.floor(Math.random() * alive.length)]
      : this.players[0];
    const angle = Math.random() * Math.PI * 2;
    const x = (anchor?.x ?? 0) + Math.cos(angle) * dist;
    const z = (anchor?.z ?? 0) + Math.sin(angle) * dist;
    return this.spawnEnemy(kind, x, z, hpScale);
  }

  private updatePlayers(dt: number): void {
    for (const p of this.players) {
      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt * 4);

      if (p.downed) {
        // バンサバCo-op式：時間経過＋相方の接近で蘇生
        let rate = 1 / BASE_REVIVE_SECONDS;
        for (const other of this.players) {
          if (other.id === p.id || other.downed) continue;
          const d = Math.hypot(other.x - p.x, other.z - p.z);
          if (d <= ALLY_REVIVE_RADIUS) {
            rate *= ALLY_REVIVE_SPEED_MULT * other.stats.reviveMult;
          }
        }
        p.reviveProgress = Math.min(1, p.reviveProgress + rate * dt);
        if (p.reviveProgress >= 1) {
          p.downed = false;
          p.reviveProgress = 0;
          p.hp = Math.round(p.maxHp * 0.55);
          p.invulnTimer = 2.6;
          this.emitEvent({ type: 'player_revive', playerId: p.id, x: p.x, y: p.y, z: p.z });
          this.emitSfx('revive', p.x, p.z);
          for (const e of this.enemies) {
            if (Math.hypot(e.x - p.x, e.z - p.z) < 7.5) {
              this.knockbackEnemy(e, p.x, p.z, 11);
            }
          }
        }
        continue;
      }

      // 自然回復
      if (p.stats.regenPerSec > 0 && p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + p.stats.regenPerSec * dt);
      }

      const inp = this.inputs.get(p.id) ?? { moveX: 0, moveZ: 0, yaw: 0 };
      const speed = p.stats.moveSpeed;
      p.vx = inp.moveX * speed;
      p.vz = inp.moveZ * speed;

      if (Math.abs(p.vx) > 0.05 || Math.abs(p.vz) > 0.05) {
        const next = resolveObstacleCollision(p.x + p.vx * dt, p.z + p.vz * dt, PLAYER_RADIUS);
        p.x = next.x;
        p.z = next.z;
        const len = Math.hypot(p.vx, p.vz);
        p.facingX = p.vx / len;
        p.facingZ = p.vz / len;
        p.walkPhase += dt * 11.5;
      } else {
        p.walkPhase += dt * 1.4;
      }

      p.y = getTerrainHeight(p.x, p.z);

      // オート攻撃
      updatePlayerWeapons(this, p, dt);
    }
  }

  private updateEnemies(dt: number): void {
    const alivePlayers = this.players.filter((p) => !p.downed);
    if (alivePlayers.length === 0) return;

    const eCount = this.enemies.length;
    for (let i = eCount - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.handleEnemyDeath(e);
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
      if (e.contactCooldown > 0) e.contactCooldown -= dt;

      // 黒炎などの持続ダメージ
      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        e.hp -= e.burnDps * dt;
        if (e.hp <= 0) {
          this.handleEnemyDeath(e);
          this.enemies.splice(i, 1);
          continue;
        }
      }

      // 最寄りの生存プレイヤーを狙う
      let target = alivePlayers[0];
      let minD = Math.hypot(target.x - e.x, target.z - e.z);
      for (let j = 1; j < alivePlayers.length; j++) {
        const p = alivePlayers[j];
        const d = Math.hypot(p.x - e.x, p.z - e.z);
        if (d < minD) {
          minD = d;
          target = p;
        }
      }

      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        e.vx *= 0.85;
        e.vz *= 0.85;
      } else {
        const dx = target.x - e.x;
        const dz = target.z - e.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        let dirX = dx / dist;
        let dirZ = dz / dist;

        // 遠距離敵は近づきすぎたら少し留まる
        const def = ENEMY_DEFS[e.kind];
        let moveFactor = 1;
        if (def.ranged && dist < 11.5 && !e.isBoss) {
          moveFactor = 0.25;
        }

        // 近傍敵との簡易分離（重なり防止）
        let sepX = 0;
        let sepZ = 0;
        const checkStride = eCount > 120 ? 3 : 1;
        for (let k = i % checkStride; k < eCount; k += checkStride) {
          if (k === i) continue;
          const other = this.enemies[k];
          if (!other || other.hp <= 0) continue;
          const ox = e.x - other.x;
          const oz = e.z - other.z;
          const minR = e.radius + other.radius;
          const dSq = ox * ox + oz * oz;
          if (dSq > 0.0001 && dSq < minR * minR) {
            const d = Math.sqrt(dSq);
            const push = (minR - d) / minR;
            sepX += (ox / d) * push * 2.1;
            sepZ += (oz / d) * push * 2.1;
          }
        }

        const desiredVx = (dirX * e.speed * moveFactor + sepX);
        const desiredVz = (dirZ * e.speed * moveFactor + sepZ);
        e.vx += (desiredVx - e.vx) * Math.min(1, dt * 8);
        e.vz += (desiredVz - e.vz) * Math.min(1, dt * 8);
        e.facingX = dirX;
        e.walkPhase += dt * (4 + e.speed);

        // 遠距離攻撃 & 大ボスの予兆範囲攻撃
        if (def.ranged && dist < 24) {
          e.attackTimer -= dt;
          if (e.attackTimer <= 0) {
            e.attackTimer = e.isMiniBoss ? 2.8 : 4.2;
            const bSpeed = e.isMiniBoss ? 11 : 8.5;
            this.spawnProjectile({
              ownerId: `enemy_${e.id}`,
              kind: 'enemy_bolt',
              x: e.x,
              y: e.y + 1.4,
              z: e.z,
              vx: dirX * bSpeed,
              vz: dirZ * bSpeed,
              angle: Math.atan2(dirZ, dirX),
              radius: 0.65,
              damage: e.damage * 0.8,
              maxLife: 3.4,
              pierce: 1,
              isEnemy: true,
            });
          }
        }

        if (e.isBoss) {
          e.attackTimer -= dt;
          if (e.attackTimer <= 0) {
            e.attackTimer = 4.6;
            if (Math.random() < 0.5) {
              // 衝撃波スラム
              this.spawnHazard({
                kind: 'boss_slam',
                x: target.x,
                y: getTerrainHeight(target.x, target.z),
                z: target.z,
                radius: 6.2,
                damage: 34,
                delay: 1.55,
                duration: 0.55,
                ownerId: `enemy_${e.id}`,
              });
            } else {
              // 黄金の流星雨（3連テレグラフ）
              for (let m = 0; m < 3; m++) {
                const ang = Math.random() * Math.PI * 2;
                const rad = m === 0 ? 0 : 4.2 + Math.random() * 5.0;
                const tx = target.x + Math.cos(ang) * rad;
                const tz = target.z + Math.sin(ang) * rad;
                this.spawnHazard({
                  kind: 'boss_meteor',
                  x: tx,
                  y: getTerrainHeight(tx, tz),
                  z: tz,
                  radius: 3.7,
                  damage: 28,
                  delay: 1.35 + m * 0.2,
                  duration: 0.5,
                  ownerId: `enemy_${e.id}`,
                });
              }
            }
          }
        }
      }

      const next = resolveObstacleCollision(e.x + e.vx * dt, e.z + e.vz * dt, e.radius);
      e.x = next.x;
      e.z = next.z;
      e.y = getTerrainHeight(e.x, e.z);

      // プレイヤー接触ダメージ
      for (const p of alivePlayers) {
        const hitDist = e.radius + PLAYER_RADIUS * 0.85;
        if (Math.hypot(p.x - e.x, p.z - e.z) <= hitDist && e.contactCooldown <= 0) {
          e.contactCooldown = 0.7;
          this.damagePlayer(p, e.damage);
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life += dt;
      if (pr.life >= pr.maxLife) {
        this.projectiles.splice(i, 1);
        continue;
      }

      const owner = this.players.find((p) => p.id === pr.ownerId);

      // 軌道・挙動別更新
      if (pr.kind === 'spirit_orb' || pr.kind === 'tiche_orb') {
        if (!owner || owner.downed) {
          this.projectiles.splice(i, 1);
          continue;
        }
        const orbitSpeed = pr.kind === 'tiche_orb' ? 4.4 : 2.9;
        pr.orbitAngle = (pr.orbitAngle ?? 0) + orbitSpeed * dt;
        const r = pr.orbitRadius ?? 4.0;
        pr.x = owner.x + Math.cos(pr.orbitAngle) * r;
        pr.z = owner.z + Math.sin(pr.orbitAngle) * r;
        pr.y = getTerrainHeight(pr.x, pr.z) + 1.25;
        // 定期リセットで周回中に再びヒットできるようにする
        if (Math.floor(pr.life * 3) !== Math.floor((pr.life - dt) * 3)) {
          pr.hitIds.clear();
        }
      } else if (pr.kind === 'discus' || pr.kind === 'discus_triple') {
        if (!pr.returning && pr.life >= pr.maxLife * 0.45) {
          pr.returning = true;
          pr.hitIds.clear(); // 帰り道で再ヒット
        }
        if (pr.returning && owner) {
          const dx = owner.x - pr.x;
          const dz = owner.z - pr.z;
          const d = Math.hypot(dx, dz) || 1;
          const spd = pr.kind === 'discus_triple' ? 20 : 17.5;
          pr.vx = (dx / d) * spd;
          pr.vz = (dz / d) * spd;
          if (d < 1.35) {
            this.projectiles.splice(i, 1);
            continue;
          }
        }
        pr.x += pr.vx * dt;
        pr.z += pr.vz * dt;
        pr.angle += dt * 11;
        pr.y = getTerrainHeight(pr.x, pr.z) + 1.2;
      } else if (pr.kind === 'slash' || pr.kind === 'slash_blackflame') {
        // 斬撃は即時判定済みのため見た目のみ残留
        continue;
      } else {
        pr.x += pr.vx * dt;
        pr.z += pr.vz * dt;
        pr.y = getTerrainHeight(pr.x, pr.z) + 1.2;
      }

      if (pr.isEnemy) {
        for (const p of this.players) {
          if (p.downed) continue;
          if (Math.hypot(p.x - pr.x, p.z - pr.z) <= pr.radius + PLAYER_RADIUS * 0.75) {
            this.damagePlayer(p, pr.damage);
            this.projectiles.splice(i, 1);
            break;
          }
        }
        continue;
      }

      // 敵との当たり判定
      let destroyed = false;
      for (const e of this.enemies) {
        if (e.hp <= 0 || pr.hitIds.has(e.id)) continue;
        if (Math.hypot(e.x - pr.x, e.z - pr.z) <= pr.radius + e.radius) {
          pr.hitIds.add(e.id);
          const isCrit = pr.kind === 'azur_beam' || pr.kind === 'tiche_orb' || pr.kind === 'blood_river';
          this.damageEnemy(e, pr.damage, owner, isCrit);

          if (pr.kind === 'tiche_orb') {
            this.spawnHazard({
              kind: 'death_burst',
              x: e.x,
              y: e.y,
              z: e.z,
              radius: 2.8,
              damage: pr.damage * 0.85,
              delay: 0.01,
              duration: 0.35,
              ownerId: pr.ownerId,
            });
          } else if (pr.kind === 'blood_river') {
            this.spawnHazard({
              kind: 'blood_vortex',
              x: e.x,
              y: e.y,
              z: e.z,
              radius: 3.1,
              damage: pr.damage * 0.42,
              delay: 0.05,
              duration: 2.2,
              ownerId: pr.ownerId,
            });
            if (owner && !owner.downed) {
              owner.hp = Math.min(owner.maxHp, owner.hp + 1.5);
            }
          }

          pr.pierce--;
          if (pr.pierce <= 0) {
            destroyed = true;
            break;
          }
        }
      }
      if (destroyed) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateHazards(dt: number): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.timer += dt;

      if (!h.triggered) {
        if (h.timer >= h.delay) {
          h.triggered = true;
          h.timer = 0;
          const owner = this.players.find((p) => p.id === h.ownerId);

          if (h.kind === 'boss_slam' || h.kind === 'boss_meteor') {
            this.emitSfx('boss_slam', h.x, h.z);
            for (const p of this.players) {
              if (p.downed) continue;
              if (Math.hypot(p.x - h.x, p.z - h.z) <= h.radius) {
                this.damagePlayer(p, h.damage);
              }
            }
          } else {
            // プレイヤー由来の火柱・爆発
            this.emitSfx(h.kind === 'death_burst' ? 'blackflame' : 'frenzy_boom', h.x, h.z);
            for (const e of this.enemies) {
              if (e.hp <= 0) continue;
              if (Math.hypot(e.x - h.x, e.z - h.z) <= h.radius + e.radius) {
                this.damageEnemy(e, h.damage, owner, true);
                if (h.kind === 'shabriri_pillar') {
                  e.stunTimer = Math.max(e.stunTimer, 1.35);
                }
              }
            }
          }
        }
      } else {
        // 持続ダメージハザード（血の渦）
        if (h.kind === 'blood_vortex') {
          h.tickTimer -= dt;
          if (h.tickTimer <= 0) {
            h.tickTimer = 0.45;
            const owner = this.players.find((p) => p.id === h.ownerId);
            for (const e of this.enemies) {
              if (e.hp <= 0) continue;
              if (Math.hypot(e.x - h.x, e.z - h.z) <= h.radius + e.radius) {
                this.damageEnemy(e, h.damage, owner, false);
              }
            }
          }
        }
        if (h.timer >= h.duration) {
          this.hazards.splice(i, 1);
        }
      }
    }
  }

  private updateGems(dt: number): void {
    const alive = this.players.filter((p) => !p.downed);
    if (alive.length === 0) return;

    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      let nearest = alive[0];
      let minD = Math.hypot(nearest.x - g.x, nearest.z - g.z);
      for (let j = 1; j < alive.length; j++) {
        const d = Math.hypot(alive[j].x - g.x, alive[j].z - g.z);
        if (d < minD) {
          minD = d;
          nearest = alive[j];
        }
      }

      if (minD <= nearest.stats.pickupRadius) {
        const pullSpeed = 14 + (nearest.stats.pickupRadius - minD) * 2.5;
        const dx = nearest.x - g.x;
        const dz = nearest.z - g.z;
        const d = minD || 0.001;
        g.x += (dx / d) * pullSpeed * dt;
        g.z += (dz / d) * pullSpeed * dt;
        g.y = getTerrainHeight(g.x, g.z) + 0.55;
      }

      if (minD <= 1.2) {
        const xpGain = Math.round(g.value * nearest.stats.xpMult);
        this.gems.splice(i, 1);
        this.addTeamXp(xpGain);
        this.emitSfx('rune', g.x, g.z);
      }
    }
  }

  private updateChests(): void {
    for (let i = this.chests.length - 1; i >= 0; i--) {
      const c = this.chests[i];
      for (const p of this.players) {
        if (p.downed) continue;
        if (Math.hypot(p.x - c.x, p.z - c.z) <= 2.15) {
          this.openChest(p);
          this.chests.splice(i, 1);
          break;
        }
      }
    }
  }

  openChest(opener: PlayerState): void {
    const bonusXp = 90 + this.teamLevel * 18;
    this.totalRunesEarned += bonusXp;

    // 進化可能な武器を最優先で進化させる
    for (const w of opener.weapons) {
      if (w.evolved) continue;
      const def = WEAPONS[w.id];
      const hasPair = opener.talismans.some((t) => t.id === def.pairTalisman);
      if (w.level >= def.maxLevel && hasPair) {
        w.evolved = true;
        this.emitEvent({
          type: 'chest_opened',
          playerId: opener.id,
          weaponId: w.id,
          evolved: true,
          bonusXp,
          title: def.evolvedName,
          subtitle: '真名が解放された',
        });
        this.emitSfx('evolve');
        return;
      }
    }

    // 進化できない場合は未最大武器を強化、なければ回復＆ボーナスルーン
    const upgradable = opener.weapons.filter((w) => w.level < WEAPONS[w.id].maxLevel);
    if (upgradable.length > 0) {
      const chosen = upgradable[Math.floor(Math.random() * upgradable.length)];
      chosen.level++;
      this.emitEvent({
        type: 'chest_opened',
        playerId: opener.id,
        weaponId: chosen.id,
        evolved: false,
        bonusXp,
        title: `${WEAPONS[chosen.id].name} Lv.${chosen.level}`,
        subtitle: '大ルーンの恩恵を受けた',
      });
    } else {
      opener.hp = opener.maxHp;
      this.emitEvent({
        type: 'chest_opened',
        playerId: opener.id,
        evolved: false,
        bonusXp: bonusXp + 150,
        title: '黄金のルーン塊',
        subtitle: '生命が満ち、多額のルーンを得た',
      });
    }
    this.emitSfx('chest');
  }

  addTeamXp(amount: number): void {
    this.totalRunesEarned += amount;
    this.teamXp += amount;

    if (this.teamXp >= this.nextLevelXp && this.phase === 'playing') {
      this.teamXp -= this.nextLevelXp;
      this.teamLevel++;
      this.nextLevelXp = Math.round(45 + this.teamLevel * 28 + Math.pow(this.teamLevel, 1.38) * 9);
      this.triggerLevelUp();
    }
  }

  private triggerLevelUp(): void {
    this.pendingPauseBeforeLevel = false;
    this.phase = 'level_up';
    for (const p of this.players) {
      p.pendingChoices = this.generateChoicesForPlayer(p);
      p.hasPickedLevelUp = false;
    }
    this.emitEvent({ type: 'level_up', amount: this.teamLevel });
    this.emitSfx('level_up');
  }

  private generateChoicesForPlayer(player: PlayerState): UpgradeChoice[] {
    const pool: UpgradeChoice[] = [];

    // 武器候補
    for (const wid of WEAPON_IDS) {
      const def = WEAPONS[wid];
      const existing = player.weapons.find((w) => w.id === wid);
      if (existing) {
        if (existing.level < def.maxLevel) {
          const hasPair = player.talismans.some((t) => t.id === def.pairTalisman);
          pool.push({
            kind: 'weapon',
            id: wid,
            nextLevel: existing.level + 1,
            title: `${def.name} Lv.${existing.level + 1}`,
            description: `威力・性能がさらに高まる（最大Lv.${def.maxLevel}）`,
            synergyLabel: hasPair
              ? `進化対応：${TALISMANS[def.pairTalisman].name} 所持済`
              : `進化ペア：${TALISMANS[def.pairTalisman].name}`,
          });
        }
      } else if (player.weapons.length < MAX_WEAPON_SLOTS) {
        pool.push({
          kind: 'weapon',
          id: wid,
          nextLevel: 1,
          title: def.name,
          description: def.description,
          synergyLabel: `進化ペア：${TALISMANS[def.pairTalisman].name}`,
        });
      }
    }

    // タリスマン候補
    for (const tid of TALISMAN_IDS) {
      const def = TALISMANS[tid];
      const existing = player.talismans.find((t) => t.id === tid);
      const hasWeapon = player.weapons.some((w) => w.id === def.pairWeapon);
      if (existing) {
        if (existing.level < def.maxLevel) {
          pool.push({
            kind: 'talisman',
            id: tid,
            nextLevel: existing.level + 1,
            title: `${def.name} Lv.${existing.level + 1}`,
            description: def.shortBonus,
            synergyLabel: hasWeapon
              ? `進化解放：${WEAPONS[def.pairWeapon].name}`
              : undefined,
          });
        }
      } else if (player.talismans.length < MAX_TALISMAN_SLOTS) {
        pool.push({
          kind: 'talisman',
          id: tid,
          nextLevel: 1,
          title: def.name,
          description: def.description,
          synergyLabel: hasWeapon
            ? `進化解放：${WEAPONS[def.pairWeapon].name}`
            : `ペア武器：${WEAPONS[def.pairWeapon].name}`,
        });
      }
    }

    // シャッフルして3枚選出（ペア解放の選択肢を少し優先）
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const picked = pool.slice(0, 3);
    while (picked.length < 3) {
      picked.push({
        kind: 'heal',
        id: 'crimson_flask',
        title: '緋雫の聖杯瓶',
        description: 'HPを45%回復し、ルーン+80を得る',
      });
    }
    return picked;
  }

  pickUpgrade(playerId: string, choiceIndex: number): boolean {
    if (this.phase !== 'level_up') return false;
    const player = this.players.find((p) => p.id === playerId);
    if (!player || player.hasPickedLevelUp || !player.pendingChoices) return false;

    const choice = player.pendingChoices[choiceIndex];
    if (!choice) return false;

    if (choice.kind === 'weapon') {
      const existing = player.weapons.find((w) => w.id === choice.id);
      if (existing) {
        existing.level = Math.min(WEAPONS[choice.id].maxLevel, existing.level + 1);
      } else if (player.weapons.length < MAX_WEAPON_SLOTS) {
        player.weapons.push({ id: choice.id, level: 1, evolved: false, cooldown: 0.2 });
      }
    } else if (choice.kind === 'talisman') {
      const existing = player.talismans.find((t) => t.id === choice.id);
      if (existing) {
        existing.level = Math.min(TALISMANS[choice.id].maxLevel, existing.level + 1);
      } else if (player.talismans.length < MAX_TALISMAN_SLOTS) {
        player.talismans.push({ id: choice.id, level: 1 });
      }
      this.recomputePlayerStats(player, true);
    } else {
      player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * 0.45));
      this.totalRunesEarned += 80;
    }

    player.hasPickedLevelUp = true;

    // 全員選択したら再開
    if (this.players.every((p) => p.hasPickedLevelUp)) {
      for (const p of this.players) {
        p.pendingChoices = null;
        p.hasPickedLevelUp = false;
      }
      this.phase = this.pendingPauseBeforeLevel ? 'paused' : 'playing';
      // 連続レベルアップがあれば次を処理
      if (this.phase === 'playing' && this.teamXp >= this.nextLevelXp) {
        this.teamXp -= this.nextLevelXp;
        this.teamLevel++;
        this.nextLevelXp = Math.round(45 + this.teamLevel * 28 + Math.pow(this.teamLevel, 1.38) * 9);
        this.triggerLevelUp();
      }
    }
    return true;
  }

  damageEnemy(e: EnemyState, amount: number, _owner?: PlayerState, isCrit = false): void {
    const dmg = Math.max(1, Math.round(amount));
    e.hp -= dmg;
    e.hitFlash = 1.0;
    this.emitEvent({
      type: 'damage',
      x: e.x,
      y: e.y + ENEMY_DEFS[e.kind].height * 0.72,
      z: e.z,
      amount: dmg,
      isCrit,
      isPlayer: false,
    });
  }

  knockbackEnemy(e: EnemyState, fromX: number, fromZ: number, force: number): void {
    const resist = e.isBoss ? 0.08 : e.isMiniBoss ? 0.28 : e.kind === 'omen' ? 0.45 : 1.0;
    const dx = e.x - fromX;
    const dz = e.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    e.vx += (dx / d) * force * resist;
    e.vz += (dz / d) * force * resist;
  }

  damagePlayer(p: PlayerState, rawDamage: number): void {
    if (p.downed || p.invulnTimer > 0) return;
    const dmg = Math.max(1, Math.round(rawDamage * (1 - p.stats.armor)));
    p.hp = Math.max(0, p.hp - dmg);
    p.hitFlash = 1.0;
    p.invulnTimer = 0.55;
    this.emitEvent({
      type: 'damage',
      x: p.x,
      y: p.y + 2.1,
      z: p.z,
      amount: dmg,
      isPlayer: true,
    });
    this.emitSfx('hurt', p.x, p.z);

    if (p.hp <= 0) {
      p.downed = true;
      p.reviveProgress = 0;
      this.emitEvent({ type: 'player_down', playerId: p.id, x: p.x, y: p.y, z: p.z });
      this.emitSfx('down', p.x, p.z);
    }
  }

  private handleEnemyDeath(e: EnemyState): void {
    this.kills++;
    this.emitEvent({ type: 'death', x: e.x, y: e.y, z: e.z });

    // ルーンドロップ（上限管理でパフォーマンス維持）
    if (this.gems.length < 360 || e.isMiniBoss || e.isBoss) {
      const tier: 0 | 1 | 2 = e.isBoss || e.isMiniBoss ? 2 : e.xpValue >= 24 ? 1 : 0;
      this.gems.push({
        id: this.nextEntityId++,
        x: e.x,
        y: e.y + 0.55,
        z: e.z,
        value: e.xpValue,
        tier,
      });
    } else {
      // 上限時は即チームXP加算で報酬を失わない
      this.addTeamXp(e.xpValue);
    }

    if (e.isMiniBoss) {
      this.chests.push({
        id: this.nextEntityId++,
        x: e.x,
        y: getTerrainHeight(e.x, e.z),
        z: e.z,
      });
    }

    if (e.isBoss && e.id === this.finalBossId) {
      this.totalRunesEarned += 1500;
      this.phase = 'victory';
      this.emitEvent({ type: 'victory' });
      this.emitSfx('victory');
    }
  }

  spawnProjectile(spec: {
    ownerId: string;
    kind: ProjectileKind;
    x: number;
    y: number;
    z: number;
    vx: number;
    vz: number;
    angle: number;
    radius: number;
    damage: number;
    maxLife: number;
    pierce: number;
    returning?: boolean;
    orbitAngle?: number;
    orbitRadius?: number;
    isEnemy?: boolean;
  }): void {
    this.projectiles.push({
      id: this.nextEntityId++,
      ownerId: spec.ownerId,
      kind: spec.kind,
      x: spec.x,
      y: spec.y,
      z: spec.z,
      vx: spec.vx,
      vz: spec.vz,
      angle: spec.angle,
      radius: spec.radius,
      damage: spec.damage,
      life: 0,
      maxLife: spec.maxLife,
      pierce: spec.pierce,
      hitIds: new Set<number>(),
      returning: spec.returning,
      orbitAngle: spec.orbitAngle,
      orbitRadius: spec.orbitRadius,
      isEnemy: spec.isEnemy,
    });
  }

  spawnHazard(spec: {
    kind: HazardKind;
    x: number;
    y: number;
    z: number;
    radius: number;
    damage: number;
    delay: number;
    duration: number;
    ownerId: string;
  }): void {
    this.hazards.push({
      id: this.nextEntityId++,
      kind: spec.kind,
      x: spec.x,
      y: spec.y,
      z: spec.z,
      radius: spec.radius,
      damage: spec.damage,
      timer: 0,
      delay: spec.delay,
      duration: spec.duration,
      triggered: false,
      tickTimer: 0.1,
      ownerId: spec.ownerId,
    });
  }

  getSnapshot(): WorldSnapshot {
    const boss = this.finalBossId !== null
      ? this.enemies.find((e) => e.id === this.finalBossId)
      : undefined;

    return {
      tick: this.tick,
      elapsed: this.elapsed,
      phase: this.phase,
      teamLevel: this.teamLevel,
      teamXp: this.teamXp,
      nextLevelXp: this.nextLevelXp,
      totalRunesEarned: this.totalRunesEarned,
      kills: this.kills,
      bossName: boss ? ENEMY_DEFS[boss.kind].name : null,
      bossHp: boss ? Math.max(0, Math.round(boss.hp)) : 0,
      bossMaxHp: boss ? boss.maxHp : 0,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        classId: p.classId,
        x: p.x,
        y: p.y,
        z: p.z,
        facingX: p.facingX,
        facingZ: p.facingZ,
        hp: Math.round(p.hp),
        maxHp: p.maxHp,
        downed: p.downed,
        reviveProgress: p.reviveProgress,
        hitFlash: p.hitFlash,
        walkPhase: p.walkPhase,
        weapons: p.weapons.map((w) => ({ id: w.id, level: w.level, evolved: w.evolved })),
        talismans: p.talismans.map((t) => ({ id: t.id, level: t.level })),
        pendingChoices: p.pendingChoices,
        hasPickedLevelUp: p.hasPickedLevelUp,
      })),
      enemies: this.enemies.map((e) => ({
        id: e.id,
        kind: e.kind,
        x: e.x,
        y: e.y,
        z: e.z,
        hp: Math.round(e.hp),
        maxHp: e.maxHp,
        radius: e.radius,
        hitFlash: e.hitFlash,
        burn: e.burnTimer > 0,
        stun: e.stunTimer > 0,
        facingX: e.facingX,
        walkPhase: e.walkPhase,
        isMiniBoss: e.isMiniBoss,
        isBoss: e.isBoss,
      })),
      projectiles: this.projectiles.map((pr) => ({
        id: pr.id,
        kind: pr.kind,
        x: pr.x,
        y: pr.y,
        z: pr.z,
        angle: pr.angle,
        radius: pr.radius,
        lifeRatio: Math.min(1, pr.life / Math.max(0.001, pr.maxLife)),
      })),
      hazards: this.hazards.map((h) => ({
        id: h.id,
        kind: h.kind,
        x: h.x,
        y: h.y,
        z: h.z,
        radius: h.radius,
        progress: h.triggered
          ? Math.min(1, h.timer / Math.max(0.001, h.duration))
          : Math.min(1, h.timer / Math.max(0.001, h.delay)),
        triggered: h.triggered,
      })),
      gems: this.gems.map((g) => ({
        id: g.id,
        x: g.x,
        y: g.y,
        z: g.z,
        tier: g.tier,
      })),
      chests: this.chests.map((c) => ({
        id: c.id,
        x: c.x,
        y: c.y,
        z: c.z,
      })),
    };
  }
}
