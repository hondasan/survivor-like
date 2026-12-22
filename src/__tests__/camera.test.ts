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
  it('移動中はカメラが勝手に回転せず、狙った方向へ真っ直ぐ移動できる', () => {
    const camCtrl = new SmartCamera();
    const cam = new THREE.PerspectiveCamera(56, 1, 0.2, 300);
    const keys = { ...emptyKeys(), right: true };
    const initialYaw = camCtrl.yaw;

    for (let i = 0; i < 90; i++) {
      camCtrl.update(cam, 0, 0, 0, keys, 1 / 60);
    }
    expect(camCtrl.yaw).toBe(initialYaw);
  });

  it('手動回転rotateByと背後リセットresetBehindが正しく動作する', () => {
    const camCtrl = new SmartCamera();
    const cam = new THREE.PerspectiveCamera(56, 1, 0.2, 300);

    camCtrl.rotateBy(0.8);
    expect(camCtrl.yaw).toBeCloseTo(0.8, 4);

    // キャラが東(+1, 0)を向いている状態で背後リセット
    camCtrl.resetBehind(1, 0);
    for (let i = 0; i < 60; i++) {
      camCtrl.update(cam, 0, 0, 0, emptyKeys(), 1 / 60);
    }
    const expected = Math.atan2(-1, 0);
    const diff = Math.abs(Math.atan2(Math.sin(expected - camCtrl.yaw), Math.cos(expected - camCtrl.yaw)));
    expect(diff).toBeLessThan(0.03);
  });

  it('アナログ仮想スティック入力がカメラ基準の移動ベクトルに変換される', () => {
    const camCtrl = new SmartCamera();
    const m = camCtrl.getMoveVector(emptyKeys(), 0.7, -0.5);
    expect(m.moveX).toBeCloseTo(0.7, 3);
    expect(m.moveZ).toBeCloseTo(-0.5, 3);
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
