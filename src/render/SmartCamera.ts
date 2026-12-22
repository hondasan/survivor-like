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
export const DEFAULT_CAMERA_DISTANCE = 9.2;
const HEIGHT_RATIO = 5.1 / 9.2;

/**
 * 固定向きカメラ＋手動回転＋背後リセットボタン対応カメラ。
 * ・移動中はカメラが勝手に回転せず、WASD / 左仮想スティックで
 *   思い通りの360°方向へスイスイ移動・回避できる。
 * ・マウスドラッグ / Q・E / スマホ右画面スワイプで自由に手動回転可能。
 * ・Rキー / HUD「背後」ボタンで滑らかにキャラの真後ろへ視点リセット。
 * ・ホイール / 2本指ピンチで距離を 5.5m〜14.0m の範囲でズーム調整。
 */
export class SmartCamera {
  yaw = 0; // 0 = 北（黄金樹 -Z 方向）を向く
  distance = DEFAULT_CAMERA_DISTANCE;
  targetDistance = DEFAULT_CAMERA_DISTANCE;
  height = 5.1;
  lookAheadHeight = 1.65;

  private shakeTimer = 0;
  private shakeStrength = 0;
  private smoothedTarget = new THREE.Vector3(0, 0, 2);
  private dragging = false;
  private lastDragX = 0;
  private resetTargetYaw: number | null = null;

  attachDragControls(domElement: HTMLElement): () => void {
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return; // タッチ操作は TouchControls 側で処理
      if (e.button === 0 || e.button === 2) {
        this.dragging = true;
        this.lastDragX = e.clientX;
        this.resetTargetYaw = null;
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!this.dragging || e.pointerType === 'touch') return;
      const dx = e.clientX - this.lastDragX;
      this.lastDragX = e.clientX;
      this.rotateBy(-dx * 0.0065);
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

  rotateBy(deltaRad: number): void {
    this.yaw += deltaRad;
    this.resetTargetYaw = null;
  }

  resetBehind(facingX: number, facingZ: number): void {
    if (Math.hypot(facingX, facingZ) < 0.05) return;
    this.resetTargetYaw = Math.atan2(-facingX, -facingZ);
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
   * 現在のカメラ向き基準でワールド空間の移動入力ベクトルを算出する。
   * analogX: 右が正 (-1..1), analogZ: 手前が正 (-1..1)
   */
  getMoveVector(keys: KeyState, analogX = 0, analogZ = 0): { moveX: number; moveZ: number } {
    const keyRight = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const keyForward = (keys.forward ? 1 : 0) - (keys.backward ? 1 : 0);

    const rightIn = keyRight !== 0 ? keyRight : analogX;
    const forwardIn = keyForward !== 0 ? keyForward : -analogZ;

    if (Math.abs(forwardIn) < 0.01 && Math.abs(rightIn) < 0.01) {
      return { moveX: 0, moveZ: 0 };
    }

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rgtX = Math.cos(this.yaw);
    const rgtZ = -Math.sin(this.yaw);

    let mx = fwdX * forwardIn + rgtX * rightIn;
    let mz = fwdZ * forwardIn + rgtZ * rightIn;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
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
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    // 手動回転（Q/E）
    if (keys.rotateLeft) this.rotateBy(2.0 * safeDt);
    if (keys.rotateRight) this.rotateBy(-2.0 * safeDt);

    // 背後リセットアニメーション（Rキー・HUDボタン）
    if (this.resetTargetYaw !== null) {
      const diff = Math.atan2(
        Math.sin(this.resetTargetYaw - this.yaw),
        Math.cos(this.resetTargetYaw - this.yaw)
      );
      if (Math.abs(diff) < 0.015) {
        this.yaw = this.resetTargetYaw;
        this.resetTargetYaw = null;
      } else {
        this.yaw += diff * (1 - Math.exp(-11 * safeDt));
      }
    }

    // ズーム距離の滑らか補間
    this.distance += (this.targetDistance - this.distance) * (1 - Math.exp(-10 * safeDt));
    this.height = this.distance * HEIGHT_RATIO;

    // 注視点のスムーズ追従
    const desired = new THREE.Vector3(targetX, targetY + this.lookAheadHeight, targetZ);
    this.smoothedTarget.lerp(desired, 1 - Math.exp(-12 * safeDt));

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const camX = this.smoothedTarget.x + sinY * this.distance;
    const camZ = this.smoothedTarget.z + cosY * this.distance;
    const groundY = getTerrainHeight(camX, camZ);
    const camY = Math.max(groundY + 2.0, this.smoothedTarget.y + this.height - this.lookAheadHeight);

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
