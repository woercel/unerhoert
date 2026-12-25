import { linkParts } from './links';

const links = (text: string) =>
  linkParts(text)
    .filter((part) => part.href)
    .map((part) => part.text);

describe('linkParts', () => {
  it('splits a text into plain parts and links', () => {
    expect(linkParts('look: https://example.com/a?b=1#c ok')).toEqual([
      { text: 'look: ' },
      { text: 'https://example.com/a?b=1#c', href: 'https://example.com/a?b=1#c' },
      { text: ' ok' },
    ]);
  });

  it('never loses any of the text', () => {
    for (const text of [
      '',
      'plain',
      'a (example.com). b',
      'http:// x',
      'https://',
      'x@example.com',
    ]) {
      expect(
        linkParts(text)
          .map((part) => part.text)
          .join(''),
      ).toBe(text);
    }
  });

  it('knows addresses without https in front', () => {
    expect(linkParts('example.com/a')).toEqual([
      { text: 'example.com/a', href: 'https://example.com/a' },
    ]);
    expect(links('www.example.org, unerhört.app und localhost')).toEqual([
      'www.example.org',
      'unerhört.app',
    ]);
  });

  it('leaves the punctuation of the sentence out', () => {
    expect(links('Siehe https://example.com/a. Oder (https://example.com/b)?')).toEqual([
      'https://example.com/a',
      'https://example.com/b',
    ]);
    expect(links('https://example.com/a_(b)')).toEqual(['https://example.com/a_(b)']);
  });

  it('takes neither sentences without a space, versions, files nor mail addresses for links', () => {
    expect(links('heute.aber z.B. 1.2.3 bild.png mia@example.com example.community')).toEqual([]);
  });

  it('only opens web addresses', () => {
    expect(links('javascript:alert(1) data:text/html,x file:///c:/x')).toEqual([]);
  });

  it('stays quick with hostile input', () => {
    const start = performance.now();
    linkParts('a-'.repeat(1000));
    linkParts('a.'.repeat(1000));
    linkParts('https://' + '('.repeat(1900) + ')'.repeat(90));
    linkParts('https://a.de/' + '.'.repeat(1900));
    expect(performance.now() - start).toBeLessThan(500);
  });
});
