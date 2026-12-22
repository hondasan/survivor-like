import { ENEMY_KIND_LIST } from '../game/content';
import type {
  ClassId,
  ClientInput,
  EnemyKind,
  GameEvent,
  GamePhase,
  GraceZoneState,
  HazardKind,
  MetaUpgradeId,
  PickupKind,
  ProjectileKind,
  SnapshotChest,
  SnapshotEnemy,
  SnapshotGem,
  SnapshotHazard,
  SnapshotPickup,
  SnapshotPlayer,
  SnapshotProjectile,
  SnapshotProp,
  WorldSnapshot,
} from '../game/types';

const PICKUP_KINDS: PickupKind[] = ['magnet', 'fever', 'heal', 'lightning'];
const pickupKindToIdx = new Map<PickupKind, number>(PICKUP_KINDS.map((k, i) => [k, i]));

const PROJECTILE_KINDS: ProjectileKind[] = [
  'slash',
  'slash_blackflame',
  'glintstone',
  'azur_beam',
  'discus',
  'discus_triple',
  'spirit_orb',
  'tiche_orb',
  'blood_blade',
  'blood_river',
  'enemy_bolt',
];

const HAZARD_KINDS: HazardKind[] = [
  'frenzy_pillar',
  'shabriri_pillar',
  'blood_vortex',
  'death_burst',
  'boss_slam',
  'boss_meteor',
];

const enemyKindToIdx = new Map<EnemyKind, number>(ENEMY_KIND_LIST.map((k, i) => [k, i]));
const projKindToIdx = new Map<ProjectileKind, number>(PROJECTILE_KINDS.map((k, i) => [k, i]));
const hazardKindToIdx = new Map<HazardKind, number>(HAZARD_KINDS.map((k, i) => [k, i]));

export interface PackedSnapshot {
  tick: number;
  elapsed: number;
  phase: GamePhase;
  teamLevel: number;
  teamXp: number;
  nextLevelXp: number;
  totalRunesEarned: number;
  kills: number;
  comboCount: number;
  bossName: string | null;
  bossHp: number;
  bossMaxHp: number;
  players: SnapshotPlayer[];
  /** [id, kindIdx, x10, y10, z10, hp, maxHp, radius10, flags, facingSign, walk10] */
  enemies: number[];
  /** [id, kindIdx, x10, y10, z10, angle100, radius10, lifePct] */
  projectiles: number[];
  /** [id, kindIdx, x10, y10, z10, radius10, progress100, triggered] */
  hazards: number[];
  /** [id, x10, y10, z10, tier] */
  gems: number[];
  /** [id, x10, y10, z10] */
  chests: number[];
  /** [id, x10, y10, z10] */
  props: number[];
  /** [id, kindIdx, x10, y10, z10] */
  pickups: number[];
  graceZone: GraceZoneState | null;
}

export function packSnapshot(snap: WorldSnapshot): PackedSnapshot {
  const enemies: number[] = [];
  for (const e of snap.enemies) {
    const flags =
      (e.hitFlash > 0.08 ? 1 : 0) |
      (e.burn ? 2 : 0) |
      (e.stun ? 4 : 0) |
      (e.isMiniBoss ? 8 : 0) |
      (e.isBoss ? 16 : 0);
    enemies.push(
      e.id,
      enemyKindToIdx.get(e.kind) ?? 0,
      Math.round(e.x * 10),
      Math.round(e.y * 10),
      Math.round(e.z * 10),
      e.hp,
      e.maxHp,
      Math.round(e.radius * 10),
      flags,
      e.facingX >= 0 ? 1 : -1,
      Math.round(e.walkPhase * 10)
    );
  }

  const projectiles: number[] = [];
  for (const p of snap.projectiles) {
    projectiles.push(
      p.id,
      projKindToIdx.get(p.kind) ?? 0,
      Math.round(p.x * 10),
      Math.round(p.y * 10),
      Math.round(p.z * 10),
      Math.round(p.angle * 100),
      Math.round(p.radius * 10),
      Math.round(p.lifeRatio * 100)
    );
  }

  const hazards: number[] = [];
  for (const h of snap.hazards) {
    hazards.push(
      h.id,
      hazardKindToIdx.get(h.kind) ?? 0,
      Math.round(h.x * 10),
      Math.round(h.y * 10),
      Math.round(h.z * 10),
      Math.round(h.radius * 10),
      Math.round(h.progress * 100),
      h.triggered ? 1 : 0
    );
  }

  const gems: number[] = [];
  for (const g of snap.gems) {
    gems.push(g.id, Math.round(g.x * 10), Math.round(g.y * 10), Math.round(g.z * 10), g.tier);
  }

  const chests: number[] = [];
  for (const c of snap.chests) {
    chests.push(c.id, Math.round(c.x * 10), Math.round(c.y * 10), Math.round(c.z * 10));
  }

  const props: number[] = [];
  for (const pr of snap.props) {
    props.push(pr.id, Math.round(pr.x * 10), Math.round(pr.y * 10), Math.round(pr.z * 10));
  }

  const pickups: number[] = [];
  for (const pk of snap.pickups) {
    pickups.push(
      pk.id,
      pickupKindToIdx.get(pk.kind) ?? 0,
      Math.round(pk.x * 10),
      Math.round(pk.y * 10),
      Math.round(pk.z * 10)
    );
  }

  return {
    tick: snap.tick,
    elapsed: snap.elapsed,
    phase: snap.phase,
    teamLevel: snap.teamLevel,
    teamXp: snap.teamXp,
    nextLevelXp: snap.nextLevelXp,
    totalRunesEarned: snap.totalRunesEarned,
    kills: snap.kills,
    comboCount: snap.comboCount,
    bossName: snap.bossName,
    bossHp: snap.bossHp,
    bossMaxHp: snap.bossMaxHp,
    players: snap.players,
    enemies,
    projectiles,
    hazards,
    gems,
    chests,
    props,
    pickups,
    graceZone: snap.graceZone,
  };
}

export function unpackSnapshot(packed: PackedSnapshot): WorldSnapshot {
  const enemies: SnapshotEnemy[] = [];
  for (let i = 0; i < packed.enemies.length; i += 11) {
    const flags = packed.enemies[i + 8];
    enemies.push({
      id: packed.enemies[i],
      kind: ENEMY_KIND_LIST[packed.enemies[i + 1]] ?? 'hollow',
      x: packed.enemies[i + 2] / 10,
      y: packed.enemies[i + 3] / 10,
      z: packed.enemies[i + 4] / 10,
      hp: packed.enemies[i + 5],
      maxHp: packed.enemies[i + 6],
      radius: packed.enemies[i + 7] / 10,
      hitFlash: (flags & 1) !== 0 ? 0.9 : 0,
      burn: (flags & 2) !== 0,
      stun: (flags & 4) !== 0,
      isMiniBoss: (flags & 8) !== 0,
      isBoss: (flags & 16) !== 0,
      facingX: packed.enemies[i + 9],
      walkPhase: packed.enemies[i + 10] / 10,
    });
  }

  const projectiles: SnapshotProjectile[] = [];
  for (let i = 0; i < packed.projectiles.length; i += 8) {
    projectiles.push({
      id: packed.projectiles[i],
      kind: PROJECTILE_KINDS[packed.projectiles[i + 1]] ?? 'glintstone',
      x: packed.projectiles[i + 2] / 10,
      y: packed.projectiles[i + 3] / 10,
      z: packed.projectiles[i + 4] / 10,
      angle: packed.projectiles[i + 5] / 100,
      radius: packed.projectiles[i + 6] / 10,
      lifeRatio: packed.projectiles[i + 7] / 100,
    });
  }

  const hazards: SnapshotHazard[] = [];
  for (let i = 0; i < packed.hazards.length; i += 8) {
    hazards.push({
      id: packed.hazards[i],
      kind: HAZARD_KINDS[packed.hazards[i + 1]] ?? 'frenzy_pillar',
      x: packed.hazards[i + 2] / 10,
      y: packed.hazards[i + 3] / 10,
      z: packed.hazards[i + 4] / 10,
      radius: packed.hazards[i + 5] / 10,
      progress: packed.hazards[i + 6] / 100,
      triggered: packed.hazards[i + 7] === 1,
    });
  }

  const gems: SnapshotGem[] = [];
  for (let i = 0; i < packed.gems.length; i += 5) {
    const t = packed.gems[i + 4];
    gems.push({
      id: packed.gems[i],
      x: packed.gems[i + 1] / 10,
      y: packed.gems[i + 2] / 10,
      z: packed.gems[i + 3] / 10,
      tier: t === 2 ? 2 : t === 1 ? 1 : 0,
    });
  }

  const chests: SnapshotChest[] = [];
  for (let i = 0; i < packed.chests.length; i += 4) {
    chests.push({
      id: packed.chests[i],
      x: packed.chests[i + 1] / 10,
      y: packed.chests[i + 2] / 10,
      z: packed.chests[i + 3] / 10,
    });
  }

  const props: SnapshotProp[] = [];
  for (let i = 0; i < (packed.props?.length ?? 0); i += 4) {
    props.push({
      id: packed.props[i],
      x: packed.props[i + 1] / 10,
      y: packed.props[i + 2] / 10,
      z: packed.props[i + 3] / 10,
    });
  }

  const pickups: SnapshotPickup[] = [];
  for (let i = 0; i < (packed.pickups?.length ?? 0); i += 5) {
    pickups.push({
      id: packed.pickups[i],
      kind: PICKUP_KINDS[packed.pickups[i + 1]] ?? 'magnet',
      x: packed.pickups[i + 2] / 10,
      y: packed.pickups[i + 3] / 10,
      z: packed.pickups[i + 4] / 10,
    });
  }

  return {
    tick: packed.tick,
    elapsed: packed.elapsed,
    phase: packed.phase,
    teamLevel: packed.teamLevel,
    teamXp: packed.teamXp,
    nextLevelXp: packed.nextLevelXp,
    totalRunesEarned: packed.totalRunesEarned,
    kills: packed.kills,
    comboCount: packed.comboCount ?? 0,
    bossName: packed.bossName,
    bossHp: packed.bossHp,
    bossMaxHp: packed.bossMaxHp,
    players: packed.players,
    enemies,
    projectiles,
    hazards,
    gems,
    chests,
    props,
    pickups,
    graceZone: packed.graceZone ?? null,
  };
}

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  classId: ClassId;
  metaLevels: Record<MetaUpgradeId, number>;
  isHost: boolean;
}

export type NetMessage =
  | { type: 'hello'; player: LobbyPlayerInfo }
  | { type: 'lobby_state'; code: string; players: LobbyPlayerInfo[] }
  | { type: 'start_match'; players: LobbyPlayerInfo[] }
  | { type: 'client_input'; input: ClientInput }
  | { type: 'world_snapshot'; snapshot: PackedSnapshot }
  | { type: 'game_events'; events: GameEvent[] }
  | { type: 'pick_upgrade'; choiceIndex: number }
  | { type: 'pause_toggle' }
  | { type: 'return_lobby' };
