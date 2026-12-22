import * as THREE from 'three';
import { getTerrainHeight } from '../game/terrain';

export interface KeyState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  rotateLeft: boolean;
  rotateRight: boolean;
}

/**
 * 三人称ビハインド視点 × WASD完結のスマート自動追従カメラ。
 * ・A/D移動時（かつS後退を含まない時）のみ緩やかにカメラが追従回転する。
 * ・S（後退）時はカメラを反転させず「引き撃ち」視点を維持する。
 * ・Q/Eキーおよびマウスドラッグで任意に角度を微調整可能。
 */
export class SmartCamera {
  yaw = 0; // 0 = 北（黄金樹 -Z 方向）を向く
  distance = 12.2;
  height = 7.4;
  lookAheadHeight = 1.9;
  private shakeTimer = 0;
  private shakeStrength = 0;
  private smoothedTarget = new THREE.Vector3(0, 0, 2);
  private dragging = false;
  private lastDragX = 0;

  attachDragControls(domElement: HTMLElement): () => void {
    const onDown = (e: PointerEvent) => {
      if (e.button === 0 || e.button === 2) {
        this.dragging = true;
        this.lastDragX = e.clientX;
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastDragX;
      this.lastDragX = e.clientX;
      this.yaw -= dx * 0.0065;
    };
    const onUp = () => {
      this.dragging = false;
    };
    const onContext = (e: MouseEvent) => e.preventDefault();

    domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    domElement.addEventListener('contextmenu', onContext);

    return () => {
      domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      domElement.removeEventListener('contextmenu', onContext);
    };
  }

  addShake(strength: number, duration = 0.25): void {
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  /**
   * 現在のカメラ向きを基準にしたワールド空間の移動入力ベクトルを返す。
   */
  getMoveVector(keys: KeyState): { moveX: number; moveZ: number } {
    const forwardIn = (keys.forward ? 1 : 0) - (keys.backward ? 1 : 0);
    const rightIn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (forwardIn === 0 && rightIn === 0) {
      return { moveX: 0, moveZ: 0 };
    }
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rgtX = Math.cos(this.yaw);
    const rgtZ = -Math.sin(this.yaw);

    let mx = fwdX * forwardIn + rgtX * rightIn;
    let mz = fwdZ * forwardIn + rgtZ * rightIn;
    const len = Math.hypot(mx, mz) || 1;
    mx /= len;
    mz /= len;
    return { moveX: mx, moveZ: mz };
  }

  update(
    camera: THREE.PerspectiveCamera,
    targetX: number,
    targetY: number,
    targetZ: number,
    keys: KeyState,
    dt: number
  ): void {
    // 手動回転（Q/E）
    if (keys.rotateLeft) this.yaw += 1.85 * dt;
    if (keys.rotateRight) this.yaw -= 1.85 * dt;

    // スマート自動追従（S後退時は回転せず引き撃ちを維持）
    if (!keys.backward && !this.dragging && !keys.rotateLeft && !keys.rotateRight) {
      const strafe = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      if (strafe !== 0) {
        const autoSpeed = keys.forward ? 0.85 : 0.62;
        this.yaw -= strafe * autoSpeed * dt;
      }
    }

    // 注視点のスムーズ追従
    const desired = new THREE.Vector3(targetX, targetY + this.lookAheadHeight, targetZ);
    this.smoothedTarget.lerp(desired, Math.min(1, dt * 8.5));

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const camX = this.smoothedTarget.x + sinY * this.distance;
    const camZ = this.smoothedTarget.z + cosY * this.distance;
    const groundY = getTerrainHeight(camX, camZ);
    const camY = Math.max(groundY + 2.1, this.smoothedTarget.y + this.height - this.lookAheadHeight);

    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeTimer > 0 ? this.shakeStrength * (this.shakeTimer / 0.25) : 0;
      sx = (Math.random() - 0.5) * decay;
      sy = (Math.random() - 0.5) * decay;
    } else {
      this.shakeStrength = 0;
    }

    camera.position.set(camX + sx, camY + sy, camZ);
    camera.lookAt(
      this.smoothedTarget.x,
      this.smoothedTarget.y,
      this.smoothedTarget.z
    );
  }
}
