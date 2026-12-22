import type {
  ClassId,
  EnemyKind,
  MetaUpgradeId,
  TalismanId,
  WeaponId,
} from './types';

export interface ClassDef {
  id: ClassId;
  name: string;
  englishName: string;
  role: string;
  description: string;
  startWeapon: WeaponId;
  baseHp: number;
  baseSpeed: number;
  baseArmor: number;
  damageMult: number;
  cooldownMult: number;
  areaMult: number;
  regenPerSec: number;
  spriteKey: string;
}

export const CLASSES: Record<ClassId, ClassDef> = {
  vagabond: {
    id: 'vagabond',
    name: '放浪騎士',
    englishName: 'VAGABOND',
    role: '堅実な近接型',
    description: '高めの生命力と重装の護りを備え、大剣の薙ぎ払いで敵群を弾き返す。',
    startWeapon: 'greatsword',
    baseHp: 135,
    baseSpeed: 7.4,
    baseArmor: 0.14,
    damageMult: 1.05,
    cooldownMult: 1.0,
    areaMult: 1.0,
    regenPerSec: 0.4,
    spriteKey: 'player_vagabond',
  },
  astrologer: {
    id: 'astrologer',
    name: '星見',
    englishName: 'ASTROLOGER',
    role: '遠距離手数型',
    description: '冷却時間の短縮に優れ、輝石の魔術弾を絶え間なく放ち遠方から殲滅する。',
    startWeapon: 'glintstone',
    baseHp: 95,
    baseSpeed: 7.8,
    baseArmor: 0.04,
    damageMult: 1.0,
    cooldownMult: 0.88,
    areaMult: 1.0,
    regenPerSec: 0.25,
    spriteKey: 'player_astrologer',
  },
  prophet: {
    id: 'prophet',
    name: '預言者',
    englishName: 'PROPHET',
    role: '範囲・支援型',
    description: '広い攻撃範囲と穏やかな自然回復を持ち、黄金の輪光で戦場を制圧する。',
    startWeapon: 'discus',
    baseHp: 110,
    baseSpeed: 7.5,
    baseArmor: 0.08,
    damageMult: 1.0,
    cooldownMult: 0.96,
    areaMult: 1.15,
    regenPerSec: 1.2,
    spriteKey: 'player_prophet',
  },
};

export const CLASS_LIST: ClassDef[] = [
  CLASSES.vagabond,
  CLASSES.astrologer,
  CLASSES.prophet,
];

export interface WeaponDef {
  id: WeaponId;
  name: string;
  evolvedName: string;
  description: string;
  evolvedDescription: string;
  pairTalisman: TalismanId;
  baseCooldown: number;
  baseDamage: number;
  baseRadius: number;
  iconKey: string;
  maxLevel: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  greatsword: {
    id: 'greatsword',
    name: '大剣の薙ぎ払い',
    evolvedName: '神狩りの黒炎大剣',
    description: '最寄りの敵へ向けて重厚な弧状斬撃を放ち、群れを吹き飛ばす。',
    evolvedDescription: '360度の黒炎斬撃を放ち、触れた敵を持続的な黒炎で焼き切る。',
    pairTalisman: 'crimson_amber',
    baseCooldown: 1.12,
    baseDamage: 36,
    baseRadius: 4.5,
    iconKey: 'icon_greatsword',
    maxLevel: 5,
  },
  glintstone: {
    id: 'glintstone',
    name: '輝石のつぶて',
    evolvedName: 'ほうき星アズール連弾',
    description: '最寄りの敵へ向けて高速の輝石魔術弾を連射する。',
    evolvedDescription: '群れを貫き続ける極太の輝石流星を連続発射する。',
    pairTalisman: 'radagon_icon',
    baseCooldown: 0.72,
    baseDamage: 22,
    baseRadius: 0.78,
    iconKey: 'icon_glintstone',
    maxLevel: 5,
  },
  discus: {
    id: 'discus',
    name: '黄金の輪光',
    evolvedName: '三なる光輪',
    description: '敵を貫通して手元に戻る黄金の光輪を投げ放つ。',
    evolvedDescription: '巨大な3連光輪が回転しながら往復し、多段ヒットを与える。',
    pairTalisman: 'erdtree_favor',
    baseCooldown: 1.65,
    baseDamage: 30,
    baseRadius: 1.5,
    iconKey: 'icon_discus',
    maxLevel: 5,
  },
  bell: {
    id: 'bell',
    name: '霊呼びの鐘',
    evolvedName: 'ティシーの黒き刃霊',
    description: '周囲を周回するはぐれ狼の霊体を呼び出し、接近する敵を払う。',
    evolvedDescription: '高速周回する死の霊刃となり、命中ごとに死のルーン爆発を起こす。',
    pairTalisman: 'green_turtle',
    baseCooldown: 3.6,
    baseDamage: 17,
    baseRadius: 1.05,
    iconKey: 'icon_bell',
    maxLevel: 5,
  },
  frenzy: {
    id: 'frenzy',
    name: '狂い火の迸り',
    evolvedName: 'シャブリリの叫び',
    description: '近くの密集地帯へ天から狂い火の柱を落とす。',
    evolvedDescription: '広範囲に連続火柱を降り注がせ、敵を一時的に硬直させる。',
    pairTalisman: 'flock_canvas',
    baseCooldown: 2.6,
    baseDamage: 40,
    baseRadius: 3.0,
    iconKey: 'icon_frenzy',
    maxLevel: 5,
  },
  blood: {
    id: 'blood',
    name: '血の斬撃',
    evolvedName: '屍山血河の血嵐',
    description: '範囲内で最も強靭な敵へ鋭い血の刃を飛ばす。',
    evolvedDescription: '着弾点に血の渦を呼び起こし、敵を蝕みながら僅かにHPを奪う。',
    pairTalisman: 'gold_scarab',
    baseCooldown: 1.75,
    baseDamage: 32,
    baseRadius: 1.15,
    iconKey: 'icon_blood',
    maxLevel: 5,
  },
};

export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];

export interface TalismanDef {
  id: TalismanId;
  name: string;
  description: string;
  shortBonus: string;
  pairWeapon: WeaponId;
  symbol: string;
  maxLevel: number;
}

export const TALISMANS: Record<TalismanId, TalismanDef> = {
  crimson_amber: {
    id: 'crimson_amber',
    name: '緋琥珀のメダリオン',
    description: '最大HPが段階ごとに上昇し、生命の余力が増す。',
    shortBonus: '最大HP +25 / Lv',
    pairWeapon: 'greatsword',
    symbol: '◆',
    maxLevel: 5,
  },
  radagon_icon: {
    id: 'radagon_icon',
    name: 'ラダゴンの肖像',
    description: '全武器のクールダウンが短縮され、攻撃の手数が増える。',
    shortBonus: 'CD短縮 +7% / Lv',
    pairWeapon: 'glintstone',
    symbol: '✦',
    maxLevel: 5,
  },
  erdtree_favor: {
    id: 'erdtree_favor',
    name: '黄金樹の恩寵',
    description: '全武器の攻撃範囲と判定が広がり、群れを捌きやすくなる。',
    shortBonus: '攻撃範囲 +10% / Lv',
    pairWeapon: 'discus',
    symbol: '☼',
    maxLevel: 5,
  },
  green_turtle: {
    id: 'green_turtle',
    name: '緑亀のタリスマン',
    description: '移動速度と自然回復が高まり、包囲網を抜けやすくなる。',
    shortBonus: '移動速度 +8% / Lv',
    pairWeapon: 'bell',
    symbol: '◈',
    maxLevel: 5,
  },
  flock_canvas: {
    id: 'flock_canvas',
    name: '集う信徒の誓布',
    description: 'すべての攻撃の威力が底上げされる。',
    shortBonus: '攻撃力 +12% / Lv',
    pairWeapon: 'frenzy',
    symbol: '✧',
    maxLevel: 5,
  },
  gold_scarab: {
    id: 'gold_scarab',
    name: '金のスカラベ',
    description: 'ルーン獲得量と吸引範囲が増加し、成長が加速する。',
    shortBonus: 'ルーン・吸引 +15% / Lv',
    pairWeapon: 'blood',
    symbol: '⬡',
    maxLevel: 5,
  },
};

export const TALISMAN_IDS = Object.keys(TALISMANS) as TalismanId[];

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  height: number;
  xp: number;
  spriteKey: string;
  isMiniBoss?: boolean;
  isBoss?: boolean;
  isScarab?: boolean;
  ranged?: boolean;
}

export const ENEMY_DEFS: Record<EnemyKind, EnemyDef> = {
  hollow: {
    kind: 'hollow',
    name: 'さまよう亡者',
    hp: 18,
    speed: 3.2,
    damage: 9,
    radius: 0.72,
    height: 2.35,
    xp: 9,
    spriteKey: 'enemy_hollow',
  },
  rot_hound: {
    kind: 'rot_hound',
    name: '腐敗犬',
    hp: 15,
    speed: 4.85,
    damage: 11,
    radius: 0.68,
    height: 1.75,
    xp: 11,
    spriteKey: 'enemy_rot_hound',
  },
  soldier: {
    kind: 'soldier',
    name: 'ゴドリック兵',
    hp: 44,
    speed: 3.4,
    damage: 14,
    radius: 0.8,
    height: 2.7,
    xp: 18,
    spriteKey: 'enemy_soldier',
  },
  omen: {
    kind: 'omen',
    name: '忌み子',
    hp: 155,
    speed: 2.7,
    damage: 24,
    radius: 1.15,
    height: 3.55,
    xp: 32,
    spriteKey: 'enemy_omen',
  },
  monk: {
    kind: 'monk',
    name: '黒炎の僧兵',
    hp: 88,
    speed: 2.95,
    damage: 16,
    radius: 0.82,
    height: 2.9,
    xp: 24,
    spriteKey: 'enemy_monk',
    ranged: true,
  },
  wraith: {
    kind: 'wraith',
    name: '死儀礼の亡霊',
    hp: 112,
    speed: 4.05,
    damage: 22,
    radius: 0.9,
    height: 3.1,
    xp: 28,
    spriteKey: 'enemy_wraith',
  },
  boss_crucible: {
    kind: 'boss_crucible',
    name: '坩堝の騎士の影',
    hp: 1200,
    speed: 3.5,
    damage: 32,
    radius: 1.45,
    height: 4.7,
    xp: 180,
    spriteKey: 'boss_crucible',
    isMiniBoss: true,
  },
  boss_scion: {
    kind: 'boss_scion',
    name: '接ぎ木の貴公子',
    hp: 2100,
    speed: 3.9,
    damage: 36,
    radius: 1.65,
    height: 5.1,
    xp: 260,
    spriteKey: 'boss_scion',
    isMiniBoss: true,
  },
  boss_godskin: {
    kind: 'boss_godskin',
    name: '神肌の使徒',
    hp: 3000,
    speed: 4.2,
    damage: 40,
    radius: 1.55,
    height: 5.0,
    xp: 340,
    spriteKey: 'boss_godskin',
    isMiniBoss: true,
    ranged: true,
  },
  boss_demigod: {
    kind: 'boss_demigod',
    name: '黄金樹の化身・星砕きの将',
    hp: 9500,
    speed: 3.55,
    damage: 48,
    radius: 2.35,
    height: 7.4,
    xp: 1200,
    spriteKey: 'boss_demigod',
    isBoss: true,
  },
  gold_scarab: {
    kind: 'gold_scarab',
    name: '黄金スカラベ',
    hp: 85,
    speed: 5.4,
    damage: 0,
    radius: 0.9,
    height: 1.75,
    xp: 220,
    spriteKey: 'enemy_scarab',
    isScarab: true,
  },
};

export const ENEMY_KIND_LIST: EnemyKind[] = [
  'hollow',
  'rot_hound',
  'soldier',
  'omen',
  'monk',
  'wraith',
  'boss_crucible',
  'boss_scion',
  'boss_godskin',
  'boss_demigod',
  'gold_scarab',
];

export interface WaveDef {
  startSec: number;
  spawnInterval: number;
  batchSize: number;
  hpScale: number;
  pool: { kind: EnemyKind; weight: number }[];
  banner?: string;
}

export const WAVES: WaveDef[] = [
  {
    startSec: 0,
    spawnInterval: 0.76,
    batchSize: 5,
    hpScale: 1.0,
    pool: [
      { kind: 'hollow', weight: 7 },
      { kind: 'rot_hound', weight: 3 },
    ],
  },
  {
    startSec: 90,
    spawnInterval: 0.92,
    batchSize: 4,
    hpScale: 1.25,
    pool: [
      { kind: 'hollow', weight: 5 },
      { kind: 'rot_hound', weight: 3 },
      { kind: 'soldier', weight: 2 },
    ],
    banner: '荒野に軍勢の足音が響く',
  },
  {
    startSec: 180,
    spawnInterval: 0.85,
    batchSize: 5,
    hpScale: 1.5,
    pool: [
      { kind: 'hollow', weight: 3 },
      { kind: 'rot_hound', weight: 3 },
      { kind: 'soldier', weight: 4 },
      { kind: 'monk', weight: 2 },
    ],
  },
  {
    startSec: 270,
    spawnInterval: 0.78,
    batchSize: 6,
    hpScale: 1.85,
    pool: [
      { kind: 'soldier', weight: 4 },
      { kind: 'omen', weight: 2 },
      { kind: 'monk', weight: 2 },
      { kind: 'wraith', weight: 2 },
    ],
    banner: '亡者の大群が押し寄せる',
  },
  {
    startSec: 420,
    spawnInterval: 0.68,
    batchSize: 7,
    hpScale: 2.3,
    pool: [
      { kind: 'soldier', weight: 3 },
      { kind: 'omen', weight: 3 },
      { kind: 'monk', weight: 2 },
      { kind: 'wraith', weight: 4 },
    ],
    banner: '死の気が狭間を覆い始めた',
  },
  {
    startSec: 540,
    spawnInterval: 0.65,
    batchSize: 7,
    hpScale: 2.7,
    pool: [
      { kind: 'omen', weight: 3 },
      { kind: 'monk', weight: 3 },
      { kind: 'wraith', weight: 5 },
      { kind: 'rot_hound', weight: 2 },
    ],
  },
];

export const MINIBOSS_SCHEDULE: { timeSec: number; kind: EnemyKind }[] = [
  { timeSec: 180, kind: 'boss_crucible' },
  { timeSec: 360, kind: 'boss_scion' },
  { timeSec: 510, kind: 'boss_godskin' },
];

export const FINAL_BOSS_TIME_SEC = 600;
export const MAX_ENEMIES = 250;

export interface MetaUpgradeDef {
  id: MetaUpgradeId;
  name: string;
  description: string;
  bonusText: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
}

export const META_UPGRADES: MetaUpgradeDef[] = [
  {
    id: 'vigor',
    name: '生命力',
    description: '初期最大HPを高める',
    bonusText: '+15 HP / Lv',
    maxLevel: 5,
    baseCost: 120,
    costStep: 110,
  },
  {
    id: 'might',
    name: '筋力・知力',
    description: '全攻撃の威力を高める',
    bonusText: '+8% 威力 / Lv',
    maxLevel: 5,
    baseCost: 140,
    costStep: 130,
  },
  {
    id: 'endurance',
    name: '持久力',
    description: '移動速度を高める',
    bonusText: '+5% 速度 / Lv',
    maxLevel: 5,
    baseCost: 120,
    costStep: 110,
  },
  {
    id: 'mind',
    name: '精神力',
    description: '武器のクールダウンを短縮',
    bonusText: '+5% 短縮 / Lv',
    maxLevel: 5,
    baseCost: 150,
    costStep: 140,
  },
  {
    id: 'arcane',
    name: '神秘',
    description: 'ルーン獲得量と吸引範囲を拡大',
    bonusText: '+12% 獲得・吸引 / Lv',
    maxLevel: 5,
    baseCost: 130,
    costStep: 120,
  },
  {
    id: 'grace',
    name: '黄金の加護',
    description: '自然回復と協力蘇生速度を高める',
    bonusText: '+20% 回復・蘇生 / Lv',
    maxLevel: 5,
    baseCost: 140,
    costStep: 130,
  },
];

export function getMetaUpgradeCost(def: MetaUpgradeDef, currentLevel: number): number {
  return def.baseCost + currentLevel * def.costStep;
}

export function createEmptyMetaLevels(): Record<MetaUpgradeId, number> {
  return {
    vigor: 0,
    might: 0,
    endurance: 0,
    mind: 0,
    arcane: 0,
    grace: 0,
  };
}
