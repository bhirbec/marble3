// @ts-ignore
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer';
import { GraphicEntity } from './entity';

/* An in-world speech bubble: an HTML element anchored to a 3D point (typically above
   an entity's head) via CSS2DObject. The engine's CSS2DRenderer projects it to screen
   each frame, so it follows the entity and always faces the camera — "the world is
   talking" instead of a flat HTML overlay.

   How the div reaches the DOM (no reference to the renderer — same decoupling as
   THREE.Mesh ↔ WebGLRenderer): attachTo() adds our CSS2DObject to the entity's scene
   graph; each frame CSS2DRenderer.render() (see engine BaseGame.labelRenderer) walks
   the scene, finds CSS2DObjects, and lazily appendChild's their element into its own
   domElement (and removeChild's on detach). Consequence: the element only enters the
   DOM on the NEXT rendered frame — a synchronous DOM query right after attachTo() will
   not find it yet.

   Display-only by default (pointer-events off so it never eats canvas clicks). Pass
   `interactive` to enable buttons (setChoices). */
export interface SpeechBubbleOptions {
  yOffset?: number;      // height above the entity's origin (world units; default 2.5)
  maxWidth?: number;     // px (default 260)
  interactive?: boolean; // allow pointer events (needed for setChoices buttons)
}

export class SpeechBubble {
  readonly object: CSS2DObject;
  private root: HTMLDivElement;
  private body: HTMLDivElement;

  constructor(opts: SpeechBubbleOptions = {}) {
    this.root = document.createElement('div');
    // NOTE: CSS2DRenderer overwrites root.style.transform every frame (to position it),
    // so never set transform here — style everything else.
    Object.assign(this.root.style, {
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
    } as CSSStyleDeclaration);

    // Downward tail (a child, so the renderer's transform on root doesn't clobber it).
    const tail = document.createElement('div');
    Object.assign(tail.style, {
      position: 'absolute',
      left: '50%',
      bottom: '-7px',
      transform: 'translateX(-50%)',
      width: '0',
      height: '0',
      borderLeft: '8px solid transparent',
      borderRight: '8px solid transparent',
      borderTop: '8px solid rgba(18,18,26,0.92)',
    } as CSSStyleDeclaration);

    this.body = document.createElement('div');
    this.root.appendChild(this.body);
    this.root.appendChild(tail);

    this.object = new CSS2DObject(this.root);
    this.object.center.set(0.5, 1); // anchor at the tail, so the bubble sits ABOVE the point
    this.object.position.set(0, opts.yOffset ?? 2.5, 0);
  }

  /* Set plain text content. */
  setText(text: string): this {
    this.body.textContent = text;
    return this;
  }

  /* Render a prompt with clickable answer buttons. Requires `interactive: true`. */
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
      Object.assign(btn.style, {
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
      } as CSSStyleDeclaration);
      btn.onmouseenter = () => { btn.style.background = 'rgba(90,209,255,0.25)'; };
      btn.onmouseleave = () => { btn.style.background = 'rgba(255,255,255,0.10)'; };
      btn.onclick = () => onPick(opt);
      this.body.appendChild(btn);
    });
    return this;
  }

  /* Attach above an entity so the bubble follows it. */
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
