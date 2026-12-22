import * as THREE from 'three';

interface DamagePop {
  el: HTMLDivElement;
  active: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
  vy: number;
  life: number;
  maxLife: number;
  isCrit: boolean;
}

const POOL_SIZE = 44;

/**
 * オブジェクトプール式の軽量ダメージ数値＆イベントポップアップ表示。
 * DOM要素を事前生成し transform: translate3d のみで更新するため、スマホでも60fpsを維持。
 */
export class DamageNumbers {
  private container: HTMLDivElement;
  private pool: DamagePop[] = [];
  private projVec = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'damage-layer';
    parent.appendChild(this.container);

    for (let i = 0; i < POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.className = 'damage-pop';
      el.style.display = 'none';
      this.container.appendChild(el);
      this.pool.push({
        el,
        active: false,
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        vy: 0,
        life: 0,
        maxLife: 0.7,
        isCrit: false,
      });
    }
  }

  spawn(
    x: number,
    y: number,
    z: number,
    text: string,
    variant: 'normal' | 'crit' | 'player' | 'label'
  ): void {
    let slot = this.pool.find((p) => !p.active);
    if (!slot) {
      // 最古スロットを再利用
      slot = this.pool.reduce((a, b) => (a.life > b.life ? a : b));
    }
    slot.active = true;
    slot.worldX = x + (Math.random() - 0.5) * 0.65;
    slot.worldY = y + Math.random() * 0.25;
    slot.worldZ = z + (Math.random() - 0.5) * 0.65;
    slot.vy = variant === 'crit' ? 2.6 : variant === 'label' ? 1.8 : 2.0;
    slot.life = 0;
    slot.maxLife = variant === 'label' ? 1.2 : variant === 'crit' ? 0.85 : 0.68;
    slot.isCrit = variant === 'crit';

    slot.el.textContent = text;
    slot.el.className = `damage-pop ${variant}`;
    slot.el.style.display = 'block';
  }

  update(camera: THREE.Camera, width: number, height: number, dt: number): void {
    const safeDt = Math.min(0.05, dt);
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life += safeDt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.el.style.display = 'none';
        continue;
      }

      p.worldY += p.vy * safeDt;
      p.vy *= 0.94;

      this.projVec.set(p.worldX, p.worldY, p.worldZ).project(camera);
      if (this.projVec.z > 1) {
        p.el.style.opacity = '0';
        continue;
      }
      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;
      const t = p.life / p.maxLife;
      const scale = p.isCrit
        ? t < 0.18
          ? 0.9 + (t / 0.18) * 0.55
          : 1.45 - (t - 0.18) * 0.45
        : t < 0.15
          ? 0.85 + (t / 0.15) * 0.3
          : 1.0;

      p.el.style.opacity = String(Math.max(0, 1 - Math.pow(t, 1.8)));
      p.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(2)})`;
    }
  }

  clear(): void {
    for (const p of this.pool) {
      p.active = false;
      p.el.style.display = 'none';
    }
  }

  dispose(): void {
    this.container.remove();
  }
}
