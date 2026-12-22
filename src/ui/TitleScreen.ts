import {
  CLASS_LIST,
  CLASSES,
  META_UPGRADES,
  WEAPONS,
  getMetaUpgradeCost,
} from '../game/content';
import type { ClassId, MetaProgress, MetaUpgradeId } from '../game/types';
import { buildInviteUrl, getJoinCodeFromUrl } from '../net/p2p';
import type { LobbyPlayerInfo } from '../net/protocol';

export interface TitleScreenCallbacks {
  onStartSolo: (classId: ClassId) => void;
  onHostLobby: (classId: ClassId) => void;
  onJoinLobby: (code: string, classId: ClassId) => void;
  onStartCoopMatch: () => void;
  onLeaveLobby: () => void;
  onBuyMeta: (id: MetaUpgradeId) => void;
  onResetMeta: () => void;
  onSelectClass: (classId: ClassId) => void;
}

export class TitleScreen {
  readonly root: HTMLDivElement;
  private callbacks: TitleScreenCallbacks;
  private selectedClass: ClassId = 'vagabond';
  private metaModalOpen = false;
  private joinModalOpen = false;
  private lobbyOpen = false;
  private lobbyRole: 'host' | 'guest' = 'host';
  private lobbyCode = '';
  private lobbyPlayers: LobbyPlayerInfo[] = [];
  private lobbyStatus = '';
  private lobbyError = '';
  private meta: MetaProgress;
  private joinCodeInput = '';

  constructor(meta: MetaProgress, callbacks: TitleScreenCallbacks) {
    this.meta = meta;
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'title-overlay';

    const urlCode = getJoinCodeFromUrl();
    if (urlCode) {
      this.joinCodeInput = urlCode;
      this.joinModalOpen = true;
    }

    this.render();
  }

  setMeta(meta: MetaProgress): void {
    this.meta = meta;
    this.render();
  }

  openLobby(role: 'host' | 'guest', code: string, players: LobbyPlayerInfo[], status = ''): void {
    this.joinModalOpen = false;
    this.metaModalOpen = false;
    this.lobbyOpen = true;
    this.lobbyRole = role;
    this.lobbyCode = code;
    this.lobbyPlayers = players;
    this.lobbyStatus = status;
    this.lobbyError = '';
    this.render();
  }

  updateLobby(code: string, players: LobbyPlayerInfo[], status?: string, error?: string): void {
    this.lobbyCode = code || this.lobbyCode;
    this.lobbyPlayers = players;
    if (status !== undefined) this.lobbyStatus = status;
    if (error !== undefined) this.lobbyError = error;
    this.render();
  }

  closeLobby(): void {
    this.lobbyOpen = false;
    this.lobbyError = '';
    this.lobbyStatus = '';
    this.render();
  }

  show(): void {
    this.root.style.display = 'flex';
    this.render();
  }

  hide(): void {
    this.root.style.display = 'none';
  }

  private render(): void {
    const classCardsHtml = CLASS_LIST.map((c) => {
      const selected = c.id === this.selectedClass ? 'selected' : '';
      const weapon = WEAPONS[c.startWeapon];
      return `
        <div class="class-card ${selected}" data-class="${c.id}">
          <img class="class-portrait" src="./assets/${c.spriteKey}.webp" alt="${c.name}" />
          <div class="class-name">${c.name}</div>
          <div class="class-role">${c.englishName} ・ ${c.role}</div>
          <p class="class-desc">${c.description}</p>
          <div class="class-weapon-tag">初期武器：${weapon.name}</div>
        </div>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="title-bg-art" style="background-image: url('./assets/title_bg.webp');"></div>
      <div class="title-header">
        <h1 class="title-logo">ASHEN SURVIVOR</h1>
        <div class="title-divider"></div>
        <p class="title-subtitle">狭間の残火</p>
        <div class="title-meta-badge">
          <span>✦ 所持ルーン：${this.meta.runes.toLocaleString()}</span>
          <span>｜ 撃破累計：${this.meta.stats.totalKills.toLocaleString()}</span>
        </div>
      </div>

      <div class="class-grid">${classCardsHtml}</div>

      <div>
        <div class="title-actions">
          <button class="elden-btn primary" id="btn-solo">ソロで狭間へ</button>
          <button class="elden-btn" id="btn-host">金の召喚サインを書く</button>
          <button class="elden-btn" id="btn-open-join">召喚に応じる</button>
          <button class="elden-btn" id="btn-meta">祝福で強化</button>
        </div>
        <div class="title-footer-hint">
          WASD / 左スティック：移動 ／ ドラッグ / 右スワイプ：視点 ／ R・背後ボタン：視点リセット ／ 攻撃は完全自動
        </div>
      </div>

      ${this.metaModalOpen ? this.renderMetaModal() : ''}
      ${this.joinModalOpen ? this.renderJoinModal() : ''}
      ${this.lobbyOpen ? this.renderLobbyModal() : ''}
    `;

    this.bindEvents();
  }

  private renderMetaModal(): string {
    const items = META_UPGRADES.map((def) => {
      const lv = this.meta.upgrades[def.id] ?? 0;
      const isMax = lv >= def.maxLevel;
      const cost = isMax ? 0 : getMetaUpgradeCost(def, lv);
      const canBuy = !isMax && this.meta.runes >= cost;
      const pips = Array.from({ length: def.maxLevel }, (_, i) =>
        `<span class="meta-pip ${i < lv ? 'filled' : ''}"></span>`
      ).join('');
      return `
        <div class="meta-item">
          <div>
            <div class="meta-item-name">${def.name} Lv.${lv}/${def.maxLevel}</div>
            <div class="meta-item-desc">${def.description}（${def.bonusText}）</div>
            <div class="meta-pips">${pips}</div>
          </div>
          <button class="elden-btn small ${canBuy ? 'primary' : ''}" data-buy="${def.id}" ${canBuy ? '' : 'disabled'}>
            ${isMax ? '最大' : `${cost}`}
          </button>
        </div>
      `;
    }).join('');

    return `
      <div class="modal-backdrop" id="meta-backdrop">
        <div class="modal-panel">
          <h2 class="modal-title">SITE OF GRACE — 祝福の記憶</h2>
          <p class="modal-subtitle">所持ルーン：${this.meta.runes.toLocaleString()} ／ いつでも全額返還して振り直し可能</p>
          <div class="meta-list">${items}</div>
          <div class="title-actions">
            <button class="elden-btn danger small" id="btn-meta-reset">全額返還リセット</button>
            <button class="elden-btn primary" id="btn-meta-close">閉じる</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderJoinModal(): string {
    return `
      <div class="modal-backdrop">
        <div class="modal-panel" style="max-width: 440px;">
          <h2 class="modal-title">SUMMON — 召喚に応じる</h2>
          <p class="modal-subtitle">ホストから受け取った6桁の合言葉を入力してください</p>
          <div style="display:flex; justify-content:center; gap:10px; margin:16px 0;">
            <input class="lobby-input" id="input-join-code" maxlength="8" placeholder="合言葉" value="${this.joinCodeInput}" />
          </div>
          <div class="lobby-status ${this.lobbyError ? 'lobby-error' : ''}">${this.lobbyError || this.lobbyStatus}</div>
          <div class="title-actions" style="margin-top:16px;">
            <button class="elden-btn primary" id="btn-join-confirm">接続する</button>
            <button class="elden-btn" id="btn-join-cancel">キャンセル</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderLobbyModal(): string {
    const p1 = this.lobbyPlayers.find((p) => p.isHost) ?? this.lobbyPlayers[0];
    const p2 = this.lobbyPlayers.find((p) => !p.isHost);
    const inviteUrl = this.lobbyCode ? buildInviteUrl(this.lobbyCode) : '';
    const canStart = this.lobbyRole === 'host' && Boolean(p1 && p2);

    return `
      <div class="modal-backdrop">
        <div class="modal-panel" style="max-width: 560px;">
          <h2 class="modal-title">GOLDEN SIGN — 召喚サイン</h2>
          <p class="modal-subtitle">
            ${this.lobbyRole === 'host' ? '合言葉または招待URLを相方に伝えてください' : 'ホストの出撃を待機しています'}
          </p>
          <div class="lobby-code-box">
            <span class="lobby-code">${this.lobbyCode || '------'}</span>
            ${
              this.lobbyRole === 'host' && inviteUrl
                ? `<button class="elden-btn small primary" id="btn-copy-url">招待URLをコピー</button>`
                : ''
            }
          </div>
          <div class="lobby-players">
            <div class="lobby-player-slot">
              <div style="font-size:11px; color:var(--gold);">ホスト（褪せ人）</div>
              <div style="font-size:16px; margin-top:4px; color:var(--gold-bright);">
                ${p1 ? `${CLASSES[p1.classId].name}` : '---'}
              </div>
            </div>
            <div class="lobby-player-slot">
              <div style="font-size:11px; color:var(--gold);">協力霊（ゲスト）</div>
              <div style="font-size:16px; margin-top:4px; color:${p2 ? 'var(--gold-bright)' : 'var(--text-muted)'};">
                ${p2 ? `${CLASSES[p2.classId].name}` : '待機中...'}
              </div>
            </div>
          </div>
          <div class="lobby-status ${this.lobbyError ? 'lobby-error' : ''}">${this.lobbyError || this.lobbyStatus}</div>
          <div class="title-actions" style="margin-top:14px;">
            ${
              this.lobbyRole === 'host'
                ? `<button class="elden-btn primary" id="btn-coop-start" ${canStart ? '' : 'disabled'}>2人で出撃する</button>`
                : ''
            }
            <button class="elden-btn danger" id="btn-lobby-leave">ロビーを離れる</button>
          </div>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLElement>('.class-card').forEach((card) => {
      card.addEventListener('click', () => {
        const cid = card.dataset.class as ClassId;
        this.selectedClass = cid;
        this.callbacks.onSelectClass(cid);
        this.render();
      });
    });

    this.root.querySelector('#btn-solo')?.addEventListener('click', () => {
      this.callbacks.onStartSolo(this.selectedClass);
    });
    this.root.querySelector('#btn-host')?.addEventListener('click', () => {
      this.callbacks.onHostLobby(this.selectedClass);
    });
    this.root.querySelector('#btn-open-join')?.addEventListener('click', () => {
      this.joinModalOpen = true;
      this.lobbyError = '';
      this.render();
    });
    this.root.querySelector('#btn-meta')?.addEventListener('click', () => {
      this.metaModalOpen = true;
      this.render();
    });

    // Meta modal events
    this.root.querySelector('#btn-meta-close')?.addEventListener('click', () => {
      this.metaModalOpen = false;
      this.render();
    });
    this.root.querySelector('#btn-meta-reset')?.addEventListener('click', () => {
      this.callbacks.onResetMeta();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.buy as MetaUpgradeId;
        this.callbacks.onBuyMeta(id);
      });
    });

    // Join modal events
    const codeInput = this.root.querySelector<HTMLInputElement>('#input-join-code');
    codeInput?.addEventListener('input', () => {
      this.joinCodeInput = codeInput.value.toUpperCase();
    });
    this.root.querySelector('#btn-join-cancel')?.addEventListener('click', () => {
      this.joinModalOpen = false;
      this.render();
    });
    this.root.querySelector('#btn-join-confirm')?.addEventListener('click', () => {
      const val = (codeInput?.value ?? this.joinCodeInput).trim().toUpperCase();
      if (val.length < 4) {
        this.lobbyError = '有効な合言葉を入力してください。';
        this.render();
        return;
      }
      this.callbacks.onJoinLobby(val, this.selectedClass);
    });

    // Lobby modal events
    this.root.querySelector('#btn-copy-url')?.addEventListener('click', () => {
      const url = buildInviteUrl(this.lobbyCode);
      navigator.clipboard?.writeText(url).then(
        () => {
          this.lobbyStatus = '招待URLをコピーしました！';
          this.render();
        },
        () => {
          this.lobbyStatus = `URL: ${url}`;
          this.render();
        }
      );
    });
    this.root.querySelector('#btn-coop-start')?.addEventListener('click', () => {
      this.callbacks.onStartCoopMatch();
    });
    this.root.querySelector('#btn-lobby-leave')?.addEventListener('click', () => {
      this.callbacks.onLeaveLobby();
    });
  }
}
