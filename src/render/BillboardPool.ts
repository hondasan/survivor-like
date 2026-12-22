import * as THREE from 'three';
import { ENEMY_DEFS } from '../game/content';
import type { EnemyKind, SnapshotChest, SnapshotEnemy } from '../game/types';
import type { AssetLoader } from './AssetLoader';

interface EnemyEntry {
  group: THREE.Group;
  sprite: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  shadow: THREE.Mesh;
  aura?: THREE.Mesh;
  hpBg?: THREE.Mesh;
  hpFg?: THREE.Mesh;
  animMode: number;
}

interface ChestEntry {
  group: THREE.Group;
  sprite: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  shadow: THREE.Mesh;
  aura: THREE.Mesh;
}

// 敵用：Live2D風GPU頂点変形に十分な12x16多分割メッシュ
const SHARED_ENEMY_GEO = new THREE.PlaneGeometry(1, 1, 12, 16);
SHARED_ENEMY_GEO.translate(0, 0.5, 0);

const SHARED_CHEST_GEO = new THREE.PlaneGeometry(1, 1);
SHARED_CHEST_GEO.translate(0, 0.5, 0);

const SHARED_SHADOW_GEO = new THREE.CircleGeometry(0.5, 16);
SHARED_SHADOW_GEO.rotateX(-Math.PI / 2);

const SHARED_AURA_GEO = new THREE.RingGeometry(0.55, 0.85, 24);
SHARED_AURA_GEO.rotateX(-Math.PI / 2);

const SHARED_HP_BG_GEO = new THREE.PlaneGeometry(1, 0.14);
const SHARED_HP_FG_GEO = new THREE.PlaneGeometry(1, 0.1);

function getEnemyAnimMode(kind: EnemyKind): number {
  if (kind === 'rot_hound') return 1; // 四足疾走ギャロップ
  if (kind === 'wraith') return 2; // 翼の羽ばたき＋浮遊
  if (kind === 'monk' || kind === 'boss_godskin') return 3; // 法衣うねり・詠唱
  return 0; // 人型・重装ストライド＆スイング
}

const ENEMY_VERT = /* glsl */ `
  uniform float uPhase;
  uniform float uTime;
  uniform float uAnimMode;
  uniform float uHitFlash;
  uniform float uStun;
  uniform float uFlip;
  uniform float uIsBoss;

  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float h = uv.y;
    float side = uv.x - 0.5;
    float absSide = abs(side);

    // 種別ごとのLive2D風メッシュ変形
    if (uAnimMode < 0.5) {
      // 0: 人型・重装（左右交互のストライド + 呼吸膨らみ + 突進前傾 + 武器スイング）
      float lowerMask = smoothstep(0.46, 0.08, h) * smoothstep(0.0, 0.06, h);
      float leftWeight = smoothstep(0.08, -0.22, side);
      float rightWeight = smoothstep(-0.08, 0.22, side);
      float stride = sin(uPhase);
      pos.y += max(0.0, stride) * leftWeight * lowerMask * 0.085;
      pos.y += max(0.0, -stride) * rightWeight * lowerMask * 0.085;
      pos.x += stride * lowerMask * 0.045;

      // 胴体の呼吸膨らみ
      float chestMask = smoothstep(0.28, 0.58, h) * smoothstep(0.95, 0.65, h);
      pos.x *= 1.0 + sin(uTime * 2.6 + uPhase * 0.2) * 0.032 * chestMask;
      pos.y += sin(uTime * 2.6 + uPhase * 0.2) * 0.015 * chestMask;

      // 上半身の体重移動＆突進前傾
      float upperMask = smoothstep(0.32, 1.0, h);
      pos.x += sin(uPhase) * 0.062 * upperMask * (uIsBoss > 0.5 ? 0.8 : 1.0);
      pos.z += upperMask * (0.05 + sin(uPhase * 2.0) * 0.025);

      // 武器腕のスイングうねり
      float armMask = smoothstep(0.22, 0.48, absSide) * smoothstep(0.35, 0.72, h);
      pos.y += sin(uPhase + side * 3.0) * 0.055 * armMask;
    } else if (uAnimMode < 1.5) {
      // 1: 四足疾走（腐敗犬：胴体の伸縮ギャロップ + 前後脚の波打ち）
      float gallop = sin(uPhase * 1.45);
      float stretch = 1.0 + gallop * 0.095;
      pos.x *= stretch;
      pos.y *= 1.0 - gallop * 0.065;
      // 脚の蹴り出し波打ち
      float legWave = sin(uPhase * 1.45 - uv.x * 5.2);
      float legMask = smoothstep(0.45, 0.04, h);
      pos.x += legWave * 0.07 * legMask;
      pos.y += max(0.0, legWave) * 0.065 * legMask;
      // 跳躍アーク
      pos.y += abs(sin(uPhase * 0.72)) * 0.11;
    } else if (uAnimMode < 2.5) {
      // 2: 翼・浮遊（死儀礼の亡霊：左右の翼が羽ばたき滑らかに浮遊）
      float flap = sin(uTime * 6.2 + uPhase * 0.35);
      float wingMask = smoothstep(0.14, 0.48, absSide) * smoothstep(0.22, 0.65, h);
      pos.y += flap * 0.22 * wingMask;
      pos.z += abs(flap) * 0.08 * wingMask;
      // 滑らかな空中浮遊
      pos.y += 0.12 + sin(uTime * 2.8 + uPhase * 0.2) * 0.085;
      pos.x += cos(uTime * 1.7 + uPhase * 0.15) * 0.04 * h;
    } else {
      // 3: 法衣・詠唱（黒炎の僧兵・神肌の使徒：裾の波打ちと不気味なうねり）
      float sway = sin(uTime * 3.1 + h * 4.5 + uPhase * 0.25);
      float skirtMask = smoothstep(0.55, 0.0, h);
      pos.x += sway * 0.065 * skirtMask;
      // 上半身の詠唱伸長と蛇行
      float upperMask = smoothstep(0.35, 1.0, h);
      pos.x += sin(uTime * 2.1 + uPhase * 0.3) * 0.055 * upperMask;
      pos.y *= 1.0 + sin(uTime * 2.8 + uPhase * 0.2) * 0.038;
    }

    // 被弾時ののけぞり＆一瞬のスカッシュ
    if (uHitFlash > 0.05) {
      float recoil = uHitFlash;
      pos.y *= 1.0 - recoil * 0.09;
      pos.x *= 1.0 + recoil * 0.09;
      pos.x -= uFlip * recoil * 0.08 * h;
      pos.z -= recoil * 0.16 * h;
    }

    // スタン時の小刻みな震え
    if (uStun > 0.5) {
      pos.x += sin(uTime * 48.0) * 0.035 * h;
    }

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const ENEMY_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uHitFlash;
  uniform float uBurn;
  uniform float uStun;

  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.14) discard;

    vec3 col = tex.rgb * vec3(0.92, 0.89, 0.85);

    if (uBurn > 0.5) {
      float flicker = 0.5 + 0.5 * sin(uTime * 16.0 + vUv.y * 12.0);
      col = mix(col, vec3(0.55, 0.44, 0.78), 0.38 * flicker);
    }
    if (uStun > 0.5) {
      col = mix(col, vec3(1.0, 0.82, 0.45), 0.32);
    }
    if (uHitFlash > 0.08) {
      col = mix(col, vec3(1.0, 0.94, 0.9), uHitFlash * 0.82);
    }

    gl_FragColor = vec4(col, tex.a);
  }
`;

/**
 * 敵10種（Nano Banana油絵のLive2D風GPUメッシュ変形）と宝箱を描画管理するプール。
 * プレイヤー＆協力霊は PlayerRigPool へ移譲済み。
 */
export class BillboardPool {
  private root: THREE.Group;
  private assets: AssetLoader;
  private enemies = new Map<number, EnemyEntry>();
  private chests = new Map<number, ChestEntry>();
  private shadowMat: THREE.MeshBasicMaterial;
  private chestAuraMat: THREE.MeshBasicMaterial;
  private bossAuraMat: THREE.MeshBasicMaterial;
  private hpBgMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, assets: AssetLoader) {
    this.root = new THREE.Group();
    this.assets = assets;
    scene.add(this.root);

    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x050404,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.chestAuraMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.bossAuraMat = new THREE.MeshBasicMaterial({
      color: 0xa62626,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.hpBgMat = new THREE.MeshBasicMaterial({
      color: 0x160f0f,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
  }

  private createEnemyEntry(enemy: SnapshotEnemy): EnemyEntry {
    const def = ENEMY_DEFS[enemy.kind];
    const animMode = getEnemyAnimMode(enemy.kind);
    const group = new THREE.Group();

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.assets.getTexture(def.spriteKey) },
        uPhase: { value: enemy.walkPhase },
        uTime: { value: 0 },
        uAnimMode: { value: animMode },
        uHitFlash: { value: 0 },
        uBurn: { value: 0 },
        uStun: { value: 0 },
        uFlip: { value: 1 },
        uIsBoss: { value: enemy.isBoss || enemy.isMiniBoss ? 1 : 0 },
      },
      vertexShader: ENEMY_VERT,
      fragmentShader: ENEMY_FRAG,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: true,
    });

    const sprite = new THREE.Mesh(SHARED_ENEMY_GEO, mat);
    group.add(sprite);

    const shadow = new THREE.Mesh(SHARED_SHADOW_GEO, this.shadowMat);
    shadow.position.y = 0.04;
    group.add(shadow);

    let aura: THREE.Mesh | undefined;
    if (enemy.isMiniBoss || enemy.isBoss) {
      aura = new THREE.Mesh(SHARED_AURA_GEO, this.bossAuraMat);
      aura.position.y = 0.06;
      group.add(aura);
    }

    let hpBg: THREE.Mesh | undefined;
    let hpFg: THREE.Mesh | undefined;
    if (enemy.isMiniBoss) {
      hpBg = new THREE.Mesh(SHARED_HP_BG_GEO, this.hpBgMat);
      hpFg = new THREE.Mesh(
        SHARED_HP_FG_GEO,
        new THREE.MeshBasicMaterial({ color: 0xc2352c, depthWrite: false })
      );
      group.add(hpBg, hpFg);
    }

    this.root.add(group);
    return { group, sprite, mat, shadow, aura, hpBg, hpFg, animMode };
  }

  private createChestEntry(): ChestEntry {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      map: this.assets.getTexture('obj_chest'),
      transparent: true,
      alphaTest: 0.14,
      side: THREE.DoubleSide,
    });
    const sprite = new THREE.Mesh(SHARED_CHEST_GEO, mat);
    group.add(sprite);

    const shadow = new THREE.Mesh(SHARED_SHADOW_GEO, this.shadowMat);
    shadow.position.y = 0.04;
    group.add(shadow);

    const aura = new THREE.Mesh(SHARED_AURA_GEO, this.chestAuraMat);
    aura.position.y = 0.06;
    group.add(aura);

    this.root.add(group);
    return { group, sprite, mat, shadow, aura };
  }

  sync(
    camera: THREE.Camera,
    focusX: number,
    focusZ: number,
    enemies: SnapshotEnemy[],
    chests: SnapshotChest[],
    time: number
  ): void {
    const camYaw = Math.atan2(camera.position.x - focusX, camera.position.z - focusZ);

    // 敵更新
    const activeEnemyIds = new Set<number>();
    for (const e of enemies) {
      activeEnemyIds.add(e.id);
      const def = ENEMY_DEFS[e.kind];
      let entry = this.enemies.get(e.id);
      if (!entry) {
        entry = this.createEnemyEntry(e);
        this.enemies.set(e.id, entry);
      }

      const aspect = this.assets.getAspectRatio(def.spriteKey);
      const h = def.height;
      const w = h * aspect;
      const flip = e.facingX < 0 ? -1 : 1;

      entry.group.position.set(e.x, e.y, e.z);
      entry.sprite.rotation.y = camYaw;
      entry.sprite.scale.set(w * flip, h, Math.max(1, h * 0.45));

      const u = entry.mat.uniforms;
      u.uPhase.value = e.walkPhase;
      u.uTime.value = time;
      u.uHitFlash.value = e.hitFlash;
      u.uBurn.value = e.burn ? 1 : 0;
      u.uStun.value = e.stun ? 1 : 0;
      u.uFlip.value = flip;

      entry.shadow.scale.set(e.radius * 2.1, 1, e.radius * 2.1);

      if (entry.aura) {
        const sc = e.radius * 1.45;
        entry.aura.scale.set(sc, 1, sc);
      }

      if (entry.hpBg && entry.hpFg) {
        const ratio = Math.max(0.01, e.hp / Math.max(1, e.maxHp));
        const barW = e.radius * 2.1;
        entry.hpBg.position.set(0, h + 0.55, 0);
        entry.hpBg.rotation.y = camYaw;
        entry.hpBg.scale.set(barW, 1, 1);
        entry.hpFg.position.set(0, h + 0.55, 0.01);
        entry.hpFg.rotation.y = camYaw;
        entry.hpFg.scale.set(barW * ratio * 0.96, 1, 1);
      }
    }
    for (const [id, entry] of this.enemies) {
      if (!activeEnemyIds.has(id)) {
        this.root.remove(entry.group);
        entry.mat.dispose();
        if (entry.hpFg) (entry.hpFg.material as THREE.Material).dispose();
        this.enemies.delete(id);
      }
    }

    // 宝箱更新
    const activeChestIds = new Set<number>();
    for (const c of chests) {
      activeChestIds.add(c.id);
      let entry = this.chests.get(c.id);
      if (!entry) {
        entry = this.createChestEntry();
        this.chests.set(c.id, entry);
      }
      const aspect = this.assets.getAspectRatio('obj_chest');
      const h = 2.05;
      entry.group.position.set(c.x, c.y, c.z);
      entry.sprite.position.y = Math.sin(time * 3.0) * 0.16;
      entry.sprite.rotation.y = camYaw;
      entry.sprite.scale.set(h * aspect, h, 1);
      entry.shadow.scale.set(1.6, 1, 1.6);
      const p = 1.65 + Math.sin(time * 4.5) * 0.25;
      entry.aura.scale.set(p, 1, p);
    }
    for (const [id, entry] of this.chests) {
      if (!activeChestIds.has(id)) {
        this.root.remove(entry.group);
        entry.mat.dispose();
        this.chests.delete(id);
      }
    }
  }
}
