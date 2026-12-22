import { TALISMANS, WEAPONS } from '../game/content';
import type { UpgradeChoice, WorldSnapshot } from '../game/types';

export interface OverlaysCallbacks {
  onPickUpgrade: (index: number) => void;
  onResume: () => void;
  onReturnTitle: () => void;
  onRetrySolo: () => void;
  onChestClose: () => void;
}

export class Overlays {
  readonly root: HTMLDivElement;
  private callbacks: OverlaysCallbacks;
  private currentMode: 'none' | 'level_up' | 'pause' | 'chest' | 'result' = 'none';
  private lastLevelKey = '';

  constructor(callbacks: OverlaysCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
  }

  hideAll(): void {
    this.currentMode = 'none';
    this.lastLevelKey = '';
    this.root.innerHTML = '';
  }

  getMode(): string {
    return this.currentMode;
  }

  showLevelUp(snap: WorldSnapshot, localPlayerId: string): void {
    const local = snap.players.find((p) => p.id === localPlayerId);
    if (!local) return;

    const key = `${snap.teamLevel}-${local.hasPickedLevelUp}-${snap.players.filter((p) => p.hasPickedLevelUp).length}`;
    if (this.currentMode === 'level_up' && this.lastLevelKey === key) return;
    this.currentMode = 'level_up';
    this.lastLevelKey = key;

    if (local.hasPickedLevelUp) {
      this.root.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-panel" style="max-width:440px; text-align:center;">
            <h2 class="modal-title">LEVEL UP — LV.${snap.teamLevel}</h2>
            <p class="modal-subtitle">祝福の選択を終えました。協力霊の選択を待機しています...</p>
          </div>
        </div>
      `;
      return;
    }

    const choices: UpgradeChoice[] = local.pendingChoices ?? [];
    const cardsHtml = choices
      .map((c, idx) => {
        const iconHtml =
          c.kind === 'weapon'
            ? `<img src="./assets/${WEAPONS[c.id].iconKey}.webp" alt="${c.title}" />`
            : c.kind === 'talisman'
              ? `<span>${TALISMANS[c.id].symbol}</span>`
              : `<span>✚</span>`;
        const syn =
          'synergyLabel' in c && c.synergyLabel
            ? `<div class="choice-synergy">${c.synergyLabel}</div>`
            : '';
        return `
          <button class="choice-card" data-choice="${idx}">
            <span class="choice-key">[${idx + 1}]</span>
            <div class="choice-icon">${iconHtml}</div>
            <div class="choice-title">${c.title}</div>
            <div class="choice-desc">${c.description}</div>
            ${syn}
          </button>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel">
          <h2 class="modal-title">BLESSING — LV.${snap.teamLevel}</h2>
          <p class="modal-subtitle">祝福の力を1つ選択してください（クリック または 1 / 2 / 3 キー）</p>
          <div class="choice-grid">${cardsHtml}</div>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.choice);
        this.callbacks.onPickUpgrade(idx);
      });
    });
  }

  showChestResult(title: string, subtitle: string, bonusXp: number, evolved: boolean): void {
    this.currentMode = 'chest';
    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel" style="max-width:460px; text-align:center;">
          <h2 class="modal-title" style="color:${evolved ? '#ffe699' : '#c8a96e'};">
            ${evolved ? '真名解放' : '大ルーンの宝箱'}
          </h2>
          <p class="modal-subtitle">${subtitle}</p>
          <div style="font-size:20px; color:var(--gold-bright); margin:16px 0 6px;">${title}</div>
          <div style="font-size:13px; color:var(--text-muted); margin-bottom:20px;">ルーン +${bonusXp}</div>
          <button class="elden-btn primary" id="btn-chest-ok">受け取る</button>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-chest-ok')?.addEventListener('click', () => {
      this.hideAll();
      this.callbacks.onChestClose();
    });
  }

  showPause(): void {
    this.currentMode = 'pause';
    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel" style="max-width:400px; text-align:center;">
          <h2 class="modal-title">PAUSED — 一時停止</h2>
          <p class="modal-subtitle">戦いを再開するか、タイトルへ戻ります</p>
          <div class="title-actions" style="flex-direction:column;">
            <button class="elden-btn primary" id="btn-resume">戦いを再開する</button>
            <button class="elden-btn danger" id="btn-return-title">タイトルへ戻る</button>
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-resume')?.addEventListener('click', () => this.callbacks.onResume());
    this.root.querySelector('#btn-return-title')?.addEventListener('click', () => this.callbacks.onReturnTitle());
  }

  showResult(
    victory: boolean,
    elapsedSec: number,
    kills: number,
    earnedMetaRunes: number,
    isCoop: boolean
  ): void {
    this.currentMode = 'result';
    const sec = Math.floor(elapsedSec);
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');

    this.root.innerHTML = `
      <div class="result-overlay">
        <div class="result-band">
          <h2 class="result-headline ${victory ? 'victory' : 'defeat'}">
            ${victory ? 'LEGEND FELLED' : 'YOU DIED'}
          </h2>
        </div>
        <div class="result-stats">
          <div class="result-stat">
            <div class="result-stat-label">生存時間</div>
            <div class="result-stat-value">${m}:${s}</div>
          </div>
          <div class="result-stat">
            <div class="result-stat-label">撃破数</div>
            <div class="result-stat-value">${kills}</div>
          </div>
          <div class="result-stat">
            <div class="result-stat-label">獲得ルーン（永続）</div>
            <div class="result-stat-value">+${earnedMetaRunes.toLocaleString()}</div>
          </div>
        </div>
        <div class="title-actions">
          ${!isCoop ? `<button class="elden-btn primary" id="btn-retry">再び狭間へ</button>` : ''}
          <button class="elden-btn" id="btn-result-title">タイトルへ戻る</button>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-retry')?.addEventListener('click', () => this.callbacks.onRetrySolo());
    this.root.querySelector('#btn-result-title')?.addEventListener('click', () => this.callbacks.onReturnTitle());
  }
}
