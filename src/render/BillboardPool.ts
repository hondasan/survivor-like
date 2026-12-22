import * as THREE from 'three';
import { CLASSES, ENEMY_DEFS } from '../game/content';
import type { SnapshotChest, SnapshotEnemy, SnapshotPlayer } from '../game/types';
import type { AssetLoader } from './AssetLoader';

interface BillboardEntry {
  group: THREE.Group;
  sprite: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  shadow: THREE.Mesh;
  aura?: THREE.Mesh;
  hpBg?: THREE.Mesh;
  hpFg?: THREE.Mesh;
  lastKey: string;
}

const SHARED_PLANE = new THREE.PlaneGeometry(1, 1);
SHARED_PLANE.translate(0, 0.5, 0);

const SHARED_SHADOW_GEO = new THREE.CircleGeometry(0.5, 16);
SHARED_SHADOW_GEO.rotateX(-Math.PI / 2);

const SHARED_AURA_GEO = new THREE.RingGeometry(0.55, 0.85, 24);
SHARED_AURA_GEO.rotateX(-Math.PI / 2);

const SHARED_HP_BG_GEO = new THREE.PlaneGeometry(1, 0.14);
const SHARED_HP_FG_GEO = new THREE.PlaneGeometry(1, 0.1);

export class BillboardPool {
  private root: THREE.Group;
  private assets: AssetLoader;
  private players = new Map<string, BillboardEntry>();
  private enemies = new Map<number, BillboardEntry>();
  private chests = new Map<number, BillboardEntry>();
  private shadowMat: THREE.MeshBasicMaterial;
  private allyAuraMat: THREE.MeshBasicMaterial;
  private downAuraMat: THREE.MeshBasicMaterial;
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
    this.allyAuraMat = new THREE.MeshBasicMaterial({
      color: 0xe6bf6e,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.downAuraMat = new THREE.MeshBasicMaterial({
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

  private createEntry(texKey: string, withAura = false, withHpBar = false): BillboardEntry {
    const group = new THREE.Group();
    const tex = this.assets.getTexture(texKey);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.14,
      side: THREE.DoubleSide,
    });
    const sprite = new THREE.Mesh(SHARED_PLANE, mat);
    group.add(sprite);

    const shadow = new THREE.Mesh(SHARED_SHADOW_GEO, this.shadowMat);
    shadow.position.y = 0.04;
    group.add(shadow);

    let aura: THREE.Mesh | undefined;
    if (withAura) {
      aura = new THREE.Mesh(SHARED_AURA_GEO, this.allyAuraMat);
      aura.position.y = 0.06;
      group.add(aura);
    }

    let hpBg: THREE.Mesh | undefined;
    let hpFg: THREE.Mesh | undefined;
    if (withHpBar) {
      hpBg = new THREE.Mesh(SHARED_HP_BG_GEO, this.hpBgMat);
      hpFg = new THREE.Mesh(
        SHARED_HP_FG_GEO,
        new THREE.MeshBasicMaterial({ color: 0xc2352c, depthWrite: false })
      );
      group.add(hpBg, hpFg);
    }

    this.root.add(group);
    return { group, sprite, mat, shadow, aura, hpBg, hpFg, lastKey: texKey };
  }

  sync(
    camera: THREE.Camera,
    players: SnapshotPlayer[],
    enemies: SnapshotEnemy[],
    chests: SnapshotChest[],
    localPlayerId: string,
    time: number
  ): void {
    const camYaw = Math.atan2(
      camera.position.x - (players.find((p) => p.id === localPlayerId)?.x ?? 0),
      camera.position.z - (players.find((p) => p.id === localPlayerId)?.z ?? 0)
    );
    const camRightX = Math.cos(camYaw);
    const camRightZ = -Math.sin(camYaw);

    // プレイヤー更新
    const activePlayerIds = new Set<string>();
    for (const p of players) {
      activePlayerIds.add(p.id);
      const classDef = CLASSES[p.classId];
      const texKey = p.downed ? 'obj_grace' : classDef.spriteKey;
      let entry = this.players.get(p.id);
      if (!entry) {
        entry = this.createEntry(texKey, true, false);
        this.players.set(p.id, entry);
      }
      if (entry.lastKey !== texKey) {
        entry.mat.map = this.assets.getTexture(texKey);
        entry.mat.needsUpdate = true;
        entry.lastKey = texKey;
      }

      const aspect = this.assets.getAspectRatio(texKey);
      const h = p.downed ? 2.55 : 2.85;
      const w = h * aspect;

      entry.group.position.set(p.x, p.y, p.z);
      const bounce = p.downed ? Math.sin(time * 3.5) * 0.14 : Math.abs(Math.sin(p.walkPhase)) * 0.14;
      entry.sprite.position.y = bounce;
      entry.sprite.rotation.y = camYaw;

      const dotRight = p.facingX * camRightX + p.facingZ * camRightZ;
      const flip = !p.downed && dotRight > 0.08 ? -1 : 1;
      entry.sprite.scale.set(w * flip, h, 1);
      entry.sprite.rotation.z = p.downed ? 0 : Math.sin(p.walkPhase) * 0.045;

      entry.shadow.scale.set(1.45, 1, 1.45);

      if (p.hitFlash > 0.1) {
        entry.mat.color.setHex(0xff7766);
      } else if (p.id !== localPlayerId && !p.downed) {
        // 協力霊は黄金のファントム色調を少し乗せる
        entry.mat.color.setHex(0xf6df9b);
      } else {
        entry.mat.color.setHex(0xffffff);
      }
      entry.mat.opacity = p.downed ? 0.85 : 1.0;

      if (entry.aura) {
        if (p.downed) {
          entry.aura.visible = true;
          entry.aura.material = this.downAuraMat;
          const pulse = 1.6 + Math.sin(time * 5) * 0.25 + p.reviveProgress * 0.8;
          entry.aura.scale.set(pulse, 1, pulse);
        } else if (p.id !== localPlayerId) {
          entry.aura.visible = true;
          entry.aura.material = this.allyAuraMat;
          entry.aura.scale.set(1.35, 1, 1.35);
        } else {
          entry.aura.visible = true;
          entry.aura.material = this.allyAuraMat;
          entry.aura.scale.set(1.05, 1, 1.05);
        }
      }
    }
    for (const [id, entry] of this.players) {
      if (!activePlayerIds.has(id)) {
        this.root.remove(entry.group);
        entry.mat.dispose();
        this.players.delete(id);
      }
    }

    // 敵更新
    const activeEnemyIds = new Set<number>();
    for (const e of enemies) {
      activeEnemyIds.add(e.id);
      const def = ENEMY_DEFS[e.kind];
      let entry = this.enemies.get(e.id);
      if (!entry) {
        entry = this.createEntry(def.spriteKey, e.isMiniBoss || e.isBoss, e.isMiniBoss);
        this.enemies.set(e.id, entry);
      }

      const aspect = this.assets.getAspectRatio(def.spriteKey);
      const h = def.height;
      const w = h * aspect;

      entry.group.position.set(e.x, e.y, e.z);
      const bounce = Math.abs(Math.sin(e.walkPhase)) * (e.isBoss ? 0.2 : 0.12);
      entry.sprite.position.y = bounce;
      entry.sprite.rotation.y = camYaw;
      const flip = e.facingX < 0 ? -1 : 1;
      entry.sprite.scale.set(w * flip, h, 1);
      entry.sprite.rotation.z = e.stun ? 0.16 : Math.sin(e.walkPhase) * 0.04;

      entry.shadow.scale.set(e.radius * 2.1, 1, e.radius * 2.1);

      if (e.hitFlash > 0.15) {
        entry.mat.color.setHex(0xffffff);
      } else if (e.burn) {
        entry.mat.color.setHex(0x8877aa);
      } else if (e.stun) {
        entry.mat.color.setHex(0xffd088);
      } else {
        entry.mat.color.setHex(0xdcd6cb);
      }

      if (entry.aura) {
        entry.aura.material = this.bossAuraMat;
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
        entry = this.createEntry('obj_chest', true, false);
        this.chests.set(c.id, entry);
      }
      const aspect = this.assets.getAspectRatio('obj_chest');
      const h = 2.05;
      entry.group.position.set(c.x, c.y, c.z);
      entry.sprite.position.y = Math.sin(time * 3.0) * 0.16;
      entry.sprite.rotation.y = camYaw;
      entry.sprite.scale.set(h * aspect, h, 1);
      entry.shadow.scale.set(1.6, 1, 1.6);
      if (entry.aura) {
        entry.aura.material = this.downAuraMat;
        const p = 1.65 + Math.sin(time * 4.5) * 0.25;
        entry.aura.scale.set(p, 1, p);
      }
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
