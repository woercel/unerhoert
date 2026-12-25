export type TextPart = { text: string; href?: string };

/** Without https:// in front, only common endings count: “heute.aber” is no address. */
const ENDINGS = 'com|net|org|info|de|at|ch|eu|uk|fr|nl|it|io|app|dev|gg|tv|me|be|ly|co|xyz';
const LABEL = '[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]*[\\p{L}\\p{N}])?';
const ADDRESS = new RegExp(
  `https?://[^\\s<>"]+` +
    `|(?<![\\p{L}\\p{N}@./:_-])(?:${LABEL}\\.)+(?:${ENDINGS})(?![\\p{L}\\p{N}@_-]|\\.[\\p{L}\\p{N}])(?::\\d+)?(?:[/?#][^\\s<>"]*)?`,
  'giu',
);

const count = (text: string, char: string) => text.split(char).length - 1;

/** Leaves out what belongs to the sentence around the address, not to the address. */
function trimEnd(address: string): string {
  let end = address;
  for (;;) {
    const last = end.at(-1) ?? '';
    const closes = last === ')' && count(end, ')') > count(end, '(');
    if (!closes && !/[.,;:!?'“”’»*]/u.test(last)) return end;
    end = end.slice(0, -1);
  }
}

function hrefOf(address: string): string | undefined {
  try {
    return new URL(/^https?:/i.test(address) ? address : `https://${address}`).href;
  } catch {
    return undefined;
  }
}

/** Splits a text into plain parts and web addresses to click on. */
export function linkParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let done = 0;
  for (const match of text.matchAll(ADDRESS)) {
    const address = trimEnd(match[0]);
    const href = hrefOf(address);
    if (!href) continue;
    if (match.index > done) parts.push({ text: text.slice(done, match.index) });
    parts.push({ text: address, href });
    done = match.index + address.length;
  }
  if (done < text.length) parts.push({ text: text.slice(done) });
  return parts;
}
