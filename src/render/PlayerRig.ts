import * as THREE from 'three';
import type { ClassId, SnapshotPlayer, WeaponId } from '../game/types';
import type { AssetLoader } from './AssetLoader';

type AttackAnimKind = 'slash' | 'cast' | 'throw';

function shortestAngleDiff(from: number, to: number): number {
  const diff = to - from;
  return Math.atan2(Math.sin(diff), Math.cos(diff));
}

function createCapeMaterial(color: number, isAlly: boolean): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.88,
    metalness: 0.08,
    side: THREE.DoubleSide,
    emissive: isAlly ? new THREE.Color(0xb0842c) : new THREE.Color(0x000000),
    emissiveIntensity: isAlly ? 0.55 : 0,
    transparent: isAlly,
    opacity: isAlly ? 0.86 : 1,
  });
}

function createMetalMaterial(
  color: number,
  metalness: number,
  roughness: number,
  isAlly: boolean
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    emissive: isAlly ? new THREE.Color(0xb0842c) : new THREE.Color(0x000000),
    emissiveIntensity: isAlly ? 0.55 : 0,
    transparent: isAlly,
    opacity: isAlly ? 0.86 : 1,
  });
}

interface RigBones {
  root: THREE.Group;
  body: THREE.Group;
  pelvis: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  capeChain: THREE.Group[];
  leftShoulder: THREE.Group;
  leftUpperArm: THREE.Group;
  leftForearm: THREE.Group;
  leftHand: THREE.Group;
  rightShoulder: THREE.Group;
  rightUpperArm: THREE.Group;
  rightForearm: THREE.Group;
  rightHand: THREE.Group;
  weaponMount: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  floatingAccent?: THREE.Object3D;
}

const SHARED_SHADOW_GEO = new THREE.CircleGeometry(0.75, 20);
SHARED_SHADOW_GEO.rotateX(-Math.PI / 2);

const SHARED_AURA_GEO = new THREE.RingGeometry(0.62, 0.9, 28);
SHARED_AURA_GEO.rotateX(-Math.PI / 2);

const SHARED_REVIVE_GEO = new THREE.RingGeometry(0.95, 1.18, 32);
SHARED_REVIVE_GEO.rotateX(-Math.PI / 2);

/**
 * 3素性専用の多関節3Dプレイヤーリグ。
 * ローカル座標規約（右手系）:
 *   前方 = -Z, 上方 = +Y, 右方 = +X
 *   ・hip.rotation.x > 0 : 太ももが前方(-Z)へ上がる
 *   ・knee.rotation.x <= 0 : 膝が後方(+Z)へ曲がる（逆関節防止）
 *   ・shoulder.rotation.x > 0 : 腕が前方(-Z)へ上がる
 *   ・forearm.rotation.x >= 0 : 肘が前方(-Z)へ曲がる
 *   ・pelvis.rotation.x < 0 : 胴体の前傾
 *   ・capeSeg.rotation.x <= 0 : 背中マントが後方(+Z)へなびく
 */
export class PlayerRig {
  readonly group: THREE.Group;
  readonly classId: ClassId;
  readonly isAlly: boolean;

  private bones: RigBones;
  private allMaterials: THREE.MeshStandardMaterial[] = [];
  private baseEmissive: { mat: THREE.MeshStandardMaterial; color: THREE.Color; intensity: number }[] = [];
  private shadow: THREE.Mesh;
  private aura: THREE.Mesh;
  private reviveRing: THREE.Mesh;
  private graceSprite: THREE.Sprite;

  // アニメーション状態
  private initializedPos = false;
  private prevX = 0;
  private prevZ = 0;
  private currentYaw = 0;
  private yawVel = 0;
  private smoothSpeed = 0;
  private gaitPhase = 0;
  private idleTime = Math.random() * Math.PI * 2;
  private bankRoll = 0;
  private downBlend = 0;

  // 4段チェーンマント物理
  private capePitch = [0, 0, 0, 0];
  private capePitchVel = [0, 0, 0, 0];
  private capeRoll = [0, 0, 0, 0];
  private capeRollVel = [0, 0, 0, 0];

  // 攻撃モーション
  private attackTimer = -1;
  private attackDuration = 0.42;
  private attackKind: AttackAnimKind = 'slash';

  constructor(classId: ClassId, isAlly: boolean, assets: AssetLoader) {
    this.classId = classId;
    this.isAlly = isAlly;
    this.group = new THREE.Group();

    this.bones = this.buildRig(classId, isAlly);
    this.group.add(this.bones.root);

    // マテリアル基準エミッシブ記憶
    for (const mat of this.allMaterials) {
      this.baseEmissive.push({
        mat,
        color: mat.emissive.clone(),
        intensity: mat.emissiveIntensity,
      });
    }

    // 丸影
    this.shadow = new THREE.Mesh(
      SHARED_SHADOW_GEO,
      new THREE.MeshBasicMaterial({
        color: 0x050404,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      })
    );
    this.shadow.position.y = 0.04;
    this.group.add(this.shadow);

    // 足元オーラリング
    this.aura = new THREE.Mesh(
      SHARED_AURA_GEO,
      new THREE.MeshBasicMaterial({
        color: isAlly ? 0xffd778 : 0xc8a96e,
        transparent: true,
        opacity: isAlly ? 0.68 : 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.aura.position.y = 0.06;
    this.group.add(this.aura);

    // 蘇生進行リング
    this.reviveRing = new THREE.Mesh(
      SHARED_REVIVE_GEO,
      new THREE.MeshBasicMaterial({
        color: 0x8be2ff,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.reviveRing.position.y = 0.08;
    this.reviveRing.visible = false;
    this.group.add(this.reviveRing);

    // ダウン時の祝福霊碑スプライト
    this.graceSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: assets.getTexture('obj_grace'),
        transparent: true,
        depthWrite: false,
        opacity: 0.92,
      })
    );
    this.graceSprite.scale.set(2.0, 2.4, 1);
    this.graceSprite.position.y = 2.0;
    this.graceSprite.visible = false;
    this.group.add(this.graceSprite);
  }

  private trackMat<T extends THREE.MeshStandardMaterial>(mat: T): T {
    this.allMaterials.push(mat);
    return mat;
  }

  private buildRig(classId: ClassId, isAlly: boolean): RigBones {
    const isVagabond = classId === 'vagabond';
    const isAstro = classId === 'astrologer';

    // 素性別パレット
    const armorColor = isVagabond ? 0x5c5b58 : isAstro ? 0x262d48 : 0x7e6d52;
    const secondaryColor = isVagabond ? 0x3b352d : isAstro ? 0x1b2136 : 0x5f5039;
    const trimColor = 0xb89652;
    const capeColor = isVagabond ? 0x4f4539 : isAstro ? 0x232b4a : 0x8c7752;
    const darkLeather = 0x2a2119;

    const primaryMat = this.trackMat(
      createMetalMaterial(armorColor, isVagabond ? 0.72 : 0.14, isVagabond ? 0.38 : 0.84, isAlly)
    );
    const secondaryMat = this.trackMat(
      createMetalMaterial(secondaryColor, isVagabond ? 0.45 : 0.1, isVagabond ? 0.56 : 0.88, isAlly)
    );
    const trimMat = this.trackMat(createMetalMaterial(trimColor, 0.84, 0.3, isAlly));
    const leatherMat = this.trackMat(createMetalMaterial(darkLeather, 0.12, 0.78, isAlly));
    const capeMat = this.trackMat(createCapeMaterial(capeColor, isAlly));

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const pelvis = new THREE.Group();
    pelvis.position.y = 1.16;
    body.add(pelvis);

    // 腰・ベルト
    const hipBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.28), secondaryMat);
    hipBox.position.y = 0.02;
    pelvis.add(hipBox);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.09, 0.31), leatherMat);
    belt.position.y = 0.09;
    pelvis.add(belt);

    const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.04), trimMat);
    beltBuckle.position.set(0, 0.09, -0.16);
    pelvis.add(beltBuckle);

    // タセット/スカート（素性別）
    if (isVagabond) {
      for (const side of [-1, 1]) {
        const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.32, 0.26), primaryMat);
        tasset.position.set(side * 0.22, -0.16, 0.01);
        tasset.rotation.z = side * 0.14;
        pelvis.add(tasset);
      }
      const backSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.06), secondaryMat);
      backSkirt.position.set(0, -0.18, 0.14);
      backSkirt.rotation.x = -0.12;
      pelvis.add(backSkirt);
    } else {
      // 星見・預言者のロングローブ裾
      const robeSkirt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.42, 0.72, 10),
        primaryMat
      );
      robeSkirt.position.y = -0.3;
      pelvis.add(robeSkirt);

      const robeTrim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.405, 0.425, 0.07, 10),
        trimMat
      );
      robeTrim.position.y = -0.62;
      pelvis.add(robeTrim);
    }

    // 脊椎・胴体
    const spine = new THREE.Group();
    spine.position.y = 0.14;
    pelvis.add(spine);

    const torso = new THREE.Mesh(
      isVagabond
        ? new THREE.BoxGeometry(0.54, 0.62, 0.32)
        : new THREE.CylinderGeometry(0.27, 0.24, 0.64, 10),
      primaryMat
    );
    torso.position.y = 0.31;
    spine.add(torso);

    // 背面ディテール（後ろ姿の格好良さ強化）
    if (isVagabond) {
      const backPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.46, 0.08), primaryMat);
      backPlate.position.set(0, 0.35, 0.16);
      spine.add(backPlate);

      const spineTrim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.04), trimMat);
      spineTrim.position.set(0, 0.35, 0.2);
      spine.add(spineTrim);

      // 背中の斜め大剣鞘
      const scabbard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.05, 0.06), leatherMat);
      scabbard.position.set(-0.04, 0.28, 0.24);
      scabbard.rotation.z = -0.58;
      spine.add(scabbard);
      const scabbardTip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.07), trimMat);
      scabbardTip.position.set(-0.31, -0.17, 0.24);
      scabbardTip.rotation.z = -0.58;
      spine.add(scabbardTip);
    } else if (isAstro) {
      const backSash = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.56, 0.04), trimMat);
      backSash.position.set(0, 0.3, 0.24);
      spine.add(backSash);
    } else {
      // 預言者：巨大な木鉄の車輪首輪（後ろ姿の象徴）
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(0, 0.66, 0.04);
      wheelGroup.rotation.x = 0.26;
      const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.048, 8, 18), leatherMat);
      wheelGroup.add(wheelRim);
      const wheelBand = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.022, 6, 18), trimMat);
      wheelBand.position.z = 0.04;
      wheelGroup.add(wheelBand);
      for (let i = 0; i < 6; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.68, 0.032), leatherMat);
        spoke.rotation.z = (Math.PI * i) / 6;
        wheelGroup.add(spoke);
      }
      spine.add(wheelGroup);
    }

    // 頭部（兜 / フード）
    const head = new THREE.Group();
    head.position.set(0, 0.68, 0);
    spine.add(head);

    if (isVagabond) {
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), primaryMat);
      helm.position.y = 0.16;
      helm.scale.set(0.95, 1.12, 1.05);
      head.add(helm);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.14), secondaryMat);
      visor.position.set(0, 0.15, -0.17);
      head.add(visor);

      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.34), trimMat);
      crest.position.set(0, 0.33, 0.02);
      crest.rotation.x = -0.15;
      head.add(crest);

      const neckCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.14, 10), secondaryMat);
      neckCollar.position.y = 0.02;
      head.add(neckCollar);
    } else if (isAstro) {
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.56, 10), primaryMat);
      hood.position.set(0, 0.24, 0.05);
      hood.rotation.x = 0.28;
      head.add(hood);

      const hoodTrim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.026, 8, 16), trimMat);
      hoodTrim.position.set(0, 0.1, 0.02);
      hoodTrim.rotation.x = Math.PI / 2;
      head.add(hoodTrim);

      const headInner = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), leatherMat);
      headInner.position.set(0, 0.15, -0.02);
      head.add(headInner);
    } else {
      const headShape = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), secondaryMat);
      headShape.position.y = 0.16;
      head.add(headShape);

      const blindfold = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.036, 6, 14), leatherMat);
      blindfold.position.set(0, 0.19, 0);
      blindfold.rotation.x = Math.PI / 2;
      head.add(blindfold);

      const cowl = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.44, 10), primaryMat);
      cowl.position.set(0, 0.24, 0.06);
      cowl.rotation.x = 0.35;
      head.add(cowl);
    }

    // 4段チェーンマント（後ろ姿の主役）
    const capeChain: THREE.Group[] = [];
    let parentObj: THREE.Object3D = spine;
    const segLengths = [0.34, 0.36, 0.38, 0.34];
    const segWidths = [0.58, 0.68, 0.78, 0.86];

    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group();
      if (i === 0) {
        seg.position.set(0, 0.62, 0.19);
      } else {
        seg.position.set(0, -segLengths[i - 1] + 0.02, 0.01);
      }
      const w = segWidths[i];
      const l = segLengths[i];
      const plate = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.035), capeMat);
      plate.position.y = -l * 0.5;
      seg.add(plate);

      if (isAstro) {
        for (const side of [-1, 1]) {
          const edgeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.035, l, 0.042), trimMat);
          edgeTrim.position.set(side * (w * 0.48), -l * 0.5, 0);
          seg.add(edgeTrim);
        }
      } else if (i === 3) {
        // ボロボロの裂け目裾
        for (let k = -2; k <= 2; k++) {
          const tatterLen = 0.14 + Math.abs(k % 2) * 0.11;
          const tatter = new THREE.Mesh(new THREE.BoxGeometry(w * 0.15, tatterLen, 0.03), capeMat);
          tatter.position.set(k * (w * 0.19), -l - tatterLen * 0.42, 0);
          seg.add(tatter);
        }
      }

      parentObj.add(seg);
      capeChain.push(seg);
      parentObj = seg;
    }

    // 腕部（左右）
    const makeArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.34, 0.56, 0);
      spine.add(shoulder);

      // 肩鎧/肩布
      const pauldron = new THREE.Mesh(
        isVagabond
          ? new THREE.SphereGeometry(0.16, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65)
          : new THREE.SphereGeometry(0.135, 10, 8),
        isVagabond ? primaryMat : capeMat
      );
      pauldron.position.set(side * 0.03, 0.02, 0);
      pauldron.scale.set(1.15, 0.95, 1.05);
      shoulder.add(pauldron);

      const upperArm = new THREE.Group();
      shoulder.add(upperArm);
      const upperMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.36, 8), secondaryMat);
      upperMesh.position.y = -0.18;
      upperArm.add(upperMesh);

      const forearm = new THREE.Group();
      forearm.position.y = -0.36;
      upperArm.add(forearm);
      const foreMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.078, 0.068, 0.34, 8),
        isVagabond ? primaryMat : secondaryMat
      );
      foreMesh.position.y = -0.17;
      forearm.add(foreMesh);

      const hand = new THREE.Group();
      hand.position.y = -0.35;
      forearm.add(hand);
      const fist = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.11), isVagabond ? primaryMat : leatherMat);
      hand.add(fist);

      return { shoulder, upperArm, forearm, hand };
    };

    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    // 武器マウント（右手）
    const weaponMount = new THREE.Group();
    weaponMount.position.set(0, -0.04, -0.05);
    rightArm.hand.add(weaponMount);

    let floatingAccent: THREE.Object3D | undefined;

    if (isVagabond) {
      // 重厚な3Dグレートソード
      const sword = new THREE.Group();
      sword.rotation.x = Math.PI * 0.42;

      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.32, 8), leatherMat);
      grip.position.y = 0.08;
      sword.add(grip);

      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), trimMat);
      pommel.position.y = -0.09;
      sword.add(pommel);

      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.09), trimMat);
      guard.position.y = 0.24;
      sword.add(guard);

      const bladeMat = this.trackMat(createMetalMaterial(0xc4c2bc, 0.9, 0.26, isAlly));
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.38, 0.035), bladeMat);
      blade.position.y = 0.95;
      sword.add(blade);

      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.078, 0.26, 4), bladeMat);
      tip.position.y = 1.76;
      tip.rotation.y = Math.PI / 4;
      sword.add(tip);

      weaponMount.add(sword);
    } else if (isAstro) {
      // 輝く輝石クリスタル杖
      const staff = new THREE.Group();
      staff.rotation.x = Math.PI * 0.32;

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 1.75, 8), leatherMat);
      shaft.position.y = 0.56;
      staff.add(shaft);

      const headRing = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 8, 16), trimMat);
      headRing.position.y = 1.48;
      staff.add(headRing);

      const crystalMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x8ef2ff,
          emissive: new THREE.Color(0x3ad8ff),
          emissiveIntensity: 1.8,
          roughness: 0.15,
          metalness: 0.2,
          transparent: isAlly,
          opacity: isAlly ? 0.9 : 1,
        })
      );
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), crystalMat);
      crystal.position.y = 1.48;
      crystal.scale.set(0.85, 1.5, 0.85);
      staff.add(crystal);
      floatingAccent = headRing;

      weaponMount.add(staff);
    } else {
      // 預言者：黄金の聖印＆浮遊光輪
      const sealMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffe296,
          emissive: new THREE.Color(0xe6a832),
          emissiveIntensity: 1.4,
          metalness: 0.78,
          roughness: 0.25,
          transparent: isAlly,
          opacity: isAlly ? 0.9 : 1,
        })
      );
      const seal = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), sealMat);
      seal.position.set(0.02, -0.02, -0.1);
      weaponMount.add(seal);

      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.024, 8, 22), sealMat);
      halo.position.set(0.12, 0.06, -0.14);
      weaponMount.add(halo);
      floatingAccent = halo;
    }

    // 脚部（左右：股関節 → 太もも → 膝 → すね → 足）
    const makeLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.15, -0.06, 0);
      pelvis.add(hip);

      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.095, 0.54, 8), secondaryMat);
      thigh.position.y = -0.27;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.y = -0.54;
      hip.add(knee);

      const kneecap = new THREE.Mesh(new THREE.SphereGeometry(0.092, 8, 8), isVagabond ? primaryMat : leatherMat);
      kneecap.position.set(0, 0, -0.025);
      knee.add(kneecap);

      const shin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.092, 0.075, 0.52, 8),
        isVagabond ? primaryMat : leatherMat
      );
      shin.position.y = -0.26;
      knee.add(shin);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.3), leatherMat);
      foot.position.set(0, -0.52, -0.06);
      knee.add(foot);

      return { hip, knee };
    };

    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);

    return {
      root,
      body,
      pelvis,
      spine,
      head,
      capeChain,
      leftShoulder: leftArm.shoulder,
      leftUpperArm: leftArm.upperArm,
      leftForearm: leftArm.forearm,
      leftHand: leftArm.hand,
      rightShoulder: rightArm.shoulder,
      rightUpperArm: rightArm.upperArm,
      rightForearm: rightArm.forearm,
      rightHand: rightArm.hand,
      weaponMount,
      leftHip: leftLeg.hip,
      leftKnee: leftLeg.knee,
      rightHip: rightLeg.hip,
      rightKnee: rightLeg.knee,
      floatingAccent,
    };
  }

  triggerAttack(weaponId?: WeaponId): void {
    this.attackTimer = 0;
    if (weaponId === 'glintstone' || weaponId === 'frenzy') {
      this.attackKind = 'cast';
      this.attackDuration = 0.36;
    } else if (weaponId === 'discus' || weaponId === 'bell') {
      this.attackKind = 'throw';
      this.attackDuration = 0.38;
    } else {
      this.attackKind = 'slash';
      this.attackDuration = 0.42;
    }
  }

  update(player: SnapshotPlayer, time: number, dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    if (!this.initializedPos) {
      this.prevX = player.x;
      this.prevZ = player.z;
      this.currentYaw = Math.atan2(-player.facingX, -player.facingZ);
      this.initializedPos = true;
    }

    // 実速度算出（P2Pゲスト側でも滑らかに動作）
    const vx = (player.x - this.prevX) / safeDt;
    const vz = (player.z - this.prevZ) / safeDt;
    this.prevX = player.x;
    this.prevZ = player.z;
    const rawSpeed = Math.hypot(vx, vz);
    const clampedSpeed = rawSpeed > 25 ? 0 : rawSpeed;
    this.smoothSpeed += (clampedSpeed - this.smoothSpeed) * (1 - Math.exp(-11 * safeDt));
    const runBlend = Math.min(1, this.smoothSpeed / 5.5);

    // 進行方向への滑らか旋回＆旋回角速度バンク
    const targetYaw = Math.atan2(-player.facingX, -player.facingZ);
    const diff = shortestAngleDiff(this.currentYaw, targetYaw);
    const turnRate = 1 - Math.exp(-12.5 * safeDt);
    const deltaYaw = diff * turnRate;
    this.currentYaw += deltaYaw;
    this.yawVel = deltaYaw / safeDt;

    const targetBank = Math.max(-0.18, Math.min(0.18, -this.yawVel * 0.032 * (0.25 + runBlend * 0.75)));
    this.bankRoll += (targetBank - this.bankRoll) * (1 - Math.exp(-9 * safeDt));

    this.bones.root.position.set(player.x, player.y, player.z);
    this.bones.root.rotation.y = this.currentYaw;
    this.bones.body.rotation.z = this.bankRoll;
    this.group.position.set(0, 0, 0);

    // 影・オーラ位置（常にプレイヤー直下）
    this.shadow.position.set(player.x, player.y + 0.04, player.z);
    this.aura.position.set(player.x, player.y + 0.06, player.z);
    this.reviveRing.position.set(player.x, player.y + 0.08, player.z);
    this.graceSprite.position.set(player.x, player.y + 2.0 + Math.sin(time * 3.5) * 0.12, player.z);

    // ダウン膝折れブレンド
    const downTarget = player.downed ? 1 : 0;
    this.downBlend += (downTarget - this.downBlend) * (1 - Math.exp(-7 * safeDt));

    // 位相進行
    this.idleTime += safeDt;
    this.gaitPhase += safeDt * (2.6 + this.smoothSpeed * 1.48);

    const breathe = Math.sin(this.idleTime * 2.1);
    const activeRun = runBlend * (1 - this.downBlend);

    // ---- 下半身（待機 + 二関節走り + ダウン膝折れ）----
    const hipSwing = Math.sin(this.gaitPhase) * 0.82 * activeRun;
    const leftKneeBend = -Math.max(0, -Math.cos(this.gaitPhase - 0.35)) * 1.18 * activeRun;
    const rightKneeBend = -Math.max(0, Math.cos(this.gaitPhase - 0.35)) * 1.18 * activeRun;

    this.bones.leftHip.rotation.x = hipSwing + this.downBlend * 1.18;
    this.bones.rightHip.rotation.x = -hipSwing + this.downBlend * 1.18;
    this.bones.leftKnee.rotation.x = Math.min(0, leftKneeBend - this.downBlend * 1.55);
    this.bones.rightKnee.rotation.x = Math.min(0, rightKneeBend - this.downBlend * 1.55);

    const bob = (Math.abs(Math.sin(this.gaitPhase)) * 0.11 - 0.03) * activeRun + breathe * 0.022 * (1 - activeRun);
    this.bones.pelvis.position.y = 1.16 + bob - this.downBlend * 0.56;
    const hitRecoil = player.hitFlash > 0.05 ? player.hitFlash * 0.32 : 0;
    this.bones.pelvis.rotation.x = -0.18 * activeRun + hitRecoil - this.downBlend * 0.35;

    // 腰と胸の逆ねじれ
    const torsoTwist = -Math.sin(this.gaitPhase) * 0.18 * activeRun;
    this.bones.spine.rotation.y = torsoTwist;
    this.bones.spine.rotation.x = breathe * 0.025 * (1 - activeRun) - 0.06 * activeRun;
    this.bones.head.rotation.x = 0.14 * activeRun - breathe * 0.025 + this.downBlend * 0.42;

    // 腕振り（ベース歩行レイヤー）
    let rShoulderX = hipSwing * -0.72 + 0.16;
    let rShoulderZ = -0.12;
    let rForearmX = Math.max(0, 0.42 + Math.max(0, -hipSwing) * 0.42);
    let lShoulderX = hipSwing * 0.72 + 0.08;
    let lShoulderZ = 0.12;
    let lForearmX = Math.max(0, 0.32 + Math.max(0, hipSwing) * 0.35);
    let spineAttackYaw = 0;

    // ---- 上半身オート攻撃モーション（下半身の走りを止めずに重畳）----
    if (this.attackTimer >= 0) {
      this.attackTimer += safeDt;
      const t = this.attackTimer / this.attackDuration;
      if (t >= 1) {
        this.attackTimer = -1;
      } else {
        // 0..0.28 溜め -> 0.28..0.62 振り抜き -> 0.62..1.0 戻り
        let p = 0;
        if (t < 0.28) {
          p = -(t / 0.28);
        } else if (t < 0.62) {
          const u = (t - 0.28) / 0.34;
          p = -1 + (1 - Math.pow(1 - u, 3)) * 2.15;
        } else {
          const u = (t - 0.62) / 0.38;
          p = 1.15 * (1 - u * u);
        }

        if (this.attackKind === 'slash') {
          spineAttackYaw += p * 0.62;
          rShoulderX += 0.95 + p * 0.75;
          rShoulderZ += -0.45 + p * 0.85;
          rForearmX += Math.max(0, 0.35 - p * 0.25);
          lShoulderX += 0.35;
        } else if (this.attackKind === 'cast') {
          const thrust = Math.sin(t * Math.PI);
          rShoulderX += thrust * 1.45;
          rForearmX = Math.max(0, 0.2 + thrust * 0.15);
          spineAttackYaw += thrust * 0.25;
        } else {
          const arc = Math.sin(t * Math.PI);
          rShoulderX += arc * 1.25;
          rShoulderZ += -0.25 + p * 0.45;
          lShoulderX += arc * 0.45;
          spineAttackYaw += p * 0.35;
        }
      }
    }

    this.bones.spine.rotation.y += spineAttackYaw;
    this.bones.rightShoulder.rotation.x = rShoulderX;
    this.bones.rightShoulder.rotation.z = rShoulderZ;
    this.bones.rightForearm.rotation.x = Math.max(0, rForearmX);
    this.bones.leftShoulder.rotation.x = lShoulderX;
    this.bones.leftShoulder.rotation.z = lShoulderZ;
    this.bones.leftForearm.rotation.x = Math.max(0, lForearmX);

    // 杖/光輪の浮遊回転
    if (this.bones.floatingAccent) {
      this.bones.floatingAccent.rotation.y += safeDt * 2.1;
      this.bones.floatingAccent.rotation.z += safeDt * 0.8;
    }

    // ---- 4段マントのスプリング・ダンパー物理 ----
    const k = 36;
    const damp = 7.4;
    for (let i = 0; i < 4; i++) {
      const wind = Math.sin(this.idleTime * 2.4 - i * 0.72) * (0.055 + runBlend * 0.085);
      // 負の rotation.x で背中マント(-Y)が後方(+Z)へたなびく
      const targetPitch = -Math.min(0.68, 0.07 + runBlend * (0.26 + i * 0.075) + wind + this.downBlend * 0.15);
      const targetRoll = Math.max(
        -0.32,
        Math.min(0.32, this.yawVel * 0.045 * (i + 1) * 0.32 + Math.cos(this.idleTime * 1.9 - i * 0.6) * 0.03)
      );

      const forceP = (targetPitch - this.capePitch[i]) * k - this.capePitchVel[i] * damp;
      this.capePitchVel[i] += forceP * safeDt;
      this.capePitch[i] = Math.min(0.0, Math.max(-1.05, this.capePitch[i] + this.capePitchVel[i] * safeDt));

      const forceR = (targetRoll - this.capeRoll[i]) * k - this.capeRollVel[i] * damp;
      this.capeRollVel[i] += forceR * safeDt;
      this.capeRoll[i] = Math.max(-0.55, Math.min(0.55, this.capeRoll[i] + this.capeRollVel[i] * safeDt));

      this.bones.capeChain[i].rotation.x = this.capePitch[i];
      this.bones.capeChain[i].rotation.z = this.capeRoll[i];
    }

    // 被弾フラッシュ & 黄金律フィーバー & ダウン半透明
    const isHit = player.hitFlash > 0.08;
    const isFever = player.feverTimer > 0 && !player.downed;
    for (const entry of this.baseEmissive) {
      if (isHit) {
        entry.mat.emissive.setHex(0xd93a2b);
        entry.mat.emissiveIntensity = 0.85 * player.hitFlash;
      } else if (isFever) {
        entry.mat.emissive.setHex(0xe8b948);
        entry.mat.emissiveIntensity = 0.45 + Math.sin(time * 12) * 0.16;
      } else {
        entry.mat.emissive.copy(entry.color);
        entry.mat.emissiveIntensity = entry.intensity;
      }
      if (player.downed || this.isAlly) {
        entry.mat.transparent = true;
        entry.mat.opacity = player.downed ? 0.55 : 0.86;
      } else {
        entry.mat.transparent = false;
        entry.mat.opacity = 1.0;
      }
    }

    // 霊碑・蘇生リング
    this.graceSprite.visible = player.downed;
    this.reviveRing.visible = player.downed;
    if (player.downed) {
      const sc = 0.85 + player.reviveProgress * 1.15;
      this.reviveRing.scale.set(sc, 1, sc);
      (this.aura.material as THREE.MeshBasicMaterial).color.setHex(0xffd27a);
      this.aura.scale.setScalar(1.45 + Math.sin(time * 5) * 0.14);
    } else if (isFever) {
      (this.aura.material as THREE.MeshBasicMaterial).color.setHex(0xffe07d);
      this.aura.scale.setScalar(1.55 + Math.sin(time * 10) * 0.22);
    } else {
      (this.aura.material as THREE.MeshBasicMaterial).color.setHex(this.isAlly ? 0xffd778 : 0xc8a96e);
      this.aura.scale.setScalar(this.isAlly ? 1.25 : 1.0);
    }
  }

  dispose(): void {
    for (const m of this.allMaterials) m.dispose();
    (this.shadow.material as THREE.Material).dispose();
    (this.aura.material as THREE.Material).dispose();
    (this.reviveRing.material as THREE.Material).dispose();
    (this.graceSprite.material as THREE.Material).dispose();
  }
}

export class PlayerRigPool {
  private root: THREE.Group;
  private assets: AssetLoader;
  private rigs = new Map<string, PlayerRig>();

  constructor(scene: THREE.Scene, assets: AssetLoader) {
    this.root = new THREE.Group();
    this.assets = assets;
    scene.add(this.root);
  }

  sync(players: SnapshotPlayer[], localPlayerId: string, time: number, dt: number): void {
    const activeIds = new Set<string>();
    for (const p of players) {
      activeIds.add(p.id);
      const isAlly = p.id !== localPlayerId;
      let rig = this.rigs.get(p.id);
      if (!rig || rig.classId !== p.classId || rig.isAlly !== isAlly) {
        if (rig) {
          this.root.remove(rig.group);
          rig.dispose();
        }
        rig = new PlayerRig(p.classId, isAlly, this.assets);
        this.rigs.set(p.id, rig);
        this.root.add(rig.group);
      }
      rig.update(p, time, dt);
    }
    for (const [id, rig] of this.rigs) {
      if (!activeIds.has(id)) {
        this.root.remove(rig.group);
        rig.dispose();
        this.rigs.delete(id);
      }
    }
  }

  triggerAttack(playerId: string, weaponId?: WeaponId): void {
    const rig = this.rigs.get(playerId);
    rig?.triggerAttack(weaponId);
  }

  dispose(): void {
    for (const rig of this.rigs.values()) {
      this.root.remove(rig.group);
      rig.dispose();
    }
    this.rigs.clear();
  }
}
