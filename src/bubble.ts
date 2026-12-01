import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { GraphicEntity } from './entity';
import { applyStyles } from './style';

export interface SpeechBubbleOptions {
  /** Height above the entity's origin, in world units. Default 2.5. */
  yOffset?: number;
  /** In pixels. Default 260. */
  maxWidth?: number;
  /**
   * Lets the bubble take clicks, which `setChoices` needs. Off by default, so a bubble never
   * eats a click meant for the world.
   */
  interactive?: boolean;
}

/**
 * A speech bubble anchored to a point in the world, usually above an entity: HTML drawn over
 * the canvas, so it follows the entity and always faces the viewer.
 *
 * The game's label layer puts it on the page (`BaseGame.labelRenderer`), so its element enters
 * the DOM on the next rendered frame, not when it is attached.
 */
export class SpeechBubble {
  /** The scene object that carries the bubble. Move it to move the anchor. */
  readonly object: CSS2DObject;
  private root: HTMLDivElement;
  private body: HTMLDivElement;

  constructor(opts: SpeechBubbleOptions = {}) {
    this.root = document.createElement('div');
    // NOTE: CSS2DRenderer overwrites root.style.transform every frame (to position it),
    // so never set transform here — style everything else.
    applyStyles(this.root, {
      position: 'relative',
      maxWidth: `${opts.maxWidth ?? 260}px`,
      padding: '10px 14px',
      background: 'rgba(18,18,26,0.92)',
      color: '#fff',
      font: '600 15px/1.35 system-ui, -apple-system, sans-serif',
      borderRadius: '14px',
      border: '1px solid rgba(255,255,255,0.16)',
      boxShadow: '0 6px 22px rgba(0,0,0,0.45)',
      textAlign: 'center',
      whiteSpace: 'normal',
      userSelect: 'none',
      pointerEvents: opts.interactive ? 'auto' : 'none',
    });

    // Downward tail (a child, so the renderer's transform on root doesn't clobber it).
    const tail = document.createElement('div');
    applyStyles(tail, {
      position: 'absolute',
      left: '50%',
      bottom: '-7px',
      transform: 'translateX(-50%)',
      width: '0',
      height: '0',
      borderLeft: '8px solid transparent',
      borderRight: '8px solid transparent',
      borderTop: '8px solid rgba(18,18,26,0.92)',
    });

    this.body = document.createElement('div');
    this.root.appendChild(this.body);
    this.root.appendChild(tail);

    this.object = new CSS2DObject(this.root);
    this.object.center.set(0.5, 1); // anchor at the tail, so the bubble sits ABOVE the point
    this.object.position.set(0, opts.yOffset ?? 2.5, 0);
  }

  /** Shows plain text, replacing what the bubble held. */
  setText(text: string): this {
    this.body.textContent = text;
    return this;
  }

  /**
   * Shows a prompt with a button per option, and calls `onPick` with the one chosen. Needs
   * `interactive: true`. With a `LookAtCursor` the player picks by aiming at an option and clicking.
   */
  setChoices(label: string, options: string[], onPick: (choice: string) => void): this {
    this.body.innerHTML = '';

    const q = document.createElement('div');
    q.textContent = label;
    q.style.marginBottom = '8px';
    this.body.appendChild(q);

    options.forEach((opt) => {
      const btn = document.createElement('button');
      // Marker so an FPS crosshair can find this option via document.elementFromPoint()
      // (see LookAtCursor) — selection by aiming, not by moving a mouse pointer.
      btn.setAttribute('data-bubble-option', '');
      btn.textContent = opt;
      applyStyles(btn, {
        display: 'block',
        width: '100%',
        margin: '4px 0',
        padding: '8px 10px',
        background: 'rgba(255,255,255,0.10)',
        color: '#fff',
        border: '1px solid rgba(255,255,255,0.22)',
        borderRadius: '9px',
        font: '600 14px/1.2 system-ui, sans-serif',
        cursor: 'pointer',
      });
      btn.onmouseenter = () => { btn.style.background = 'rgba(90,209,255,0.25)'; };
      btn.onmouseleave = () => { btn.style.background = 'rgba(255,255,255,0.10)'; };
      btn.onclick = () => onPick(opt);
      this.body.appendChild(btn);
    });
    return this;
  }

  /** Puts the bubble above an entity, which it then follows. */
  attachTo(entity: GraphicEntity): this {
    entity.three.add(this.object);
    return this;
  }

  detach(): this {
    this.object.removeFromParent();
    return this;
  }

  setVisible(visible: boolean): this {
    this.root.style.display = visible ? '' : 'none';
    return this;
  }
}
