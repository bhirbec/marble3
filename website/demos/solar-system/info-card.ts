import { GraphicEntity } from 'wasmotion/entity';
import { applyStyles } from 'wasmotion/style';
import type { Player } from 'wasmotion/player';
import type { LookAtCursor } from 'wasmotion/cursor';
import { suspendInput, restoreInput } from 'wasmotion/input-lock';

/* The facts card a planet or a spacecraft opens, after Maomi's world/info-dialog.ts: a name in the
   body's colour, its kind, a lead line and its facts. While open it frees the mouse and stops the
   player; ✕, the backdrop or Escape close it and give control back. */

export type CardContent = { title: string; kind: string; accent: string; blurb: string; facts: string[] };

export class InfoCard extends GraphicEntity {
  private backdrop = document.createElement('div');
  private card = document.createElement('div');
  private opened = false;

  constructor(container: HTMLElement, private player: Player, private cursor: LookAtCursor) {
    super();
    applyStyles(this.backdrop, {
      position: 'absolute', inset: '0', display: 'none', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.6)', zIndex: '160',
    });
    this.backdrop.addEventListener('mousedown', (e) => { if (e.target === this.backdrop) this.close(); });
    // The touch swipe-look listens on the document and cancels every touchmove; keep the card scrollable.
    const swallow = (e: TouchEvent) => e.stopPropagation();
    this.backdrop.addEventListener('touchstart', swallow);
    this.backdrop.addEventListener('touchmove', swallow);
    applyStyles(this.card, {
      maxWidth: '460px', width: 'calc(100% - 48px)', maxHeight: 'calc(100% - 48px)', overflowY: 'auto',
      boxSizing: 'border-box', padding: '22px 24px', borderRadius: '16px', background: 'rgba(12,14,26,0.96)',
      border: '1px solid rgba(255,255,255,0.15)', color: '#fff', font: '400 15px/1.5 system-ui, sans-serif',
      boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
    });
    this.card.addEventListener('mousedown', (e) => e.stopPropagation());
    this.backdrop.appendChild(this.card);
    container.appendChild(this.backdrop);
    document.addEventListener('keydown', this.onKey);
  }

  show(c: CardContent): void {
    this.card.replaceChildren(this.header(c), text('p', c.blurb, { margin: '14px 0 0' }), text('div', 'Facts', {
      marginTop: '15px', font: '700 12px/1 system-ui', letterSpacing: '.05em', opacity: '.55', textTransform: 'uppercase',
    }), list(c.facts));
    this.card.scrollTop = 0;
    this.backdrop.style.display = 'flex';
    this.opened = true;
    suspendInput(this.player, this.cursor);
    (this.card.querySelector('button') as HTMLButtonElement).focus();
  }

  private header(c: CardContent) {
    const head = document.createElement('div');
    applyStyles(head, { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' });
    const titles = document.createElement('div');
    titles.append(
      text('div', c.title, { font: '800 25px/1.15 system-ui', color: c.accent }),
      text('div', c.kind, { opacity: '.65', font: '600 13px/1 system-ui', marginTop: '5px', textTransform: 'uppercase', letterSpacing: '.06em' }),
    );
    const close = text('button', '✕', {
      flex: 'none', width: '34px', height: '34px', borderRadius: '50%', border: '1px solid rgba(255,255,255,0.25)',
      background: 'rgba(255,255,255,0.08)', color: '#fff', font: '400 19px/1 system-ui', cursor: 'pointer',
    });
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => this.close());
    head.append(titles, close);
    return head;
  }

  private close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.backdrop.style.display = 'none';
    restoreInput(this.player, this.cursor);
  }

  private onKey = (e: KeyboardEvent) => { if (e.code === 'Escape') this.close(); };

  dispose(): void {
    if (this.disposed) return;
    document.removeEventListener('keydown', this.onKey);
    this.backdrop.remove();
    super.dispose();
  }
}

const text = (tag: string, content: string, style: Partial<CSSStyleDeclaration>) => {
  const el = document.createElement(tag);
  el.textContent = content;
  applyStyles(el, style);
  return el;
};

const list = (items: string[]) => {
  const ul = document.createElement('ul');
  applyStyles(ul, { margin: '6px 0 0', paddingLeft: '18px' });
  for (const item of items) ul.appendChild(text('li', item, { margin: '4px 0' }));
  return ul;
};
