import { CLOSE_FULL, CLOSE_IDLE, type ServerMessage } from './protocol';

/* The room's WebSocket, kept open: it reconnects by itself, a little later each time, and every
   new connection starts with a welcome. Idle disconnections wait for the player to come back. */

export type Status = 'connecting' | 'open' | 'full' | 'idle' | 'lost';

export interface RoomSocketOptions {
  url: string;
  onMessage(message: ServerMessage, now: number): void;
  onStatus(status: Status): void;
}

const PING_MS = 2000;
const RETRY_MS = [500, 1000, 2000, 5000];
const FULL_RETRY_MS = 5000;

export class RoomSocket {
  /** Round trip of the last ping, in ms. */
  rtt = 0;
  /** Bytes and messages received since the page loaded. */
  bytesIn = 0;
  messagesIn = 0;
  bytesOut = 0;
  status: Status = 'connecting';

  private socket?: WebSocket;
  private attempt = 0;
  private timers: number[] = [];
  private closed = false;

  constructor(private options: RoomSocketOptions) {
    this.connect();
  }

  /** Sends a message if the socket is open; an input lost while reconnecting is not worth keeping. */
  send(message: object): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    const text = JSON.stringify(message);
    this.bytesOut += text.length;
    this.socket.send(text);
    return true;
  }

  /** Rejoins after an idle disconnection or a `rest()`. */
  wake() {
    if (this.status === 'idle') this.connect();
  }

  /** Leaves the room until `wake()`: a tab nobody looks at should not hold a slot. */
  rest() {
    if (this.status === 'idle') return;
    this.clearTimers();
    this.setStatus('idle');
    this.socket?.close();
  }

  /** Drops the connection as a network would, to try the reconnection. */
  drop() {
    this.socket?.close();
  }

  dispose() {
    this.closed = true;
    this.clearTimers();
    this.socket?.close();
  }

  private setStatus(status: Status) {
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
    const socket = new WebSocket(this.options.url);
    this.socket = socket;
    let ping = 0;

    socket.onopen = () => {
      const beat = () => this.send({ t: 'ping', c: Math.round(performance.now() * 10) / 10 });
      beat();
      ping = window.setInterval(beat, PING_MS);
    };
    socket.onmessage = (event) => {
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
        this.setStatus('open');
      }
      this.options.onMessage(message, now);
    };
    socket.onclose = (event) => {
      clearInterval(ping);
      if (this.closed || this.socket !== socket || this.status === 'idle') return;
      if (event.code === CLOSE_IDLE) return this.setStatus('idle');
      const full = event.code === CLOSE_FULL;
      this.setStatus(full ? 'full' : 'lost');
      const wait = full ? FULL_RETRY_MS : RETRY_MS[Math.min(this.attempt++, RETRY_MS.length - 1)];
      this.timers.push(window.setTimeout(() => this.connect(), wait));
    };
  }
}
