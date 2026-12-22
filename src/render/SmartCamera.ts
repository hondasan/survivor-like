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

export const MIN_CAMERA_DISTANCE = 5.5;
export const MAX_CAMERA_DISTANCE = 14.0;
export const DEFAULT_CAMERA_DISTANCE = 8.8;
const HEIGHT_RATIO = 4.8 / 8.8;

/**
 * 強めの背後追従 × エルデンリング寄り距離の三人称カメラ。
 * ・どの方向へ方向転換して走っても、カメラが素早く滑らかに真後ろへ回り込む。
 * ・S（手前方向）押しっぱなし時は入力基準yawをロックして、回転フィードバックループを防止する。
 * ・マウスホイールで距離を 5.5m〜14.0m の間で滑らかにズーム調整可能。
 * ・Q/Eキーおよびマウスドラッグで手動調整可能（操作終了後 0.42秒 で追従復帰）。
 */
export class SmartCamera {
  yaw = 0; // 0 = 北（黄金樹 -Z 方向）を向く
  distance = DEFAULT_CAMERA_DISTANCE;
  targetDistance = DEFAULT_CAMERA_DISTANCE;
  height = 4.8;
  lookAheadHeight = 1.65;

  private shakeTimer = 0;
  private shakeStrength = 0;
  private smoothedTarget = new THREE.Vector3(0, 0, 2);
  private dragging = false;
  private lastDragX = 0;
  private manualHoldTimer = 0;
  private backwardLockActive = false;
  private backwardLockYaw = 0;

  attachDragControls(domElement: HTMLElement): () => void {
    const onDown = (e: PointerEvent) => {
      if (e.button === 0 || e.button === 2) {
        this.dragging = true;
        this.lastDragX = e.clientX;
        this.manualHoldTimer = 0.42;
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastDragX;
      this.lastDragX = e.clientX;
      this.yaw -= dx * 0.0065;
      this.manualHoldTimer = 0.42;
    };
    const onUp = () => {
      this.dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.adjustZoom(e.deltaY * 0.006);
    };
    const onContext = (e: MouseEvent) => e.preventDefault();

    domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    domElement.addEventListener('wheel', onWheel, { passive: false });
    domElement.addEventListener('contextmenu', onContext);

    return () => {
      domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      domElement.removeEventListener('wheel', onWheel);
      domElement.removeEventListener('contextmenu', onContext);
    };
  }

  adjustZoom(delta: number): void {
    this.targetDistance = Math.max(
      MIN_CAMERA_DISTANCE,
      Math.min(MAX_CAMERA_DISTANCE, this.targetDistance + delta)
    );
  }

  addShake(strength: number, duration = 0.25): void {
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  /**
   * 現在のカメラ向き（S押しっぱなし中はロックした開始時yaw）を基準に
   * ワールド空間の移動入力ベクトルを算出する。
   */
  getMoveVector(keys: KeyState): { moveX: number; moveZ: number } {
    if (keys.backward) {
      if (!this.backwardLockActive) {
        this.backwardLockActive = true;
        this.backwardLockYaw = this.yaw;
      }
    } else {
      this.backwardLockActive = false;
    }

    const forwardIn = (keys.forward ? 1 : 0) - (keys.backward ? 1 : 0);
    const rightIn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (forwardIn === 0 && rightIn === 0) {
      return { moveX: 0, moveZ: 0 };
    }

    const refYaw = this.backwardLockActive ? this.backwardLockYaw : this.yaw;
    const fwdX = -Math.sin(refYaw);
    const fwdZ = -Math.cos(refYaw);
    const rgtX = Math.cos(refYaw);
    const rgtZ = -Math.sin(refYaw);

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
    dt: number,
    facingX?: number,
    facingZ?: number,
    isMoving = false
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    // 手動回転（Q/E）
    if (keys.rotateLeft) {
      this.yaw += 1.95 * safeDt;
      this.manualHoldTimer = 0.42;
    }
    if (keys.rotateRight) {
      this.yaw -= 1.95 * safeDt;
      this.manualHoldTimer = 0.42;
    }

    if (!this.dragging && !keys.rotateLeft && !keys.rotateRight && this.manualHoldTimer > 0) {
      this.manualHoldTimer = Math.max(0, this.manualHoldTimer - safeDt);
    }

    // 強めの背後追従：進行方向へ素早く滑らかに回り込む
    if (
      this.manualHoldTimer <= 0 &&
      isMoving &&
      facingX !== undefined &&
      facingZ !== undefined &&
      Math.hypot(facingX, facingZ) > 0.1
    ) {
      const desiredYaw = Math.atan2(-facingX, -facingZ);
      const diff = Math.atan2(Math.sin(desiredYaw - this.yaw), Math.cos(desiredYaw - this.yaw));
      const followRate = keys.backward ? 3.2 : 3.8;
      this.yaw += diff * (1 - Math.exp(-followRate * safeDt));
    }

    // ズーム距離の滑らか補間
    this.distance += (this.targetDistance - this.distance) * (1 - Math.exp(-10 * safeDt));
    this.height = this.distance * HEIGHT_RATIO;

    // 注視点のスムーズ追従
    const desired = new THREE.Vector3(targetX, targetY + this.lookAheadHeight, targetZ);
    this.smoothedTarget.lerp(desired, 1 - Math.exp(-11 * safeDt));

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const camX = this.smoothedTarget.x + sinY * this.distance;
    const camZ = this.smoothedTarget.z + cosY * this.distance;
    const groundY = getTerrainHeight(camX, camZ);
    const camY = Math.max(groundY + 1.9, this.smoothedTarget.y + this.height - this.lookAheadHeight);

    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - safeDt);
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
