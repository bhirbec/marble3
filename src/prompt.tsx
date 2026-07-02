import ReactDOM from 'react-dom/client';

import { Selection } from '../lib/selection';

// Prompt at the top left of the screen
export const prompt = (label: string, options: string[], callback: (answer: string) => void) => {
  const div = document.createElement('div');
  // Specific styles for this prompt
  div.style.position = 'absolute';
  div.style.width = '400px';
  div.style.top = '10px';
  div.style.left = '10px';

  _prompt(div, label, options, callback);
}

// Prompt at the top left of the screen in a larger box
export const largePrompt = (label: string, options: string[], callback: (answer: string) => void) => {
  const div = document.createElement('div');
  // Specific styles for middle prompt
  div.style.position = 'absolute';
  div.style.maxWidth = '800px';
  div.style.top = '10px';
  div.style.left = '10px';

  _prompt(div, label, options, callback);
}

/* Prompt the user with a message. */
const _prompt = (div: HTMLDivElement, label: string, options: string[], callback: (answer: string) => void) => {
  // Common styles
  div.style.minHeight = '100px';
  div.style.maxHeight = '80%';
  div.style.padding = '20px';
  div.style.backgroundColor = 'rgba(0, 0, 0, 0.75)';
  div.style.color = '#fff';
  div.style.zIndex = '100';
  div.style.fontSize = '18px';
  div.style.borderRadius = '10px';
  div.style.overflow = 'auto';

  // Mount inside the active game's container (the [data-game-root] div) so the prompt is torn
  // down with the game on route change — appending to document.body would orphan it (it would
  // linger over the next world). Falls back to body if no game root is mounted.
  const host = (document.querySelector('[data-game-root]') as HTMLElement) ?? document.body;
  host.appendChild(div);
  const createdRoot = ReactDOM.createRoot(div);

  // Wrap the callback to remove the div
  function _callback(answer: string) {
    createdRoot.unmount();
    div.remove();
    callback(answer);
  }

  // Render the component
  createdRoot.render(<Selection label={label} options={options} callback={_callback} />);
};
