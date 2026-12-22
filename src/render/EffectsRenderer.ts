import * as THREE from 'three';
import type {
  GameEvent,
  GraceZoneState,
  PickupKind,
  SnapshotGem,
  SnapshotHazard,
  SnapshotPickup,
  SnapshotProjectile,
  SnapshotProp,
} from '../game/types';
import type { AssetLoader } from './AssetLoader';

interface AshParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: number;
}

interface LightningBolt {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

const MAX_GEMS = 400;
const MAX_PARTICLES = 320;

const PICKUP_COLORS: Record<PickupKind, number> = {
  magnet: 0x62d9ff,
  fever: 0xffd766,
  heal: 0xee4c5a,
  lightning: 0xfff3a8,
};

export class EffectsRenderer {
  private root: THREE.Group;
  private assets: AssetLoader | null;
  private gemMesh: THREE.InstancedMesh;
  private particleMesh: THREE.InstancedMesh;
  private projMeshes = new Map<number, THREE.Mesh>();
  private hazardMeshes = new Map<number, THREE.Group>();
  private propMeshes = new Map<number, THREE.Group>();
  private pickupMeshes = new Map<number, THREE.Group>();
  private graceGroup: THREE.Group | null = null;
  private lightningBolts: LightningBolt[] = [];
  private particles: AshParticle[] = [];
  private dummy = new THREE.Object3D();
  private colorTmp = new THREE.Color();

  // 共有ジオメトリ
  private slashGeo = new THREE.RingGeometry(0.38, 1.0, 22, 1, -Math.PI * 0.58, Math.PI * 1.16);
  private fullSlashGeo = new THREE.RingGeometry(0.32, 1.0, 32);
  private orbGeo = new THREE.SphereGeometry(0.55, 10, 10);
  private ringGeo = new THREE.TorusGeometry(0.75, 0.14, 8, 20);
  private bladeGeo = new THREE.BoxGeometry(1.4, 0.18, 0.45);
  private pillarGeo = new THREE.CylinderGeometry(0.9, 1.0, 11, 14, 1, true);
  private telegraphOuterGeo = new THREE.RingGeometry(0.9, 1.0, 32);
  private telegraphInnerGeo = new THREE.CircleGeometry(1.0, 32);
  private potPlaneGeo = new THREE.PlaneGeometry(1.65, 1.65);
  private pickupGemGeo = new THREE.OctahedronGeometry(0.52, 0);
  private pickupBeamGeo = new THREE.CylinderGeometry(0.18, 0.35, 9, 10, 1, true);
  private boltGeo = new THREE.CylinderGeometry(0.18, 0.48, 34, 8, 1, true);
  private graceBeamGeo = new THREE.CylinderGeometry(1.2, 2.2, 48, 18, 1, true);

  constructor(scene: THREE.Scene, assets?: AssetLoader) {
    this.root = new THREE.Group();
    this.assets = assets ?? null;
    scene.add(this.root);

    this.slashGeo.rotateX(-Math.PI / 2);
    this.fullSlashGeo.rotateX(-Math.PI / 2);
    this.ringGeo.rotateX(Math.PI / 2);
    this.telegraphOuterGeo.rotateX(-Math.PI / 2);
    this.telegraphInnerGeo.rotateX(-Math.PI / 2);
    this.potPlaneGeo.translate(0, 0.82, 0);

    // ルーン結晶
    const gemGeo = new THREE.OctahedronGeometry(0.34, 0);
    const gemMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
    });
    this.gemMesh = new THREE.InstancedMesh(gemGeo, gemMat, MAX_GEMS);
    this.gemMesh.count = 0;
    this.gemMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.gemMesh);

    // 火花・灰パーティクル
    const pGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.count = 0;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.particleMesh);
  }

  handleEvents(events: GameEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'damage' && !ev.isPlayer && ev.x !== undefined && ev.z !== undefined) {
        // ヒット火花バースト
        const sparkCount = ev.isCrit ? 6 : 3;
        const col = ev.isCrit ? 0xffdf78 : 0xe8cfb0;
        for (let i = 0; i < sparkCount; i++) {
          this.pushParticle(
            ev.x,
            ev.y ?? 1.2,
            ev.z,
            (Math.random() - 0.5) * 6.5,
            2.2 + Math.random() * 4.2,
            (Math.random() - 0.5) * 6.5,
            0.3 + Math.random() * 0.2,
            col
          );
        }
      } else if (ev.type === 'death' && ev.x !== undefined && ev.z !== undefined) {
        const y = (ev.y ?? 0) + 1.0;
        for (let i = 0; i < 12; i++) {
          const col = i % 3 === 0 ? 0xf2c970 : 0xc2b296;
          this.pushParticle(
            ev.x + (Math.random() - 0.5) * 0.8,
            y + Math.random() * 0.8,
            ev.z + (Math.random() - 0.5) * 0.8,
            (Math.random() - 0.5) * 5.2,
            1.8 + Math.random() * 4.6,
            (Math.random() - 0.5) * 5.2,
            0.55 + Math.random() * 0.35,
            col
          );
        }
      } else if (ev.type === 'pot_break' && ev.x !== undefined && ev.z !== undefined) {
        for (let i = 0; i < 14; i++) {
          const col = i % 2 === 0 ? 0xffdf75 : 0x7a6248;
          this.pushParticle(
            ev.x,
            (ev.y ?? 0.8),
            ev.z,
            (Math.random() - 0.5) * 7.0,
            2.5 + Math.random() * 4.8,
            (Math.random() - 0.5) * 7.0,
            0.5 + Math.random() * 0.28,
            col
          );
        }
      } else if (ev.type === 'lightning_strike' && ev.targets) {
        for (const t of ev.targets) {
          const mesh = new THREE.Mesh(
            this.boltGeo,
            new THREE.MeshBasicMaterial({
              color: 0xfff0a0,
              transparent: true,
              opacity: 0.95,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          );
          mesh.position.set(t.x, t.y + 17, t.z);
          this.root.add(mesh);
          this.lightningBolts.push({ mesh, life: 0, maxLife: 0.36 });
        }
      }
    }
  }

  private pushParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    color: number
  ): void {
    if (this.particles.length >= MAX_PARTICLES) return;
    this.particles.push({ x, y, z, vx, vy, vz, life: 0, maxLife, color });
  }

  private createProjectileMesh(kind: SnapshotProjectile['kind']): THREE.Mesh {
    switch (kind) {
      case 'slash': {
        const outer = new THREE.Mesh(
          this.slashGeo,
          new THREE.MeshBasicMaterial({
            color: 0xffe4a8,
            transparent: true,
            opacity: 0.92,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        const inner = new THREE.Mesh(
          this.slashGeo,
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        inner.scale.setScalar(0.76);
        inner.position.y = 0.08;
        outer.add(inner);
        return outer;
      }
      case 'slash_blackflame':
        return new THREE.Mesh(
          this.fullSlashGeo,
          new THREE.MeshBasicMaterial({
            color: 0xe6e0f0,
            transparent: true,
            opacity: 0.88,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
      case 'glintstone':
        return new THREE.Mesh(
          this.orbGeo,
          new THREE.MeshBasicMaterial({ color: 0x62d9ff })
        );
      case 'azur_beam':
        return new THREE.Mesh(
          this.orbGeo,
          new THREE.MeshBasicMaterial({ color: 0x88f5ff })
        );
      case 'discus':
      case 'discus_triple':
        return new THREE.Mesh(
          this.ringGeo,
          new THREE.MeshBasicMaterial({
            color: kind === 'discus_triple' ? 0xffe488 : 0xf2c35a,
          })
        );
      case 'spirit_orb':
      case 'tiche_orb':
        return new THREE.Mesh(
          this.orbGeo,
          new THREE.MeshBasicMaterial({
            color: kind === 'tiche_orb' ? 0xd94444 : 0xbfd8f5,
          })
        );
      case 'blood_blade':
      case 'blood_river':
        return new THREE.Mesh(
          this.bladeGeo,
          new THREE.MeshBasicMaterial({
            color: kind === 'blood_river' ? 0xff2c3d : 0xb81a24,
          })
        );
      case 'enemy_bolt':
      default:
        return new THREE.Mesh(
          this.orbGeo,
          new THREE.MeshBasicMaterial({ color: 0xd98a5f })
        );
    }
  }

  private createHazardGroup(kind: SnapshotHazard['kind']): THREE.Group {
    const g = new THREE.Group();
    const isBoss = kind === 'boss_slam' || kind === 'boss_meteor';
    const isBlood = kind === 'blood_vortex';
    const isDeath = kind === 'death_burst';

    const outerColor = isBoss ? 0xd92e2e : isBlood ? 0xb51822 : isDeath ? 0xaa3038 : 0xff9d2e;
    const innerColor = isBoss ? 0x9c1a1a : isBlood ? 0x700f18 : isDeath ? 0x4b1224 : 0xff621a;

    const outer = new THREE.Mesh(
      this.telegraphOuterGeo,
      new THREE.MeshBasicMaterial({
        color: outerColor,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    outer.position.y = 0.08;
    outer.name = 'outer';

    const inner = new THREE.Mesh(
      this.telegraphInnerGeo,
      new THREE.MeshBasicMaterial({
        color: innerColor,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    inner.position.y = 0.06;
    inner.name = 'inner';

    const pillar = new THREE.Mesh(
      this.pillarGeo,
      new THREE.MeshBasicMaterial({
        color: isBoss ? 0xffaa44 : isBlood ? 0xbf1f2c : isDeath ? 0xd8323c : 0xffaa22,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    pillar.position.y = 5.5;
    pillar.visible = false;
    pillar.name = 'pillar';

    g.add(outer, inner, pillar);
    return g;
  }

  sync(
    gems: SnapshotGem[],
    projectiles: SnapshotProjectile[],
    hazards: SnapshotHazard[],
    props: SnapshotProp[],
    pickups: SnapshotPickup[],
    graceZone: GraceZoneState | null,
    cameraYaw: number,
    time: number,
    dt: number
  ): void {
    // ルーン結晶
    const gemCount = Math.min(MAX_GEMS, gems.length);
    this.gemMesh.count = gemCount;
    for (let i = 0; i < gemCount; i++) {
      const g = gems[i];
      this.dummy.position.set(g.x, g.y + Math.sin(time * 4 + g.id) * 0.12, g.z);
      this.dummy.rotation.set(0, time * 2.2 + g.id, 0);
      const sc = g.tier === 2 ? 1.55 : g.tier === 1 ? 1.2 : 0.9;
      this.dummy.scale.set(sc, sc * 1.25, sc);
      this.dummy.updateMatrix();
      this.gemMesh.setMatrixAt(i, this.dummy.matrix);

      if (g.tier === 2) {
        this.colorTmp.setHex(0xffe07d);
      } else if (g.tier === 1) {
        this.colorTmp.setHex(0xe3b859);
      } else {
        this.colorTmp.setHex(0xc8a96e);
      }
      this.gemMesh.setColorAt(i, this.colorTmp);
    }
    this.gemMesh.instanceMatrix.needsUpdate = true;
    if (this.gemMesh.instanceColor) this.gemMesh.instanceColor.needsUpdate = true;

    // 投射物
    const activeProj = new Set<number>();
    for (const p of projectiles) {
      activeProj.add(p.id);
      let mesh = this.projMeshes.get(p.id);
      if (!mesh) {
        mesh = this.createProjectileMesh(p.kind);
        this.projMeshes.set(p.id, mesh);
        this.root.add(mesh);
      }
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.y = -p.angle;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      if (p.kind === 'slash' || p.kind === 'slash_blackflame') {
        const sc = p.radius * (0.9 + p.lifeRatio * 0.38);
        mesh.scale.set(sc, sc, sc);
        mat.opacity = Math.max(0, 1 - p.lifeRatio);
      } else if (p.kind === 'discus' || p.kind === 'discus_triple') {
        const sc = p.radius * 0.92;
        mesh.scale.set(sc, sc, sc);
      } else if (p.kind === 'azur_beam') {
        mesh.scale.set(p.radius * 2.2, p.radius * 0.95, p.radius * 0.95);
      } else if (p.kind === 'blood_blade' || p.kind === 'blood_river') {
        mesh.scale.set(p.radius * 1.1, 1.2, p.radius * 1.1);
      } else {
        mesh.scale.setScalar(Math.max(0.6, p.radius));
      }
    }
    for (const [id, mesh] of this.projMeshes) {
      if (!activeProj.has(id)) {
        this.root.remove(mesh);
        mesh.traverse((o) => {
          if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose();
        });
        this.projMeshes.delete(id);
      }
    }

    // ハザード（予兆円・火柱・血渦）
    const activeHazards = new Set<number>();
    for (const h of hazards) {
      activeHazards.add(h.id);
      let grp = this.hazardMeshes.get(h.id);
      if (!grp) {
        grp = this.createHazardGroup(h.kind);
        this.hazardMeshes.set(h.id, grp);
        this.root.add(grp);
      }
      grp.position.set(h.x, h.y, h.z);
      const outer = grp.getObjectByName('outer') as THREE.Mesh;
      const inner = grp.getObjectByName('inner') as THREE.Mesh;
      const pillar = grp.getObjectByName('pillar') as THREE.Mesh;

      outer.scale.setScalar(h.radius);
      if (!h.triggered) {
        inner.scale.setScalar(Math.max(0.1, h.radius * h.progress));
        pillar.visible = false;
      } else {
        inner.scale.setScalar(h.radius);
        const fade = Math.max(0, 1 - h.progress);
        (outer.material as THREE.MeshBasicMaterial).opacity = 0.75 * fade;
        (inner.material as THREE.MeshBasicMaterial).opacity = h.kind === 'blood_vortex' ? 0.45 * fade : 0.6 * fade;
        if (h.kind !== 'blood_vortex') {
          pillar.visible = true;
          pillar.scale.set(h.radius * 0.62, 1.0 - h.progress * 0.35, h.radius * 0.62);
          (pillar.material as THREE.MeshBasicMaterial).opacity = 0.72 * fade;
        }
      }
    }
    for (const [id, grp] of this.hazardMeshes) {
      if (!activeHazards.has(id)) {
        this.root.remove(grp);
        grp.traverse((obj) => {
          if (obj instanceof THREE.Mesh) (obj.material as THREE.Material).dispose();
        });
        this.hazardMeshes.delete(id);
      }
    }

    // 光る古代の壺
    const activeProps = new Set<number>();
    for (const pr of props) {
      activeProps.add(pr.id);
      let grp = this.propMeshes.get(pr.id);
      if (!grp) {
        grp = new THREE.Group();
        const potMat = new THREE.MeshBasicMaterial({
          map: this.assets?.getTexture('obj_pot'),
          transparent: true,
          alphaTest: 0.14,
          side: THREE.DoubleSide,
        });
        const sprite = new THREE.Mesh(this.potPlaneGeo, potMat);
        sprite.name = 'sprite';
        grp.add(sprite);

        const glow = new THREE.Mesh(
          this.telegraphOuterGeo,
          new THREE.MeshBasicMaterial({
            color: 0xffd272,
            transparent: true,
            opacity: 0.45,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        glow.scale.setScalar(1.05);
        glow.position.y = 0.06;
        grp.add(glow);

        this.propMeshes.set(pr.id, grp);
        this.root.add(grp);
      }
      grp.position.set(pr.x, pr.y, pr.z);
      const sp = grp.getObjectByName('sprite');
      if (sp) {
        sp.rotation.y = cameraYaw;
        const pulse = 1.0 + Math.sin(time * 3.5 + pr.id) * 0.04;
        sp.scale.set(pulse, pulse, 1);
      }
    }
    for (const [id, grp] of this.propMeshes) {
      if (!activeProps.has(id)) {
        this.root.remove(grp);
        grp.traverse((obj) => {
          if (obj instanceof THREE.Mesh) (obj.material as THREE.Material).dispose();
        });
        this.propMeshes.delete(id);
      }
    }

    // ドロップアイテム（光柱＋回転クリスタル）
    const activePickups = new Set<number>();
    for (const pk of pickups) {
      activePickups.add(pk.id);
      let grp = this.pickupMeshes.get(pk.id);
      if (!grp) {
        const col = PICKUP_COLORS[pk.kind];
        grp = new THREE.Group();
        const gem = new THREE.Mesh(
          this.pickupGemGeo,
          new THREE.MeshBasicMaterial({ color: col })
        );
        gem.name = 'gem';
        const beam = new THREE.Mesh(
          this.pickupBeamGeo,
          new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity: 0.32,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        beam.position.y = 4.5;
        grp.add(gem, beam);
        this.pickupMeshes.set(pk.id, grp);
        this.root.add(grp);
      }
      grp.position.set(pk.x, pk.y, pk.z);
      const gem = grp.getObjectByName('gem');
      if (gem) {
        gem.position.y = 0.25 + Math.sin(time * 4.5 + pk.id) * 0.2;
        gem.rotation.y = time * 3.0;
      }
    }
    for (const [id, grp] of this.pickupMeshes) {
      if (!activePickups.has(id)) {
        this.root.remove(grp);
        grp.traverse((obj) => {
          if (obj instanceof THREE.Mesh) (obj.material as THREE.Material).dispose();
        });
        this.pickupMeshes.delete(id);
      }
    }

    // 祝福の陣（天へ伸びる光の柱＋制圧進捗リング）
    if (graceZone) {
      if (!this.graceGroup) {
        this.graceGroup = new THREE.Group();
        const outer = new THREE.Mesh(
          this.telegraphOuterGeo,
          new THREE.MeshBasicMaterial({
            color: 0xffe490,
            transparent: true,
            opacity: 0.9,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        outer.name = 'outer';
        outer.position.y = 0.1;

        const prog = new THREE.Mesh(
          this.telegraphInnerGeo,
          new THREE.MeshBasicMaterial({
            color: 0x7fd6ff,
            transparent: true,
            opacity: 0.32,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        prog.name = 'prog';
        prog.position.y = 0.08;

        const beam = new THREE.Mesh(
          this.graceBeamGeo,
          new THREE.MeshBasicMaterial({
            color: 0xffe28a,
            transparent: true,
            opacity: 0.24,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        beam.name = 'beam';
        beam.position.y = 24;

        this.graceGroup.add(outer, prog, beam);
        this.root.add(this.graceGroup);
      }
      this.graceGroup.visible = true;
      this.graceGroup.position.set(graceZone.x, graceZone.y, graceZone.z);
      const outer = this.graceGroup.getObjectByName('outer') as THREE.Mesh;
      const prog = this.graceGroup.getObjectByName('prog') as THREE.Mesh;
      const beam = this.graceGroup.getObjectByName('beam') as THREE.Mesh;
      outer.scale.setScalar(graceZone.radius);
      prog.scale.setScalar(Math.max(0.15, graceZone.radius * graceZone.progress));
      (beam.material as THREE.MeshBasicMaterial).opacity = 0.2 + Math.sin(time * 3.5) * 0.06 + graceZone.progress * 0.25;
    } else if (this.graceGroup) {
      this.graceGroup.visible = false;
    }

    // 古竜の落雷フェード
    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      const b = this.lightningBolts[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.root.remove(b.mesh);
        (b.mesh.material as THREE.Material).dispose();
        this.lightningBolts.splice(i, 1);
        continue;
      }
      const fade = 1 - b.life / b.maxLife;
      b.mesh.scale.set(fade * 1.4, 1, fade * 1.4);
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = fade;
    }

    // 火花・灰パーティクル更新
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 5.2 * dt;
    }
    this.particleMesh.count = this.particles.length;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const t = 1 - p.life / p.maxLife;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.life * 5, p.life * 4, 0);
      this.dummy.scale.setScalar(t * 1.15);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      this.colorTmp.setHex(p.color);
      this.particleMesh.setColorAt(i, this.colorTmp);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }
}
