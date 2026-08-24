// Apply a typed style object to an element's inline style. The one idiom for imperative-DOM
// styling in the engine — prefer this over `style.cssText` string building (autocomplete,
// no silent typos, and partial updates compose for hover/active state toggles).
export const applyStyles = (el: HTMLElement, styles: Partial<CSSStyleDeclaration>) =>
  Object.assign(el.style, styles);

// The card an overlay sits on — the HUD's dialog, the leaderboard's prompt — so the two cannot
// drift apart. Size and padding stay with the caller: `applyStyles(el, { width, padding, ...CARD })`.
export const CARD: Partial<CSSStyleDeclaration> = {
  borderRadius: '18px',
  border: '1px solid rgba(255,255,255,0.16)',
  background: 'rgba(16,18,30,0.97)',
  color: '#e8e8f2',
  boxShadow: '0 24px 60px rgba(0,0,0,0.5)',
};
