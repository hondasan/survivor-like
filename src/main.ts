import './styles/main.css';
import { DarkAudioEngine } from './audio/DarkAudio';
import {
  buyMetaUpgrade,
  loadMetaProgress,
  recordRunResult,
  resetMetaUpgrades,
} from './game/meta';
import { FIXED_DT, GameSimulation } from './game/simulation';
import type {
  ClassId,
  ClientInput,
  GameEvent,
  MetaProgress,
  WorldSnapshot,
} from './game/types';
import { P2PManager } from './net/p2p';
import type { LobbyPlayerInfo } from './net/protocol';
import type { KeyState } from './render/SmartCamera';
import { ThreeRenderer } from './render/ThreeRenderer';
import { GameHUD } from './ui/GameHUD';
import { Overlays } from './ui/Overlays';
import { TitleScreen } from './ui/TitleScreen';
import { TouchControls } from './ui/TouchControls';

type AppMode = 'title' | 'solo' | 'coop_host' | 'coop_guest';

const appRoot = document.getElementById('app')!;
const canvasContainer = document.createElement('div');
canvasContainer.id = 'canvas-container';
appRoot.appendChild(canvasContainer);

const audio = new DarkAudioEngine();
const renderer = new ThreeRenderer(canvasContainer);

let meta: MetaProgress = loadMetaProgress();
let appMode: AppMode = 'title';
let localPlayerId = 'local';
let localClass: ClassId = 'vagabond';
let sim: GameSimulation | null = null;
let latestGuestSnapshot: WorldSnapshot | null = null;
let remoteInput: ClientInput = { moveX: 0, moveZ: 0, yaw: 0 };
let resultRecorded = false;
let currentSnapshot: WorldSnapshot | null = null;

const touchControls = new TouchControls(appRoot, {
  isActive: () => appMode !== 'title' && overlays.getMode() === 'none',
  onRotate: (deltaRad) => renderer.smartCamera.rotateBy(deltaRad),
  onZoom: (delta) => renderer.smartCamera.adjustZoom(delta),
});

function resetCameraBehindLocal(): void {
  const snap = currentSnapshot;
  if (!snap) return;
  const p = snap.players.find((pl) => pl.id === localPlayerId);
  if (p) {
    renderer.smartCamera.resetBehind(p.facingX, p.facingZ);
  }
}

const keys: KeyState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  rotateLeft: false,
  rotateRight: false,
};

function getLocalLobbyInfo(): LobbyPlayerInfo {
  return {
    id: p2p.role === 'host' ? 'host' : 'guest',
    name: p2p.role === 'host' ? '褪せ人' : '協力霊',
    classId: localClass,
    metaLevels: { ...meta.upgrades },
    isHost: p2p.role === 'host',
  };
}

const p2p = new P2PManager({
  onStatus(status) {
    titleScreen.updateLobby(p2p.roomCode, p2p.players, status, '');
  },
  onError(error) {
    titleScreen.updateLobby(p2p.roomCode, p2p.players, undefined, error);
  },
  onLobbyState(code, players) {
    titleScreen.openLobby(p2p.role === 'host' ? 'host' : 'guest', code, players);
  },
  onMatchStart(players) {
    startCoopMatch(players);
  },
  onRemoteInput(input) {
    remoteInput = input;
  },
  onSnapshot(snap) {
    latestGuestSnapshot = snap;
  },
  onEvents(events) {
    handleEvents(events);
  },
  onPickUpgrade(choiceIndex) {
    if (appMode === 'coop_host' && sim) {
      sim.pickUpgrade('guest', choiceIndex);
    }
  },
  onPauseToggle() {
    if (appMode === 'coop_host' && sim) {
      sim.togglePause();
    }
  },
  onReturnLobby() {
    returnToTitle();
  },
  onDisconnect() {
    if (appMode === 'coop_host' || appMode === 'coop_guest') {
      hud.showBanner('協力霊との接続が切れました');
      if (appMode === 'coop_guest') {
        window.setTimeout(() => returnToTitle(), 1800);
      }
    }
  },
});

const titleScreen = new TitleScreen(meta, {
  onSelectClass(cid) {
    localClass = cid;
    if (p2p.role !== 'none') {
      p2p.updateLocalClass(getLocalLobbyInfo());
    }
  },
  onStartSolo(cid) {
    audio.unlock();
    localClass = cid;
    startSoloMatch();
  },
  onHostLobby(cid) {
    audio.unlock();
    localClass = cid;
    titleScreen.openLobby('host', '------', [], '召喚サインを設置中...');
    p2p.hostRoom({
      id: 'host',
      name: '褪せ人',
      classId: cid,
      metaLevels: { ...meta.upgrades },
      isHost: true,
    }).catch(() => {});
  },
  onJoinLobby(code, cid) {
    audio.unlock();
    localClass = cid;
    titleScreen.updateLobby(code, [], 'ホストへ接続中...', '');
    p2p.joinRoom(code, {
      id: 'guest',
      name: '協力霊',
      classId: cid,
      metaLevels: { ...meta.upgrades },
      isHost: false,
    }).catch(() => {});
  },
  onStartCoopMatch() {
    p2p.broadcastStartMatch();
  },
  onLeaveLobby() {
    p2p.disconnect();
    titleScreen.closeLobby();
  },
  onBuyMeta(id) {
    audio.unlock();
    meta = buyMetaUpgrade(meta, id);
    titleScreen.setMeta(meta);
    audio.playSfx('rune');
  },
  onResetMeta() {
    meta = resetMetaUpgrades(meta);
    titleScreen.setMeta(meta);
  },
});

const hud = new GameHUD(audio.volume, audio.muted, {
  onToggleMute() {
    audio.unlock();
    audio.setMuted(!audio.muted);
    hud.setMuteLabel(audio.muted);
  },
  onVolumeChange(val) {
    audio.unlock();
    audio.setVolume(val);
  },
  onTogglePause() {
    togglePauseAction();
  },
  onResetCamera() {
    resetCameraBehindLocal();
  },
});

const overlays = new Overlays({
  onPickUpgrade(index) {
    audio.unlock();
    if (appMode === 'coop_guest') {
      p2p.sendPickUpgrade(index);
      audio.playSfx('rune');
    } else if (sim) {
      sim.pickUpgrade(localPlayerId, index);
      audio.playSfx('rune');
    }
  },
  onResume() {
    togglePauseAction();
  },
  onReturnTitle() {
    if (appMode === 'coop_host' || appMode === 'coop_guest') {
      p2p.sendReturnLobby();
    }
    returnToTitle();
  },
  onRetrySolo() {
    startSoloMatch();
  },
  onChestClose() {
    if (appMode === 'solo' && sim && sim.phase === 'paused') {
      sim.phase = 'playing';
    }
  },
});

appRoot.appendChild(titleScreen.root);
appRoot.appendChild(hud.root);
appRoot.appendChild(overlays.root);

function startSoloMatch(): void {
  appMode = 'solo';
  localPlayerId = 'local';
  resultRecorded = false;
  latestGuestSnapshot = null;
  renderer.smartCamera.yaw = 0;
  renderer.damageNumbers.clear();
  touchControls.reset();

  sim = new GameSimulation([
    {
      id: 'local',
      name: '褪せ人',
      classId: localClass,
      metaLevels: { ...meta.upgrades },
    },
  ]);

  audio.setBossMode(false);
  titleScreen.hide();
  overlays.hideAll();
  hud.show();
  hud.showBanner('狭間の荒野', '黄金樹の導きに従え');
}

function startCoopMatch(players: LobbyPlayerInfo[]): void {
  resultRecorded = false;
  latestGuestSnapshot = null;
  renderer.smartCamera.yaw = 0;
  renderer.damageNumbers.clear();
  touchControls.reset();
  remoteInput = { moveX: 0, moveZ: 0, yaw: 0 };

  if (p2p.role === 'host') {
    appMode = 'coop_host';
    localPlayerId = 'host';
    sim = new GameSimulation(
      players.map((p) => ({
        id: p.isHost ? 'host' : 'guest',
        name: p.name,
        classId: p.classId,
        metaLevels: p.metaLevels,
      }))
    );
  } else {
    appMode = 'coop_guest';
    localPlayerId = 'guest';
    sim = null;
  }

  audio.setBossMode(false);
  titleScreen.closeLobby();
  titleScreen.hide();
  overlays.hideAll();
  hud.show();
  hud.showBanner('協力プレイ開始', '共に大ルーンを目指せ');
}

function returnToTitle(): void {
  if (p2p.role !== 'none') {
    p2p.disconnect();
  }
  appMode = 'title';
  sim = null;
  latestGuestSnapshot = null;
  audio.setBossMode(false);
  overlays.hideAll();
  hud.hide();
  titleScreen.closeLobby();
  titleScreen.setMeta(meta);
  titleScreen.show();
}

function togglePauseAction(): void {
  if (appMode === 'solo' && sim) {
    if (sim.phase === 'playing' || sim.phase === 'paused') {
      sim.togglePause();
    }
  } else if (appMode === 'coop_host' && sim) {
    if (sim.phase === 'playing' || sim.phase === 'paused') {
      sim.togglePause();
    }
  } else if (appMode === 'coop_guest') {
    p2p.sendPauseToggle();
  }
}

function handleEvents(events: GameEvent[]): void {
  renderer.handleEvents(events);
  for (const ev of events) {
    if (ev.type === 'sfx' && ev.sfx) {
      audio.playSfx(ev.sfx);
    } else if (ev.type === 'wave_banner' && ev.title) {
      hud.showBanner(ev.title, ev.subtitle);
    } else if (ev.type === 'miniboss_spawn' && ev.title) {
      hud.showBanner(ev.title, ev.subtitle);
    } else if (ev.type === 'boss_spawn' && ev.title) {
      audio.setBossMode(true);
      hud.showBanner(ev.title, ev.subtitle);
    } else if (ev.type === 'chest_opened') {
      if (!ev.playerId || ev.playerId === localPlayerId) {
        if (appMode === 'solo' && sim && sim.phase === 'playing') {
          sim.phase = 'paused';
        }
        overlays.showChestResult(
          ev.title ?? '大ルーンの恩恵',
          ev.subtitle ?? '',
          ev.bonusXp ?? 0,
          Boolean(ev.evolved)
        );
      } else {
        hud.showBanner(ev.title ?? '協力霊が宝箱を開けた', ev.subtitle);
      }
    } else if (ev.type === 'grace_complete' && ev.title) {
      hud.showBanner(ev.title, ev.subtitle);
    } else if (ev.type === 'player_down') {
      hud.showBanner('霊碑化', '相方の接近か時間経過で復活する');
    } else if (ev.type === 'player_revive') {
      hud.showBanner('復活', '祝福の光が再び灯った');
    }
  }
}

// キーボード入力
function setKey(code: string, pressed: boolean): void {
  switch (code) {
    case 'KeyW':
    case 'ArrowUp':
      keys.forward = pressed;
      break;
    case 'KeyS':
    case 'ArrowDown':
      keys.backward = pressed;
      break;
    case 'KeyA':
    case 'ArrowLeft':
      keys.left = pressed;
      break;
    case 'KeyD':
    case 'ArrowRight':
      keys.right = pressed;
      break;
    case 'KeyQ':
      keys.rotateLeft = pressed;
      break;
    case 'KeyE':
      keys.rotateRight = pressed;
      break;
  }
}

window.addEventListener('keydown', (e) => {
  setKey(e.code, true);
  if (e.code === 'Escape' || e.code === 'KeyP') {
    togglePauseAction();
  } else if (e.code === 'KeyR') {
    resetCameraBehindLocal();
  }
  if (overlays.getMode() === 'level_up') {
    if (e.code === 'Digit1') {
      if (appMode === 'coop_guest') p2p.sendPickUpgrade(0);
      else sim?.pickUpgrade(localPlayerId, 0);
    } else if (e.code === 'Digit2') {
      if (appMode === 'coop_guest') p2p.sendPickUpgrade(1);
      else sim?.pickUpgrade(localPlayerId, 1);
    } else if (e.code === 'Digit3') {
      if (appMode === 'coop_guest') p2p.sendPickUpgrade(2);
      else sim?.pickUpgrade(localPlayerId, 2);
    }
  }
});

window.addEventListener('keyup', (e) => setKey(e.code, false));

window.addEventListener('blur', () => {
  keys.forward = false;
  keys.backward = false;
  keys.left = false;
  keys.right = false;
  keys.rotateLeft = false;
  keys.rotateRight = false;
});

window.addEventListener('resize', () => {
  renderer.resize(window.innerWidth, window.innerHeight);
});

// メインループ
let lastTime = performance.now();
let accumulator = 0;
let snapshotSendTimer = 0;
let inputSendTimer = 0;

function syncPhaseOverlays(snap: WorldSnapshot): void {
  if (snap.phase === 'level_up') {
    overlays.showLevelUp(snap, localPlayerId);
  } else if (snap.phase === 'paused') {
    if (overlays.getMode() !== 'chest' && overlays.getMode() !== 'pause') {
      overlays.showPause();
    }
  } else if (snap.phase === 'victory' || snap.phase === 'defeat') {
    if (!resultRecorded) {
      resultRecorded = true;
      const victory = snap.phase === 'victory';
      const metaGain = Math.max(
        30,
        Math.round(snap.totalRunesEarned * (victory ? 0.55 : 0.28) + snap.kills * 2)
      );
      meta = recordRunResult(meta, metaGain, snap.kills, snap.elapsed, victory);
      audio.setBossMode(false);
      overlays.showResult(
        victory,
        snap.elapsed,
        snap.kills,
        metaGain,
        appMode !== 'solo'
      );
    }
  } else if (snap.phase === 'playing' && overlays.getMode() !== 'none' && overlays.getMode() !== 'chest') {
    overlays.hideAll();
  }
}

function loop(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (appMode === 'title') {
    renderer.renderTitlePreview(dt);
  } else if ((appMode === 'solo' || appMode === 'coop_host') && sim) {
    const move = renderer.smartCamera.getMoveVector(keys, touchControls.analogX, touchControls.analogZ);
    sim.setInput(localPlayerId, {
      moveX: move.moveX,
      moveZ: move.moveZ,
      yaw: renderer.smartCamera.yaw,
    });
    if (appMode === 'coop_host') {
      sim.setInput('guest', remoteInput);
    }

    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      sim.step(FIXED_DT);
      accumulator -= FIXED_DT;
    }

    const events = sim.drainEvents();
    if (events.length > 0) {
      handleEvents(events);
      if (appMode === 'coop_host') p2p.sendEvents(events);
    }

    const snap = sim.getSnapshot();
    currentSnapshot = snap;
    if (snap.phase !== 'playing') {
      touchControls.reset();
    }
    if (appMode === 'coop_host') {
      snapshotSendTimer += dt;
      if (snapshotSendTimer >= 0.05) {
        snapshotSendTimer = 0;
        p2p.sendSnapshot(snap);
      }
    }

    renderer.renderSnapshot(snap, localPlayerId, keys, dt, false);
    const threat = renderer.computeRearThreat(snap, localPlayerId);
    hud.update(snap, localPlayerId, renderer.smartCamera.yaw, threat);
    syncPhaseOverlays(snap);
  } else if (appMode === 'coop_guest') {
    inputSendTimer += dt;
    if (inputSendTimer >= 0.033) {
      inputSendTimer = 0;
      const move = renderer.smartCamera.getMoveVector(keys, touchControls.analogX, touchControls.analogZ);
      p2p.sendInput({
        moveX: move.moveX,
        moveZ: move.moveZ,
        yaw: renderer.smartCamera.yaw,
      });
    }

    if (latestGuestSnapshot) {
      currentSnapshot = latestGuestSnapshot;
      if (latestGuestSnapshot.phase !== 'playing') {
        touchControls.reset();
      }
      renderer.renderSnapshot(latestGuestSnapshot, localPlayerId, keys, dt, true);
      const threat = renderer.computeRearThreat(latestGuestSnapshot, localPlayerId);
      hud.update(latestGuestSnapshot, localPlayerId, renderer.smartCamera.yaw, threat);
      syncPhaseOverlays(latestGuestSnapshot);
    } else {
      renderer.renderTitlePreview(dt);
    }
  }

  requestAnimationFrame(loop);
}

// 起動
renderer.init().then(() => {
  requestAnimationFrame(loop);
});
