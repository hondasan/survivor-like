import * as THREE from 'three';
import type { GameEvent, WorldSnapshot } from '../game/types';
import { DamageNumbers } from '../ui/DamageNumbers';
import { AssetLoader } from './AssetLoader';
import { BillboardPool } from './BillboardPool';
import { EffectsRenderer } from './EffectsRenderer';
import { PlayerRigPool } from './PlayerRig';
import { SmartCamera, type KeyState } from './SmartCamera';
import { buildWorld, type BuiltWorld } from './WorldBuilder';

export interface RearThreat {
  left: number; // 0..1
  center: number; // 0..1
  right: number; // 0..1
}

export class ThreeRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly smartCamera = new SmartCamera();
  readonly assets = new AssetLoader();

  private world: BuiltWorld | null = null;
  private playerRigs: PlayerRigPool | null = null;
  private billboards: BillboardPool | null = null;
  private effects: EffectsRenderer | null = null;
  readonly damageNumbers: DamageNumbers;
  private detachDrag: (() => void) | null = null;
  private clockTime = 0;

  // ゲスト側スムース補間用キャッシュ
  private smoothPlayerPos = new Map<string, { x: number; y: number; z: number }>();
  private smoothEnemyPos = new Map<number, { x: number; y: number; z: number }>();

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      56,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      360
    );

    this.detachDrag = this.smartCamera.attachDragControls(this.renderer.domElement);
    this.damageNumbers = new DamageNumbers(container);
  }

  async init(onProgress?: (ratio: number) => void): Promise<void> {
    await this.assets.loadAll(onProgress);
    this.world = buildWorld(this.scene, this.assets);
    this.playerRigs = new PlayerRigPool(this.scene, this.assets);
    this.billboards = new BillboardPool(this.scene, this.assets);
    this.effects = new EffectsRenderer(this.scene, this.assets);
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  handleEvents(events: GameEvent[]): void {
    this.effects?.handleEvents(events);
    for (const ev of events) {
      if (ev.type === 'attack' && ev.playerId) {
        this.playerRigs?.triggerAttack(ev.playerId, ev.weaponId);
      } else if (ev.type === 'damage' && ev.x !== undefined && ev.z !== undefined && ev.amount !== undefined) {
        this.damageNumbers.spawn(
          ev.x,
          ev.y ?? 1.5,
          ev.z,
          ev.isCrit ? `${ev.amount}!` : `${ev.amount}`,
          ev.isPlayer ? 'player' : ev.isCrit ? 'crit' : 'normal'
        );
        if (ev.isPlayer) {
          this.smartCamera.addShake(0.42, 0.2);
        }
      } else if (ev.type === 'pickup' && ev.x !== undefined && ev.z !== undefined) {
        const label =
          ev.pickupKind === 'magnet'
            ? '黄金の磁力！'
            : ev.pickupKind === 'fever'
              ? '無双フィーバー！'
              : ev.pickupKind === 'heal'
                ? 'HP回復！'
                : '古竜の落雷！';
        this.damageNumbers.spawn(ev.x, ev.y ?? 2.0, ev.z, label, 'label');
        if (ev.pickupKind === 'lightning') {
          this.smartCamera.addShake(0.7, 0.4);
        }
      } else if (ev.type === 'boss_spawn' || ev.type === 'miniboss_spawn') {
        this.smartCamera.addShake(0.65, 0.45);
      } else if (ev.type === 'sfx' && ev.sfx === 'boss_slam') {
        this.smartCamera.addShake(0.55, 0.3);
      }
    }
  }

  /**
   * タイトル画面裏での雰囲気あるシネマティック回転カメラ。
   */
  renderTitlePreview(dt: number): void {
    this.clockTime += dt;
    this.world?.update(this.clockTime, dt);
    const angle = Math.sin(this.clockTime * 0.14) * 0.28;
    const dist = 26;
    this.camera.position.set(Math.sin(angle) * dist, 7.2 + Math.sin(this.clockTime * 0.22) * 0.8, 12 + Math.cos(angle) * 4);
    this.camera.lookAt(0, 12, -120);
    this.renderer.render(this.scene, this.camera);
  }

  renderSnapshot(
    snapshot: WorldSnapshot,
    localPlayerId: string,
    keys: KeyState,
    dt: number,
    interpolate: boolean
  ): void {
    this.clockTime += dt;
    this.world?.update(this.clockTime, dt, snapshot.elapsed, Boolean(snapshot.bossName));

    const alpha = interpolate ? Math.min(1, dt * 15) : 1;

    const drawPlayers = snapshot.players.map((p) => {
      let sp = this.smoothPlayerPos.get(p.id);
      if (!sp || !interpolate || Math.hypot(sp.x - p.x, sp.z - p.z) > 10) {
        sp = { x: p.x, y: p.y, z: p.z };
        this.smoothPlayerPos.set(p.id, sp);
      } else {
        sp.x += (p.x - sp.x) * alpha;
        sp.y += (p.y - sp.y) * alpha;
        sp.z += (p.z - sp.z) * alpha;
      }
      return { ...p, x: sp.x, y: sp.y, z: sp.z };
    });

    const activeEnemyIds = new Set<number>();
    const drawEnemies = snapshot.enemies.map((e) => {
      activeEnemyIds.add(e.id);
      let se = this.smoothEnemyPos.get(e.id);
      if (!se || !interpolate || Math.hypot(se.x - e.x, se.z - e.z) > 10) {
        se = { x: e.x, y: e.y, z: e.z };
        this.smoothEnemyPos.set(e.id, se);
      } else {
        se.x += (e.x - se.x) * alpha;
        se.y += (e.y - se.y) * alpha;
        se.z += (e.z - se.z) * alpha;
      }
      return { ...e, x: se.x, y: se.y, z: se.z };
    });
    for (const id of this.smoothEnemyPos.keys()) {
      if (!activeEnemyIds.has(id)) this.smoothEnemyPos.delete(id);
    }

    const focusPlayer = drawPlayers.find((p) => p.id === localPlayerId) ?? drawPlayers[0];
    if (focusPlayer) {
      this.smartCamera.update(
        this.camera,
        focusPlayer.x,
        focusPlayer.y,
        focusPlayer.z,
        keys,
        dt
      );
    }

    this.playerRigs?.sync(drawPlayers, localPlayerId, this.clockTime, dt);
    this.billboards?.sync(
      this.camera,
      focusPlayer?.x ?? 0,
      focusPlayer?.z ?? 0,
      drawEnemies,
      snapshot.chests,
      this.clockTime
    );
    this.effects?.sync(
      snapshot.gems,
      snapshot.projectiles,
      snapshot.hazards,
      snapshot.props,
      snapshot.pickups,
      snapshot.graceZone,
      this.smartCamera.yaw,
      this.clockTime,
      dt
    );

    this.renderer.render(this.scene, this.camera);
    this.damageNumbers.update(
      this.camera,
      this.renderer.domElement.clientWidth || window.innerWidth,
      this.renderer.domElement.clientHeight || window.innerHeight,
      dt
    );
  }

  /**
   * 背後・死角に迫る敵の方向と脅威度（0..1）を計算する。
   */
  computeRearThreat(snapshot: WorldSnapshot, localPlayerId: string): RearThreat {
    const out: RearThreat = { left: 0, center: 0, right: 0 };
    const p = snapshot.players.find((pl) => pl.id === localPlayerId);
    if (!p) return out;

    const fwdX = -Math.sin(this.smartCamera.yaw);
    const fwdZ = -Math.cos(this.smartCamera.yaw);
    const rgtX = Math.cos(this.smartCamera.yaw);
    const rgtZ = -Math.sin(this.smartCamera.yaw);

    const maxRange = 13;
    for (const e of snapshot.enemies) {
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > maxRange || d < 0.01) continue;
      const nx = dx / d;
      const nz = dz / d;
      const dotF = nx * fwdX + nz * fwdZ;
      if (dotF > 0.25) continue; // 前方視野内は無視
      const dotR = nx * rgtX + nz * rgtZ;
      const threat = (1 - d / maxRange) * (e.isBoss || e.isMiniBoss ? 1.5 : 1.0);
      if (dotR < -0.35) {
        out.left = Math.min(1, Math.max(out.left, threat));
      } else if (dotR > 0.35) {
        out.right = Math.min(1, Math.max(out.right, threat));
      } else {
        out.center = Math.min(1, Math.max(out.center, threat));
      }
    }
    return out;
  }

  dispose(): void {
    this.detachDrag?.();
    this.damageNumbers.dispose();
    this.playerRigs?.dispose();
    this.renderer.dispose();
  }
}
