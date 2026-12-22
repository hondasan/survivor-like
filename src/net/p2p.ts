import Peer, { type DataConnection } from 'peerjs';
import type { ClientInput, GameEvent, WorldSnapshot } from '../game/types';
import {
  packSnapshot,
  unpackSnapshot,
  type LobbyPlayerInfo,
  type NetMessage,
} from './protocol';

const PEER_PREFIX = 'ashen-survivor-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type P2PRole = 'none' | 'host' | 'guest';

export interface P2PCallbacks {
  onStatus?: (status: string) => void;
  onError?: (error: string) => void;
  onLobbyState?: (code: string, players: LobbyPlayerInfo[]) => void;
  onMatchStart?: (players: LobbyPlayerInfo[]) => void;
  onRemoteInput?: (input: ClientInput) => void;
  onSnapshot?: (snapshot: WorldSnapshot) => void;
  onEvents?: (events: GameEvent[]) => void;
  onPickUpgrade?: (choiceIndex: number) => void;
  onPauseToggle?: () => void;
  onReturnLobby?: () => void;
  onDisconnect?: () => void;
}

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export function getJoinCodeFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('join');
    if (code && /^[A-Za-z0-9]{4,10}$/.test(code.trim())) {
      return code.trim().toUpperCase();
    }
  } catch {
    // ignore
  }
  return null;
}

export function buildInviteUrl(code: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?join=${encodeURIComponent(code)}`;
}

export class P2PManager {
  role: P2PRole = 'none';
  roomCode = '';
  connected = false;
  players: LobbyPlayerInfo[] = [];

  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private callbacks: P2PCallbacks;
  private timeoutId: number | null = null;
  private localPlayer: LobbyPlayerInfo | null = null;

  constructor(callbacks: P2PCallbacks) {
    this.callbacks = callbacks;
  }

  private clearTimeoutTimer(): void {
    if (this.timeoutId !== null) {
      window.clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }

  hostRoom(localPlayer: LobbyPlayerInfo, customCode?: string): Promise<string> {
    this.disconnect();
    this.role = 'host';
    this.localPlayer = { ...localPlayer, isHost: true };
    this.roomCode = (customCode ?? generateRoomCode()).toUpperCase();
    this.players = [this.localPlayer];

    return new Promise((resolve, reject) => {
      try {
        const peer = new Peer(`${PEER_PREFIX}${this.roomCode}`, {
          debug: 0,
        });
        this.peer = peer;

        this.timeoutId = window.setTimeout(() => {
          if (!peer.open) {
            this.callbacks.onError?.('召喚サインの設置がタイムアウトしました。再度お試しください。');
            reject(new Error('timeout'));
          }
        }, 15000);

        peer.on('open', () => {
          this.clearTimeoutTimer();
          this.callbacks.onStatus?.(`合言葉「${this.roomCode}」で召喚サインを書きました。協力霊を待機中...`);
          this.callbacks.onLobbyState?.(this.roomCode, [...this.players]);
          resolve(this.roomCode);
        });

        peer.on('connection', (conn) => {
          if (this.conn && this.conn.open) {
            conn.close();
            return;
          }
          this.attachConnection(conn);
        });

        peer.on('error', (err) => {
          this.clearTimeoutTimer();
          const msg =
            err.type === 'unavailable-id'
              ? 'その合言葉は既に使用されています。別の合言葉でお試しください。'
              : `接続エラーが発生しました (${err.type})`;
          this.callbacks.onError?.(msg);
          reject(err);
        });
      } catch (err) {
        this.clearTimeoutTimer();
        this.callbacks.onError?.('PeerJSの初期化に失敗しました。');
        reject(err);
      }
    });
  }

  joinRoom(code: string, localPlayer: LobbyPlayerInfo): Promise<void> {
    this.disconnect();
    this.role = 'guest';
    this.localPlayer = { ...localPlayer, isHost: false };
    this.roomCode = code.trim().toUpperCase();

    return new Promise((resolve, reject) => {
      try {
        const peer = new Peer({ debug: 0 });
        this.peer = peer;

        this.timeoutId = window.setTimeout(() => {
          if (!this.connected) {
            this.callbacks.onError?.('ホストが見つからないか、接続がタイムアウトしました。');
            reject(new Error('join timeout'));
          }
        }, 15000);

        peer.on('open', () => {
          this.callbacks.onStatus?.(`合言葉「${this.roomCode}」の召喚サインへ接続中...`);
          const conn = peer.connect(`${PEER_PREFIX}${this.roomCode}`, {
            reliable: true,
          });
          this.attachConnection(conn, resolve);
        });

        peer.on('error', (err) => {
          this.clearTimeoutTimer();
          const msg =
            err.type === 'peer-unavailable'
              ? `合言葉「${this.roomCode}」の召喚サインが見つかりませんでした。`
              : `接続エラーが発生しました (${err.type})`;
          this.callbacks.onError?.(msg);
          reject(err);
        });
      } catch (err) {
        this.clearTimeoutTimer();
        this.callbacks.onError?.('PeerJSの初期化に失敗しました。');
        reject(err);
      }
    });
  }

  private attachConnection(conn: DataConnection, onOpenResolve?: () => void): void {
    this.conn = conn;

    conn.on('open', () => {
      this.clearTimeoutTimer();
      this.connected = true;
      if (this.localPlayer) {
        this.send({ type: 'hello', player: this.localPlayer });
      }
      this.callbacks.onStatus?.('協力霊との接続が確立されました。');
      onOpenResolve?.();
    });

    conn.on('data', (raw) => {
      const msg = raw as NetMessage;
      if (!msg || typeof msg !== 'object') return;
      this.handleMessage(msg);
    });

    conn.on('close', () => {
      this.connected = false;
      this.conn = null;
      if (this.role === 'host' && this.localPlayer) {
        this.players = [this.localPlayer];
        this.callbacks.onLobbyState?.(this.roomCode, [...this.players]);
      }
      this.callbacks.onDisconnect?.();
    });

    conn.on('error', () => {
      this.callbacks.onError?.('P2Pデータチャネルでエラーが発生しました。');
    });
  }

  private handleMessage(msg: NetMessage): void {
    switch (msg.type) {
      case 'hello': {
        if (this.role === 'host' && this.localPlayer) {
          this.players = [this.localPlayer, { ...msg.player, isHost: false }];
          this.send({ type: 'lobby_state', code: this.roomCode, players: this.players });
          this.callbacks.onLobbyState?.(this.roomCode, [...this.players]);
        }
        break;
      }
      case 'lobby_state':
        this.roomCode = msg.code;
        this.players = msg.players;
        this.callbacks.onLobbyState?.(msg.code, [...msg.players]);
        break;
      case 'start_match':
        this.players = msg.players;
        this.callbacks.onMatchStart?.(msg.players);
        break;
      case 'client_input':
        this.callbacks.onRemoteInput?.(msg.input);
        break;
      case 'world_snapshot':
        this.callbacks.onSnapshot?.(unpackSnapshot(msg.snapshot));
        break;
      case 'game_events':
        this.callbacks.onEvents?.(msg.events);
        break;
      case 'pick_upgrade':
        this.callbacks.onPickUpgrade?.(msg.choiceIndex);
        break;
      case 'pause_toggle':
        this.callbacks.onPauseToggle?.();
        break;
      case 'return_lobby':
        this.callbacks.onReturnLobby?.();
        break;
    }
  }

  send(msg: NetMessage): void {
    if (this.conn && this.conn.open) {
      try {
        this.conn.send(msg);
      } catch {
        // ignore transient send error
      }
    }
  }

  broadcastStartMatch(): void {
    if (this.role === 'host') {
      this.send({ type: 'start_match', players: this.players });
      this.callbacks.onMatchStart?.([...this.players]);
    }
  }

  sendSnapshot(snapshot: WorldSnapshot): void {
    if (this.role === 'host' && this.connected) {
      this.send({ type: 'world_snapshot', snapshot: packSnapshot(snapshot) });
    }
  }

  sendEvents(events: GameEvent[]): void {
    if (this.role === 'host' && this.connected && events.length > 0) {
      this.send({ type: 'game_events', events });
    }
  }

  sendInput(input: ClientInput): void {
    if (this.role === 'guest' && this.connected) {
      this.send({ type: 'client_input', input });
    }
  }

  sendPickUpgrade(choiceIndex: number): void {
    if (this.role === 'guest' && this.connected) {
      this.send({ type: 'pick_upgrade', choiceIndex });
    }
  }

  sendPauseToggle(): void {
    this.send({ type: 'pause_toggle' });
  }

  sendReturnLobby(): void {
    this.send({ type: 'return_lobby' });
  }

  updateLocalClass(localPlayer: LobbyPlayerInfo): void {
    this.localPlayer = { ...localPlayer, isHost: this.role === 'host' };
    if (this.role === 'host') {
      this.players = this.players.map((p) => (p.isHost ? this.localPlayer! : p));
      if (this.connected) {
        this.send({ type: 'lobby_state', code: this.roomCode, players: this.players });
      }
      this.callbacks.onLobbyState?.(this.roomCode, [...this.players]);
    } else if (this.role === 'guest' && this.connected) {
      this.send({ type: 'hello', player: this.localPlayer });
    }
  }

  disconnect(): void {
    this.clearTimeoutTimer();
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.connected = false;
    this.role = 'none';
    this.roomCode = '';
    this.players = [];
  }
}
