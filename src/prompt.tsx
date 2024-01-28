import ReactDOM from 'react-dom/client';

import { Selection } from '../lib/selection';

// Prompt at the top left of the screen
export const prompt = (text: string, choices: string[], callback: (answer: string) => void) => {
  const div = document.createElement('div');
  // Specific styles for this prompt
  div.style.position = 'absolute';
  div.style.width = '400px';
  div.style.top = '10px';
  div.style.left = '10px';

  _prompt(div, text, choices, callback);
}

// Prompt at the top left of the screen in a larger box
export const largePrompt = (text: string, choices: string[], callback: (answer: string) => void) => {
  const div = document.createElement('div');
  // Specific styles for middle prompt
  div.style.position = 'absolute';
  div.style.maxWidth = '800px';
  div.style.top = '10px';
  div.style.left = '10px';

  _prompt(div, text, choices, callback);
}

/* Prompt the user with a message. */
const _prompt = (div: HTMLDivElement, text: string, choices: string[], callback: (answer: string) => void) => {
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
  
  // Mount the component
  document.body.appendChild(div);
  const createdRoot = ReactDOM.createRoot(div);

  // Wrap the callback to remove the div
  function _callback(answer: string) {
    createdRoot.unmount();
    document.body.removeChild(div);
    callback(answer);
  }

  // Render the component
  createdRoot.render(<Selection text={text} choices={choices} callback={_callback} />);
};
