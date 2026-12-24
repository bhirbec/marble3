import { CLOSE_FULL, CLOSE_IDLE, CLOSE_REPLACED, CLOSE_VERSION, PROTOCOL, type ClientMessage, type ServerMessage } from './protocol';

/* The room's WebSocket, kept open: it says hello, reconnects by itself a little later each time,
   and presents the token the room gave it, so that a reload or a dropped connection comes back as
   the same player. Idle disconnections wait for the player to return. */

/**
 * `full`: no place is free; it asks again every few seconds. `idle`: the room let go of a player
 * that held nothing; the next input rejoins. `lost`: the connection dropped and is being retried.
 * `replaced`: this player went on from another connection (the same tab duplicated, say); this one
 * stays out. `outdated`: the room runs another protocol or world than the page was built for.
 * `closed`: disposed.
 */
export type RoomStatus = 'connecting' | 'open' | 'full' | 'idle' | 'lost' | 'replaced' | 'outdated' | 'closed';

/** Where a resume token is kept. */
export type TokenStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface RoomSocketOptions {
  url: string;
  onMessage(message: ServerMessage, now: number): void;
  onStatus(status: RoomStatus): void;
  /**
   * Default: this tab's sessionStorage, which a reload keeps and another tab, browser or device
   * does not have: each of those is another player.
   */
  storage?: TokenStorage;
  /** Default: the browser's. */
  WebSocket?: typeof WebSocket;
}

const PING_MS = 2000;
const RETRY_MS = [500, 1000, 2000, 5000];
const FULL_RETRY_MS = 5000;
const OPEN = 1; // WebSocket.OPEN, which an injected implementation may not carry as a static

export class RoomSocket {
  /** Round trip of the last ping, in ms. */
  rtt = 0;
  /** Bytes and messages since the page loaded. */
  bytesIn = 0;
  messagesIn = 0;
  bytesOut = 0;
  status: RoomStatus = 'connecting';

  private socket?: WebSocket;
  private attempt = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private closed = false;
  private storage?: TokenStorage;
  private key: string;

  constructor(private options: RoomSocketOptions) {
    this.key = `marble3:resume:${options.url}`;
    try {
      this.storage = options.storage ?? globalThis.sessionStorage;
    } catch {
      // storage is blocked: every connection is then a newcomer
    }
    this.connect();
  }

  /** Sends a message if the socket is open; an input lost while reconnecting is not worth keeping. */
  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== OPEN) return false;
    const text = JSON.stringify(message);
    this.bytesOut += text.length;
    this.socket.send(text);
    return true;
  }

  /** Rejoins after an idle disconnection or a `rest()`. */
  wake() {
    if (this.status === 'idle') this.connect();
  }

  /** Leaves the room until `wake()`: a tab nobody looks at should not hold a connection. */
  rest() {
    if (this.status !== 'open' && this.status !== 'connecting' && this.status !== 'lost' && this.status !== 'full') return;
    this.clearTimers();
    this.setStatus('idle');
    this.socket?.close();
  }

  /** Drops the connection as a network would, to try the reconnection. */
  drop() {
    this.socket?.close();
  }

  /** Stays out for good, as `outdated`: the page cannot use what this room sends. */
  refuse() {
    this.clearTimers();
    this.setStatus('outdated');
    this.socket?.close();
  }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    this.clearTimers();
    this.socket?.close();
    this.setStatus('closed');
  }

  private setStatus(status: RoomStatus) {
    if (status === this.status) return;
    this.status = status;
    this.options.onStatus(status);
  }

  private clearTimers() {
    this.timers.forEach((id) => clearTimeout(id));
    this.timers = [];
  }

  private connect() {
    if (this.closed) return;
    this.clearTimers();
    this.setStatus('connecting');
    const socket = new (this.options.WebSocket ?? WebSocket)(this.options.url);
    this.socket = socket;
    let ping: ReturnType<typeof setInterval> | undefined;

    socket.onopen = () => {
      const resume = this.storage?.getItem(this.key) ?? undefined;
      this.send(resume ? { t: 'hello', v: PROTOCOL, resume } : { t: 'hello', v: PROTOCOL });
      const beat = () => this.send({ t: 'ping', c: Math.round(performance.now() * 10) / 10 });
      beat();
      ping = setInterval(beat, PING_MS);
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      const now = performance.now();
      const text = event.data as string;
      this.bytesIn += text.length;
      this.messagesIn++;
      let message: ServerMessage;
      try {
        message = JSON.parse(text);
      } catch {
        return;
      }
      if (message.t === 'pong') this.rtt = now - message.c;
      if (message.t === 'welcome') {
        this.attempt = 0;
        if (message.resume) this.storage?.setItem(this.key, message.resume);
        this.setStatus('open');
      }
      this.options.onMessage(message, now);
    };
    socket.onclose = (event) => {
      clearInterval(ping);
      if (this.closed || this.socket !== socket || this.status === 'idle' || this.status === 'outdated') return;
      if (event.code === CLOSE_IDLE) return this.setStatus('idle');
      if (event.code === CLOSE_REPLACED) {
        // The token is the other connection's now: coming back with it would take the player from it.
        this.storage?.removeItem(this.key);
        return this.setStatus('replaced');
      }
      if (event.code === CLOSE_VERSION) return this.setStatus('outdated');
      const full = event.code === CLOSE_FULL;
      this.setStatus(full ? 'full' : 'lost');
      const wait = full ? FULL_RETRY_MS : RETRY_MS[Math.min(this.attempt++, RETRY_MS.length - 1)];
      this.timers.push(setTimeout(() => this.connect(), wait));
    };
  }
}
