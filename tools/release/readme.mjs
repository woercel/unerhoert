const BEASTS_PER_ROW = 4;
const PLACE = /(<!-- beasts -->\n).*?(<!-- \/beasts -->)/s;

/** The README with every beast in it, each as it looked in its last release. */
export function showBeasts(readme, releases) {
  if (!PLACE.test(readme)) throw new Error('The README has no place for the beasts.');
  // The newest release comes first, so an older one of the same beast is skipped.
  const last = releases.filter(
    ({ beast }, i) => releases.findIndex((other) => other.beast.name === beast.name) === i,
  );
  const cells = last
    .reverse()
    .map(({ version, beast }) =>
      [
        '    <td align="center">',
        `      <img src="public/beasts/${version}.svg" alt="" width="190"><br>`,
        `      <b>${beast.name}</b><br>`,
        `      <a href="https://github.com/woercel/unerhoert/releases/tag/v${version}">${version}</a>`,
        '    </td>',
      ].join('\n'),
    );
  const rows = [];
  for (let i = 0; i < cells.length; i += BEASTS_PER_ROW) {
    rows.push(['  <tr>', ...cells.slice(i, i + BEASTS_PER_ROW), '  </tr>'].join('\n'));
  }
  const table = ['<table>', ...rows, '</table>'].join('\n');
  return readme.replace(PLACE, (_, start, end) => `${start}\n${table}\n\n${end}`);
}
