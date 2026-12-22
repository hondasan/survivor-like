import { CLASSES, TALISMANS, WEAPONS } from '../game/content';
import { FIELD_RADIUS } from '../game/terrain';
import type { WorldSnapshot } from '../game/types';
import type { RearThreat } from '../render/ThreeRenderer';

export interface GameHUDCallbacks {
  onToggleMute: () => void;
  onVolumeChange: (val: number) => void;
  onTogglePause: () => void;
  onResetCamera: () => void;
}

export class GameHUD {
  readonly root: HTMLDivElement;
  private rearLeft: HTMLDivElement;
  private rearCenter: HTMLDivElement;
  private rearRight: HTMLDivElement;
  private hpFill: HTMLDivElement;
  private hpText: HTMLSpanElement;
  private allyBlock: HTMLDivElement;
  private allyName: HTMLSpanElement;
  private allyHpText: HTMLSpanElement;
  private allyHpFill: HTMLDivElement;
  private weaponRow: HTMLDivElement;
  private talismanRow: HTMLDivElement;
  private xpFill: HTMLDivElement;
  private lvText: HTMLSpanElement;
  private timerText: HTMLSpanElement;
  private killsText: HTMLSpanElement;
  private bossWrap: HTMLDivElement;
  private bossName: HTMLDivElement;
  private bossFill: HTMLDivElement;
  private minimapCtx: CanvasRenderingContext2D;
  private muteBtn: HTMLButtonElement;
  private bannerContainer: HTMLDivElement;
  private comboWrap: HTMLDivElement;
  private comboNum: HTMLSpanElement;
  private feverWrap: HTMLDivElement;
  private feverFill: HTMLDivElement;

  constructor(initialVolume: number, initialMuted: boolean, callbacks: GameHUDCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'game-hud';
    this.root.style.display = 'none';

    this.root.innerHTML = `
      <div class="rear-warning">
        <div class="rear-edge rear-edge-left" id="rear-l"></div>
        <div class="rear-edge rear-edge-center" id="rear-c"></div>
        <div class="rear-edge rear-edge-right" id="rear-r"></div>
      </div>

      <div class="hud-top-left">
        <div class="hp-block">
          <div class="hp-label"><span>HP</span><span id="hud-hp-text">100 / 100</span></div>
          <div class="hp-bar-outer"><div class="hp-bar-inner" id="hud-hp-fill"></div></div>
        </div>
        <div class="hp-block" id="hud-ally-block" style="display:none;">
          <div class="hp-label"><span id="hud-ally-name">協力霊</span><span id="hud-ally-text"></span></div>
          <div class="hp-bar-outer" style="height:8px;"><div class="hp-bar-inner ally" id="hud-ally-fill"></div></div>
        </div>
        <div class="slots-row" id="hud-weapons"></div>
        <div class="slots-row" id="hud-talismans"></div>
      </div>

      <div class="hud-top-center">
        <div class="hud-stats-line">
          <span id="hud-lv">LV.1</span>
          <span class="hud-timer" id="hud-timer">00:00</span>
          <span id="hud-kills">撃破 0</span>
        </div>
        <div class="xp-bar-outer"><div class="xp-bar-inner" id="hud-xp-fill"></div></div>
        <div class="fever-bar-wrap" id="hud-fever-wrap" style="display:none;">
          <div class="fever-label">黄金律フィーバー</div>
          <div class="fever-bar-outer"><div class="fever-bar-inner" id="hud-fever-fill"></div></div>
        </div>
      </div>

      <div class="combo-wrap" id="hud-combo" style="display:none;">
        <span class="combo-num" id="hud-combo-num">0</span>
        <span class="combo-label">COMBO</span>
      </div>

      <div class="hud-top-right">
        <div class="minimap-wrap">
          <canvas id="hud-minimap" width="124" height="124"></canvas>
        </div>
        <div class="hud-controls">
          <input type="range" id="hud-vol" min="0" max="1" step="0.05" value="${initialVolume}" style="width:66px; accent-color:#c8a96e;" title="音量" />
          <button class="elden-btn small" id="hud-reset-cam" title="背後へ視点リセット (R)">背後</button>
          <button class="elden-btn small" id="hud-mute">${initialMuted ? '消音' : '音'}</button>
          <button class="elden-btn small" id="hud-pause">一時停止</button>
        </div>
      </div>

      <div class="hud-bottom-left">
        WASD / 左スティック：移動 ／ ドラッグ / 右スワイプ：視点 ／ R・背後：リセット
      </div>

      <div class="boss-bar-wrap" id="hud-boss" style="display:none;">
        <div class="boss-name" id="hud-boss-name"></div>
        <div class="boss-hp-outer"><div class="boss-hp-inner" id="hud-boss-fill"></div></div>
      </div>

      <div id="hud-banners"></div>
    `;

    this.rearLeft = this.root.querySelector('#rear-l')!;
    this.rearCenter = this.root.querySelector('#rear-c')!;
    this.rearRight = this.root.querySelector('#rear-r')!;
    this.hpFill = this.root.querySelector('#hud-hp-fill')!;
    this.hpText = this.root.querySelector('#hud-hp-text')!;
    this.allyBlock = this.root.querySelector('#hud-ally-block')!;
    this.allyName = this.root.querySelector('#hud-ally-name')!;
    this.allyHpText = this.root.querySelector('#hud-ally-text')!;
    this.allyHpFill = this.root.querySelector('#hud-ally-fill')!;
    this.weaponRow = this.root.querySelector('#hud-weapons')!;
    this.talismanRow = this.root.querySelector('#hud-talismans')!;
    this.xpFill = this.root.querySelector('#hud-xp-fill')!;
    this.lvText = this.root.querySelector('#hud-lv')!;
    this.timerText = this.root.querySelector('#hud-timer')!;
    this.killsText = this.root.querySelector('#hud-kills')!;
    this.bossWrap = this.root.querySelector('#hud-boss')!;
    this.bossName = this.root.querySelector('#hud-boss-name')!;
    this.bossFill = this.root.querySelector('#hud-boss-fill')!;
    this.muteBtn = this.root.querySelector('#hud-mute')!;
    this.bannerContainer = this.root.querySelector('#hud-banners')!;
    this.comboWrap = this.root.querySelector('#hud-combo')!;
    this.comboNum = this.root.querySelector('#hud-combo-num')!;
    this.feverWrap = this.root.querySelector('#hud-fever-wrap')!;
    this.feverFill = this.root.querySelector('#hud-fever-fill')!;

    const mm = this.root.querySelector<HTMLCanvasElement>('#hud-minimap')!;
    this.minimapCtx = mm.getContext('2d')!;

    this.root.querySelector('#hud-reset-cam')!.addEventListener('click', () => callbacks.onResetCamera());
    this.muteBtn.addEventListener('click', () => callbacks.onToggleMute());
    this.root.querySelector<HTMLInputElement>('#hud-vol')!.addEventListener('input', (e) => {
      callbacks.onVolumeChange(Number((e.target as HTMLInputElement).value));
    });
    this.root.querySelector('#hud-pause')!.addEventListener('click', () => callbacks.onTogglePause());
  }

  setMuteLabel(muted: boolean): void {
    this.muteBtn.textContent = muted ? '消音' : '音';
  }

  show(): void {
    this.root.style.display = 'block';
  }

  hide(): void {
    this.root.style.display = 'none';
  }

  showBanner(title: string, subtitle?: string): void {
    const el = document.createElement('div');
    el.className = 'banner-toast';
    el.innerHTML = `
      <div class="banner-toast-title">${title}</div>
      ${subtitle ? `<div class="banner-toast-sub">${subtitle}</div>` : ''}
    `;
    this.bannerContainer.appendChild(el);
    window.setTimeout(() => el.remove(), 3500);
  }

  update(
    snap: WorldSnapshot,
    localPlayerId: string,
    cameraYaw: number,
    rearThreat: RearThreat
  ): void {
    const local = snap.players.find((p) => p.id === localPlayerId) ?? snap.players[0];
    if (local) {
      if (local.downed) {
        this.hpText.textContent = `霊碑化 蘇生 ${Math.round(local.reviveProgress * 100)}%`;
        this.hpFill.className = 'hp-bar-inner revive';
        this.hpFill.style.width = `${Math.round(local.reviveProgress * 100)}%`;
      } else {
        this.hpText.textContent = `${local.hp} / ${local.maxHp}`;
        this.hpFill.className = 'hp-bar-inner';
        this.hpFill.style.width = `${Math.max(0, (local.hp / Math.max(1, local.maxHp)) * 100)}%`;
      }

      this.weaponRow.innerHTML = local.weapons
        .map((w) => {
          const def = WEAPONS[w.id];
          return `
            <div class="slot-box ${w.evolved ? 'evolved' : ''}" title="${w.evolved ? def.evolvedName : def.name}">
              <img src="./assets/${def.iconKey}.webp" alt="${def.name}" />
              <span class="slot-lv">${w.evolved ? '★' : w.level}</span>
            </div>
          `;
        })
        .join('');

      this.talismanRow.innerHTML = local.talismans
        .map((t) => {
          const def = TALISMANS[t.id];
          return `
            <div class="slot-box" title="${def.name}">
              <span class="talisman-sym">${def.symbol}</span>
              <span class="slot-lv">${t.level}</span>
            </div>
          `;
        })
        .join('');
    }

    // 協力霊HP
    const ally = snap.players.find((p) => p.id !== localPlayerId);
    if (ally) {
      this.allyBlock.style.display = 'flex';
      this.allyName.textContent = `協力霊・${CLASSES[ally.classId].name}`;
      if (ally.downed) {
        this.allyHpText.textContent = `蘇生中 ${Math.round(ally.reviveProgress * 100)}%`;
        this.allyHpFill.className = 'hp-bar-inner revive';
        this.allyHpFill.style.width = `${Math.round(ally.reviveProgress * 100)}%`;
      } else {
        this.allyHpText.textContent = `${ally.hp}/${ally.maxHp}`;
        this.allyHpFill.className = 'hp-bar-inner ally';
        this.allyHpFill.style.width = `${Math.max(0, (ally.hp / Math.max(1, ally.maxHp)) * 100)}%`;
      }
    } else {
      this.allyBlock.style.display = 'none';
    }

    // 経験値・時間・撃破
    this.lvText.textContent = `LV.${snap.teamLevel}`;
    const xpPct = Math.min(100, (snap.teamXp / Math.max(1, snap.nextLevelXp)) * 100);
    this.xpFill.style.width = `${xpPct}%`;

    const sec = Math.floor(snap.elapsed);
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    this.timerText.textContent = `${m}:${s}`;
    this.killsText.textContent = `撃破 ${snap.kills}`;

    // 連撃コンボ表示
    if (snap.comboCount >= 3) {
      this.comboWrap.style.display = 'flex';
      this.comboNum.textContent = String(snap.comboCount);
      const tier =
        snap.comboCount >= 100
          ? 'tier-max'
          : snap.comboCount >= 60
            ? 'tier-high'
            : snap.comboCount >= 30
              ? 'tier-mid'
              : snap.comboCount >= 10
                ? 'tier-low'
                : '';
      this.comboWrap.className = `combo-wrap ${tier}`;
    } else {
      this.comboWrap.style.display = 'none';
    }

    // フィーバーゲージ
    if (local && local.feverTimer > 0) {
      this.feverWrap.style.display = 'flex';
      this.feverFill.style.width = `${Math.min(100, (local.feverTimer / 8.0) * 100)}%`;
    } else {
      this.feverWrap.style.display = 'none';
    }

    // 大ボスHPバー
    if (snap.bossName && snap.bossMaxHp > 0 && snap.bossHp > 0) {
      this.bossWrap.style.display = 'block';
      this.bossName.textContent = snap.bossName;
      this.bossFill.style.width = `${(snap.bossHp / snap.bossMaxHp) * 100}%`;
    } else {
      this.bossWrap.style.display = 'none';
    }

    // 背後警告
    this.rearLeft.style.opacity = String(rearThreat.left * 0.9);
    this.rearCenter.style.opacity = String(rearThreat.center * 0.95);
    this.rearRight.style.opacity = String(rearThreat.right * 0.9);

    // ミニレーダー描画
    this.drawMinimap(snap, localPlayerId, cameraYaw);
  }

  private drawMinimap(snap: WorldSnapshot, localPlayerId: string, cameraYaw: number): void {
    const ctx = this.minimapCtx;
    const size = 124;
    const half = size / 2;
    const scale = (half - 8) / FIELD_RADIUS;

    ctx.clearRect(0, 0, size, size);

    // 背景と外枠円
    ctx.fillStyle = 'rgba(14, 13, 10, 0.85)';
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.fill();

    // 黄金樹の方角（北）の印
    ctx.fillStyle = '#ffe082';
    ctx.font = 'bold 11px serif';
    ctx.textAlign = 'center';
    ctx.fillText('樹', half, 13);

    // 敵（点）
    for (const e of snap.enemies) {
      const mx = half + e.x * scale;
      const my = half + e.z * scale;
      if (e.kind === 'gold_scarab') {
        ctx.fillStyle = '#ffe866';
        ctx.beginPath();
        ctx.arc(mx, my, 3.8, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.fillStyle = e.isBoss ? '#ff3333' : e.isMiniBoss ? '#ff8833' : 'rgba(195, 78, 65, 0.72)';
      const r = e.isBoss ? 4.2 : e.isMiniBoss ? 3.2 : 1.5;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 祝福の陣（光輪）
    if (snap.graceZone) {
      const gx = half + snap.graceZone.x * scale;
      const gy = half + snap.graceZone.z * scale;
      ctx.strokeStyle = '#7fd6ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gx, gy, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ドロップアイテム（光点）
    for (const pk of snap.pickups) {
      const mx = half + pk.x * scale;
      const my = half + pk.z * scale;
      ctx.fillStyle =
        pk.kind === 'magnet'
          ? '#62d9ff'
          : pk.kind === 'fever'
            ? '#ffe066'
            : pk.kind === 'heal'
              ? '#ff6677'
              : '#fff7b0';
      ctx.beginPath();
      ctx.arc(mx, my, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 宝箱（金の菱形）
    ctx.fillStyle = '#ffdf75';
    for (const c of snap.chests) {
      const mx = half + c.x * scale;
      const my = half + c.z * scale;
      ctx.beginPath();
      ctx.moveTo(mx, my - 4);
      ctx.lineTo(mx + 4, my);
      ctx.lineTo(mx, my + 4);
      ctx.lineTo(mx - 4, my);
      ctx.closePath();
      ctx.fill();
    }

    // プレイヤーとカメラ視野コーン
    for (const p of snap.players) {
      const mx = half + p.x * scale;
      const my = half + p.z * scale;
      if (p.id === localPlayerId) {
        const fwdAngle = Math.atan2(-Math.cos(cameraYaw), -Math.sin(cameraYaw));
        ctx.fillStyle = 'rgba(200, 169, 110, 0.2)';
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.arc(mx, my, 18, fwdAngle - 0.55, fwdAngle + 0.55);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(mx, my, 3.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.downed ? '#7fd6ff' : '#ffd26a';
        ctx.beginPath();
        ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
