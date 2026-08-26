import { describe, expect, it } from 'vitest';

import { CARD, applyStyles } from '../../src/style';

describe('applyStyles', () => {
  it('sets inline styles from a typed object', () => {
    const el = document.createElement('div');
    applyStyles(el, { color: 'red', paddingLeft: '4px' });
    expect(el.style.color).toBe('red');
    expect(el.style.paddingLeft).toBe('4px');
  });

  it('composes partial updates without clearing earlier ones', () => {
    const el = document.createElement('div');
    applyStyles(el, { color: 'red' });
    applyStyles(el, { background: 'black' });
    expect(el.style.color).toBe('red');
    expect(el.style.background).toBe('black');
  });
});

describe('CARD', () => {
  it('is a partial style object usable with applyStyles', () => {
    const el = document.createElement('div');
    applyStyles(el, CARD);
    expect(el.style.borderRadius).toBe('18px');
    expect(el.style.color).toBeTruthy();
  });
});
