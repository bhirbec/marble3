// Apply a typed style object to an element's inline style. The one idiom for imperative-DOM
// styling in the engine — prefer this over `style.cssText` string building (autocomplete,
// no silent typos, and partial updates compose for hover/active state toggles).
export const applyStyles = (el: HTMLElement, styles: Partial<CSSStyleDeclaration>) =>
  Object.assign(el.style, styles);
