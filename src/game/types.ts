export type ClassId = 'vagabond' | 'astrologer' | 'prophet';

export type WeaponId =
  | 'greatsword'
  | 'glintstone'
  | 'discus'
  | 'bell'
  | 'frenzy'
  | 'blood';

export type TalismanId =
  | 'crimson_amber'
  | 'radagon_icon'
  | 'erdtree_favor'
  | 'green_turtle'
  | 'flock_canvas'
  | 'gold_scarab';

export type EnemyKind =
  | 'hollow'
  | 'rot_hound'
  | 'soldier'
  | 'omen'
  | 'monk'
  | 'wraith'
  | 'boss_crucible'
  | 'boss_scion'
  | 'boss_godskin'
  | 'boss_demigod'
  | 'gold_scarab';

export type PickupKind = 'magnet' | 'fever' | 'heal' | 'lightning';

export type GamePhase =
  | 'playing'
  | 'level_up'
  | 'paused'
  | 'victory'
  | 'defeat';

export type MetaUpgradeId =
  | 'vigor'
  | 'might'
  | 'endurance'
  | 'mind'
  | 'arcane'
  | 'grace';

export interface WeaponSlot {
  id: WeaponId;
  level: number;
  evolved: boolean;
  cooldown: number;
}

export interface TalismanSlot {
  id: TalismanId;
  level: number;
}

export interface ComputedStats {
  maxHp: number;
  damageMult: number;
  moveSpeed: number;
  cooldownMult: number;
  areaMult: number;
  xpMult: number;
  pickupRadius: number;
  regenPerSec: number;
  armor: number;
  reviveMult: number;
}

export type UpgradeChoice =
  | {
      kind: 'weapon';
      id: WeaponId;
      nextLevel: number;
      title: string;
      description: string;
      synergyLabel?: string;
    }
  | {
      kind: 'talisman';
      id: TalismanId;
      nextLevel: number;
      title: string;
      description: string;
      synergyLabel?: string;
    }
  | {
      kind: 'heal';
      id: 'crimson_flask';
      title: '緋雫の聖杯瓶';
      description: 'HPを45%回復し、ルーン+80を得る';
    };

export interface PlayerState {
  id: string;
  name: string;
  classId: ClassId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  facingX: number;
  facingZ: number;
  hp: number;
  maxHp: number;
  downed: boolean;
  reviveProgress: number; // 0..1
  invulnTimer: number;
  hitFlash: number;
  feverTimer: number;
  walkPhase: number;
  weapons: WeaponSlot[];
  talismans: TalismanSlot[];
  pendingChoices: UpgradeChoice[] | null;
  hasPickedLevelUp: boolean;
  metaLevels: Record<MetaUpgradeId, number>;
  stats: ComputedStats;
}

export interface EnemyState {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  radius: number;
  xpValue: number;
  isMiniBoss: boolean;
  isBoss: boolean;
  hitFlash: number;
  burnTimer: number;
  burnDps: number;
  stunTimer: number;
  attackTimer: number;
  walkPhase: number;
  facingX: number;
  contactCooldown: number;
}

export type ProjectileKind =
  | 'slash'
  | 'slash_blackflame'
  | 'glintstone'
  | 'azur_beam'
  | 'discus'
  | 'discus_triple'
  | 'spirit_orb'
  | 'tiche_orb'
  | 'blood_blade'
  | 'blood_river'
  | 'enemy_bolt';

export interface ProjectileState {
  id: number;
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
  life: number;
  maxLife: number;
  pierce: number;
  hitIds: Set<number>;
  returning?: boolean;
  orbitAngle?: number;
  orbitRadius?: number;
  isEnemy?: boolean;
}

export type HazardKind =
  | 'frenzy_pillar'
  | 'shabriri_pillar'
  | 'blood_vortex'
  | 'death_burst'
  | 'boss_slam'
  | 'boss_meteor';

export interface HazardState {
  id: number;
  kind: HazardKind;
  x: number;
  y: number;
  z: number;
  radius: number;
  damage: number;
  timer: number;
  delay: number;
  duration: number;
  triggered: boolean;
  tickTimer: number;
  ownerId: string;
}

export interface RuneGemState {
  id: number;
  x: number;
  y: number;
  z: number;
  value: number;
  tier: 0 | 1 | 2;
  magnetized?: boolean;
}

export interface ChestState {
  id: number;
  x: number;
  y: number;
  z: number;
}

export interface PropState {
  id: number;
  x: number;
  y: number;
  z: number;
  hp: number;
}

export interface PickupState {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  z: number;
  life: number;
}

export interface GraceZoneState {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  progress: number; // 0..1
  timeLeft: number;
}

export interface WorldObstacle {
  id: number;
  x: number;
  z: number;
  radius: number;
  height: number;
  kind: 'grace_altar' | 'pillar' | 'ruin_wall' | 'broken_arch';
  rotation: number;
}

export interface ClientInput {
  moveX: number;
  moveZ: number;
  yaw: number;
}

export interface GameEvent {
  type:
    | 'sfx'
    | 'attack'
    | 'damage'
    | 'death'
    | 'level_up'
    | 'chest_opened'
    | 'player_down'
    | 'player_revive'
    | 'boss_spawn'
    | 'miniboss_spawn'
    | 'victory'
    | 'defeat'
    | 'wave_banner'
    | 'pot_break'
    | 'pickup'
    | 'lightning_strike'
    | 'grace_complete';
  x?: number;
  y?: number;
  z?: number;
  amount?: number;
  isCrit?: boolean;
  isPlayer?: boolean;
  sfx?: string;
  playerId?: string;
  weaponId?: WeaponId;
  pickupKind?: PickupKind;
  targets?: { x: number; y: number; z: number }[];
  evolved?: boolean;
  bonusXp?: number;
  title?: string;
  subtitle?: string;
}

export interface SnapshotPlayer {
  id: string;
  name: string;
  classId: ClassId;
  x: number;
  y: number;
  z: number;
  facingX: number;
  facingZ: number;
  hp: number;
  maxHp: number;
  downed: boolean;
  reviveProgress: number;
  hitFlash: number;
  feverTimer: number;
  walkPhase: number;
  weapons: { id: WeaponId; level: number; evolved: boolean }[];
  talismans: { id: TalismanId; level: number }[];
  pendingChoices: UpgradeChoice[] | null;
  hasPickedLevelUp: boolean;
}

export interface SnapshotEnemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  radius: number;
  hitFlash: number;
  burn: boolean;
  stun: boolean;
  facingX: number;
  walkPhase: number;
  isMiniBoss: boolean;
  isBoss: boolean;
}

export interface SnapshotProjectile {
  id: number;
  kind: ProjectileKind;
  x: number;
  y: number;
  z: number;
  angle: number;
  radius: number;
  lifeRatio: number;
}

export interface SnapshotHazard {
  id: number;
  kind: HazardKind;
  x: number;
  y: number;
  z: number;
  radius: number;
  progress: number; // 0..1 warning or active
  triggered: boolean;
}

export interface SnapshotGem {
  id: number;
  x: number;
  y: number;
  z: number;
  tier: 0 | 1 | 2;
}

export interface SnapshotChest {
  id: number;
  x: number;
  y: number;
  z: number;
}

export interface SnapshotProp {
  id: number;
  x: number;
  y: number;
  z: number;
}

export interface SnapshotPickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  z: number;
}

export interface WorldSnapshot {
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
  enemies: SnapshotEnemy[];
  projectiles: SnapshotProjectile[];
  hazards: SnapshotHazard[];
  gems: SnapshotGem[];
  chests: SnapshotChest[];
  props: SnapshotProp[];
  pickups: SnapshotPickup[];
  graceZone: GraceZoneState | null;
}

export interface MetaProgress {
  runes: number;
  upgrades: Record<MetaUpgradeId, number>;
  stats: {
    runs: number;
    clears: number;
    totalKills: number;
    bestTimeSec: number;
  };
}
