/**
 * Sets inline styles on an element from a typed object. A later call adds to what earlier ones
 * set, so states can be toggled with partial updates.
 */
export const applyStyles = (el: HTMLElement, styles: Partial<CSSStyleDeclaration>) =>
  Object.assign(el.style, styles);

/**
 * The look of an overlay card (border, background, shadow), shared with the HUD's dialog. Size
 * and padding stay yours: `applyStyles(el, { width: '260px', padding: '16px', ...CARD })`.
 */
export const CARD: Partial<CSSStyleDeclaration> = {
  borderRadius: '18px',
  border: '1px solid rgba(255,255,255,0.16)',
  background: 'rgba(16,18,30,0.97)',
  color: '#e8e8f2',
  boxShadow: '0 24px 60px rgba(0,0,0,0.5)',
};
