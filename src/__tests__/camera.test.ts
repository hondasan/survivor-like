import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMERA_DISTANCE,
  MAX_CAMERA_DISTANCE,
  MIN_CAMERA_DISTANCE,
  SmartCamera,
  type KeyState,
} from '../render/SmartCamera';

function emptyKeys(): KeyState {
  return {
    forward: false,
    backward: false,
    left: false,
    right: false,
    rotateLeft: false,
    rotateRight: false,
  };
}

describe('SmartCamera', () => {
  it('移動方向へ強めに背後追従して収束する', () => {
    const camCtrl = new SmartCamera();
    const cam = new THREE.PerspectiveCamera(56, 1, 0.2, 300);
    const keys = { ...emptyKeys(), right: true };

    // 右方向 (+X, 0) へ移動中のプレイヤー
    for (let i = 0; i < 90; i++) {
      camCtrl.update(cam, 0, 0, 0, keys, 1 / 60, 1, 0, true);
    }
    const desiredYaw = Math.atan2(-1, 0);
    const diff = Math.abs(Math.atan2(Math.sin(desiredYaw - camCtrl.yaw), Math.cos(desiredYaw - camCtrl.yaw)));
    expect(diff).toBeLessThan(0.08);
  });

  it('Sキー押しっぱなし時は入力基準yawがロックされて移動方向が反転暴走しない', () => {
    const camCtrl = new SmartCamera();
    const cam = new THREE.PerspectiveCamera(56, 1, 0.2, 300);
    const keys = { ...emptyKeys(), backward: true };

    const firstMove = camCtrl.getMoveVector(keys);
    expect(firstMove.moveZ).toBeCloseTo(1, 3);

    // カメラが180度近く背後へ回り込んでも、S押しっぱなし中は同じワールド方向(+Z)を保つ
    for (let i = 0; i < 120; i++) {
      const m = camCtrl.getMoveVector(keys);
      expect(m.moveZ).toBeCloseTo(1, 3);
      camCtrl.update(cam, 0, 0, i * 0.1, keys, 1 / 60, m.moveX, m.moveZ, true);
    }

    // カメラ自身は +Z 進行方向の背後 (yaw ≈ ±π) へ綺麗に回り込んでいる
    const desiredYaw = Math.atan2(0, -1);
    const diff = Math.abs(Math.atan2(Math.sin(desiredYaw - camCtrl.yaw), Math.cos(desiredYaw - camCtrl.yaw)));
    expect(diff).toBeLessThan(0.1);
  });

  it('ホイールズーム距離が5.5m〜14.0mの範囲にクランプされる', () => {
    const camCtrl = new SmartCamera();
    expect(camCtrl.distance).toBe(DEFAULT_CAMERA_DISTANCE);

    camCtrl.adjustZoom(-50);
    expect(camCtrl.targetDistance).toBe(MIN_CAMERA_DISTANCE);

    camCtrl.adjustZoom(100);
    expect(camCtrl.targetDistance).toBe(MAX_CAMERA_DISTANCE);
  });
});
