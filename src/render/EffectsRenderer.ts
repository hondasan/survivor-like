import * as THREE from 'three';
import type {
  GameEvent,
  SnapshotGem,
  SnapshotHazard,
  SnapshotProjectile,
} from '../game/types';

interface AshParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const MAX_GEMS = 400;
const MAX_PARTICLES = 240;

export class EffectsRenderer {
  private root: THREE.Group;
  private gemMesh: THREE.InstancedMesh;
  private particleMesh: THREE.InstancedMesh;
  private projMeshes = new Map<number, THREE.Mesh>();
  private hazardMeshes = new Map<number, THREE.Group>();
  private particles: AshParticle[] = [];
  private dummy = new THREE.Object3D();
  private colorTmp = new THREE.Color();

  // 共有ジオメトリ・マテリアル
  private slashGeo = new THREE.RingGeometry(0.42, 1.0, 20, 1, -Math.PI * 0.55, Math.PI * 1.1);
  private fullSlashGeo = new THREE.RingGeometry(0.32, 1.0, 32);
  private orbGeo = new THREE.SphereGeometry(0.55, 10, 10);
  private ringGeo = new THREE.TorusGeometry(0.75, 0.14, 8, 20);
  private bladeGeo = new THREE.BoxGeometry(1.4, 0.18, 0.45);
  private pillarGeo = new THREE.CylinderGeometry(0.9, 1.0, 11, 14, 1, true);
  private telegraphOuterGeo = new THREE.RingGeometry(0.9, 1.0, 32);
  private telegraphInnerGeo = new THREE.CircleGeometry(1.0, 32);

  constructor(scene: THREE.Scene) {
    this.root = new THREE.Group();
    scene.add(this.root);

    this.slashGeo.rotateX(-Math.PI / 2);
    this.fullSlashGeo.rotateX(-Math.PI / 2);
    this.ringGeo.rotateX(Math.PI / 2);
    this.telegraphOuterGeo.rotateX(-Math.PI / 2);
    this.telegraphInnerGeo.rotateX(-Math.PI / 2);

    // ルーン結晶（InstancedMesh）
    const gemGeo = new THREE.OctahedronGeometry(0.34, 0);
    const gemMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
    });
    this.gemMesh = new THREE.InstancedMesh(gemGeo, gemMat, MAX_GEMS);
    this.gemMesh.count = 0;
    this.gemMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.gemMesh);

    // 灰パーティクル（InstancedMesh）
    const pGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xcab999,
      transparent: true,
      opacity: 0.78,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.count = 0;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.particleMesh);
  }

  handleEvents(events: GameEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'death' && ev.x !== undefined && ev.z !== undefined) {
        const y = (ev.y ?? 0) + 1.0;
        for (let i = 0; i < 8; i++) {
          if (this.particles.length >= MAX_PARTICLES) break;
          this.particles.push({
            x: ev.x + (Math.random() - 0.5) * 0.8,
            y: y + Math.random() * 0.8,
            z: ev.z + (Math.random() - 0.5) * 0.8,
            vx: (Math.random() - 0.5) * 3.8,
            vy: 1.5 + Math.random() * 3.5,
            vz: (Math.random() - 0.5) * 3.8,
            life: 0,
            maxLife: 0.65 + Math.random() * 0.35,
          });
        }
      }
    }
  }

  private createProjectileMesh(kind: SnapshotProjectile['kind']): THREE.Mesh {
    switch (kind) {
      case 'slash':
        return new THREE.Mesh(
          this.slashGeo,
          new THREE.MeshBasicMaterial({
            color: 0xf4dfb4,
            transparent: true,
            opacity: 0.85,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
      case 'slash_blackflame':
        return new THREE.Mesh(
          this.fullSlashGeo,
          new THREE.MeshBasicMaterial({
            color: 0xe6e0f0,
            transparent: true,
            opacity: 0.85,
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
      const sc = g.tier === 2 ? 1.5 : g.tier === 1 ? 1.15 : 0.85;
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
        const sc = p.radius * (0.9 + p.lifeRatio * 0.35);
        mesh.scale.set(sc, sc, sc);
        mat.opacity = Math.max(0, 1 - p.lifeRatio);
      } else if (p.kind === 'discus' || p.kind === 'discus_triple') {
        const sc = p.radius * 0.9;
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
        (mesh.material as THREE.Material).dispose();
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

    // 死亡時灰パーティクル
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
      p.vy -= 4.2 * dt;
    }
    this.particleMesh.count = this.particles.length;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const t = 1 - p.life / p.maxLife;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.life * 4, p.life * 3, 0);
      this.dummy.scale.setScalar(t * 1.1);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
  }
}
