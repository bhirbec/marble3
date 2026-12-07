/** A search description for a TypeDoc page (reference/<kind>/<Name>.md): the symbol's own doc
    comment summary, read from the generated markdown so it follows every regeneration. */
const KINDS: Record<string, string> = {
  classes: 'class',
  functions: 'function',
  interfaces: 'interface',
  'type-aliases': 'type',
  variables: 'constant',
};
const MAX = 200;

const plain = (md: string) =>
  md
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

// Whole sentences up to MAX characters, else the first sentence cut at a word.
const clip = (text: string) => {
  if (text.length <= MAX) return text;
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text];
  let out = '';
  for (const s of sentences) {
    if ((out + s).trim().length > MAX) break;
    out += s;
  }
  return out.trim() || `${text.slice(0, MAX).replace(/\s+\S*$/, '')}…`;
};

export const referenceDescription = (relativePath: string, markdown: string): string | undefined => {
  if (relativePath === 'reference/index.md') {
    return 'The Marble3 API reference: every class, function, interface, type and constant the marble3 package exports, generated from its TypeScript source.';
  }
  const kind = KINDS[relativePath.split('/')[1]];
  const name = markdown.match(/^# \w[\w ]*: (.+)$/m)?.[1];
  if (!kind || !name) return undefined;
  // The summary is the first paragraph after "Defined in:", before the next heading.
  const after = markdown.split(/^Defined in:.*$/m)[1] ?? '';
  const first = after.split(/^#/m)[0].trim().split(/\n\s*\n/)[0] ?? '';
  const summary = plain(first);
  const label = `Marble3 API, ${kind} ${plain(name)}`;
  return summary ? clip(`${label}: ${summary}`) : `${label}: its properties and their types.`;
};
