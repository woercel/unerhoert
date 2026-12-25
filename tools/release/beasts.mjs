/**
 * The beasts of the releases, in the order of the alphabet. A release with new features gets the
 * next one; one with nothing but fixes keeps the beast and puts a plaster on it. What makes a beast
 * one of ours: it wears headphones and its teeth are a waveform.
 *
 * `npm run release` draws them to `public/beasts/`. The Alphabestie of 1.0 was drawn by hand.
 */
export const BEASTS = [
  { name: 'Alphabestie' },
  {
    name: 'Brüllaffe',
    seed: 77,
    ears: 'round',
    eyes: 'angry',
    patch: true,
    mouth: { kind: 'roar', halfWidth: 88, top: 236, bottom: 348, tongue: true },
    nose: (c) =>
      `<path d="M186 218q5 -7 9 0M205 218q5 -7 9 0" stroke="${c.background}" stroke-width="6" stroke-linecap="round" fill="none"/>`,
    colors: {
      background: '#1d0f14',
      dark: '#a83d17',
      light: '#ff7f32',
      face: '#ffd3a1',
      accent: '#5cd3ff',
      eye: '#ffe14d',
    },
  },
  {
    name: 'Clubkater',
    seed: 4242,
    ears: 'cat',
    eyes: 'cat',
    size: [130, 124],
    mouth: { kind: 'grin', halfWidth: 92, y: 252, sag: 42, loudness: 0.86 },
    nose: (c) => `<path d="M186 222h28l-14 15z" fill="${c.accent}"/>`,
    extra: (c) =>
      mirrored(
        `<path d="M88 222L18 206M88 236L14 244" stroke="${c.face}" stroke-width="5" stroke-linecap="round"/>`,
      ),
    colors: {
      background: '#170a1f',
      dark: '#7a2496',
      light: '#d052e8',
      face: '#ffb3f3',
      accent: '#ffe14d',
      eye: '#7dffb2',
    },
  },
  {
    name: 'Donnerdrache',
    seed: 919,
    ears: 'horns',
    eyes: 'three',
    spikes: 22,
    mouth: { kind: 'roar', halfWidth: 108, fangs: true },
    colors: {
      background: '#1c090b',
      dark: '#94152a',
      light: '#f8453f',
      face: '#ffe9c9',
      accent: '#ffb627',
      eye: '#ffd84a',
    },
  },
  {
    name: 'Echohörnchen',
    seed: 313,
    ears: 'tufts',
    eyes: 'wide',
    spikes: 40,
    mouth: { kind: 'roar', halfWidth: 74, top: 240, bottom: 338, tongue: true },
    nose: (c) => `<ellipse cx="200" cy="214" rx="13" ry="9" fill="${c.background}"/>`,
    extra: () =>
      `<path d="M177 241Q188 240 199 240V276Q199 283 192 283H184Q177 283 177 276ZM201 240Q212 240 223 241V276Q223 283 216 283H208Q201 283 201 276Z" fill="${TEETH}"/>`,
    colors: {
      background: '#06151f',
      dark: '#0f659f',
      light: '#41b8f5',
      face: '#c5ecff',
      accent: '#ff86b3',
      eye: '#ffffff',
    },
  },
  {
    name: 'Flüsterflausch',
    seed: 88,
    wool: true,
    ears: 'antennae',
    eyes: 'one',
    mouth: { kind: 'grin', halfWidth: 58, y: 270, sag: 26, loudness: 0.36 },
    colors: {
      background: '#12102a',
      dark: '#6257c9',
      light: '#a79bff',
      face: '#ddd8ff',
      accent: '#ffb86b',
      eye: '#ff8f5a',
    },
  },
];

const TEETH = '#fffaf2';
const PHONES = '#2f3136';
const TONGUE = '#e0486a';
const WAVE = [14, 32, 24, 52, 30, 58, 40, 54, 26, 50, 34, 22, 16];
/** Where the plasters go, one more with each release of fixes: x, y and angle. */
const PLASTERS = [
  [262, 118, 28],
  [98, 262, -58],
  [300, 268, 62],
  [146, 112, -24],
];

/** The picture of a beast as an SVG file. */
export function drawBeast(beast, plasters = 0) {
  const { colors: c, mouth } = beast;
  const random = randomFrom(beast.seed);
  const [rx, ry] = beast.size ?? [126, 134];
  const fur = (grow, spike, color, bumps) => {
    const d = beast.wool
      ? woolly(rx + grow + spike * 0.2, ry + grow + spike * 0.2, bumps, random)
      : shaggy(rx + grow, ry + grow, spike, beast.spikes ?? 34, random);
    return `<path d="${d}" fill="${color}"/>`;
  };
  const parts = [
    `<rect width="400" height="400" fill="${c.background}"/>`,
    EARS[beast.ears](c),
    fur(12, 34, c.dark, 17),
    fur(-2, 22, c.light, 15),
    beast.patch
      ? `<path d="M200 142C168 106 96 124 98 178C100 206 112 212 104 250C92 318 138 356 200 356C262 356 308 318 296 250C288 212 300 206 302 178C304 124 232 106 200 142Z" fill="${c.face}"/>`
      : '',
    headphones(c),
    EYES[beast.eyes](c),
    beast.nose?.(c) ?? '',
    mouth.kind === 'grin' ? grin(c, mouth) : roar(c, mouth, random),
    beast.extra?.(c) ?? '',
    ...PLASTERS.slice(0, plasters).map(([x, y, angle]) => plaster(x, y, angle)),
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">\n${parts.filter(Boolean).join('\n')}\n</svg>\n`;
}

/** Always the same numbers for the same seed, so a beast looks the same each time it is drawn. */
function randomFrom(seed) {
  let state = seed;
  return () => ((state = (state * 16807) % 2147483647) - 1) / 2147483646;
}

const n = (value) => String(Math.round(value * 10) / 10);

function mirrored(half) {
  return `${half}<g transform="matrix(-1 0 0 1 400 0)">${half}</g>`;
}

/** An outline of fur: its points alternate between the body and the tips. */
function shaggy(rx, ry, spike, spikes, random) {
  const points = Array.from({ length: spikes * 2 }, (_, i) => {
    const tip = i % 2 === 1;
    const angle = (i / spikes) * Math.PI - Math.PI / 2 + (tip ? (random() - 0.5) * 0.08 : 0);
    const out = tip ? spike * (0.55 + random() * 0.75) : 0;
    return `${n(200 + Math.cos(angle) * (rx + out))} ${n(222 + Math.sin(angle) * (ry + out))}`;
  });
  return `M${points.join('L')}Z`;
}

/** An outline of wool: arcs from point to point. */
function woolly(rx, ry, bumps, random) {
  const points = Array.from({ length: bumps }, (_, i) => {
    const angle = (i / bumps) * Math.PI * 2 + (random() - 0.5) * 0.1;
    return [200 + Math.cos(angle) * rx, 222 + Math.sin(angle) * ry];
  });
  const arcs = points.map(([x, y], i) => {
    const [toX, toY] = points[(i + 1) % bumps];
    const radius = n(Math.hypot(toX - x, toY - y) * 0.56);
    return `A${radius} ${radius} 0 0 1 ${n(toX)} ${n(toY)}`;
  });
  return `M${n(points[0][0])} ${n(points[0][1])}${arcs.join('')}Z`;
}

const EARS = {
  round: (c) =>
    mirrored(
      `<circle cx="84" cy="122" r="50" fill="${c.dark}"/><circle cx="86" cy="124" r="29" fill="${c.face}"/>`,
    ),
  cat: (c) =>
    mirrored(
      `<path d="M78 170L74 34Q132 62 172 112Z" fill="${c.dark}"/><path d="M96 142L93 68Q124 86 146 112Z" fill="${c.face}"/>`,
    ),
  horns: (c) =>
    mirrored(
      `<path d="M120 122C70 112 50 66 74 22C84 58 112 72 158 88Z" fill="${c.face}"/><path d="M75 62l22-8M88 88l20-15" stroke="${c.dark}" stroke-width="6" stroke-linecap="round"/>`,
    ),
  tufts: (c) =>
    mirrored(
      `<path d="M92 150Q74 82 88 20Q100 46 112 50Q112 34 122 24Q142 66 152 112Z" fill="${c.dark}"/><path d="M104 122Q98 88 106 66Q122 84 130 108Z" fill="${c.face}"/>`,
    ),
  antennae: (c) =>
    mirrored(
      `<path d="M160 110Q150 60 118 40" fill="none" stroke="${c.dark}" stroke-width="11" stroke-linecap="round"/><circle cx="116" cy="38" r="17" fill="${c.accent}"/>`,
    ),
};

const slitEye = (c, x, y, r) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.eye}"/><ellipse cx="${x}" cy="${y}" rx="${n(r * 0.26)}" ry="${n(r * 0.86)}" fill="${c.background}"/>`;

const EYES = {
  angry: (c) =>
    mirrored(
      `<path d="M104 138L186 176Q180 212 146 210Q110 206 104 138Z" fill="${c.background}"/>${slitEye(c, 150, 185, 14)}`,
    ),
  cat: (c) =>
    mirrored(
      `<path d="M94 164Q134 134 180 192Q128 214 94 164Z" fill="${c.background}"/>${slitEye(c, 138, 176, 19)}`,
    ),
  wide: (c) =>
    mirrored(
      `<circle cx="152" cy="172" r="37" fill="${c.background}"/><circle cx="152" cy="172" r="29" fill="${c.eye}"/><circle cx="158" cy="175" r="13" fill="${c.background}"/><circle cx="163" cy="169" r="4.5" fill="${c.eye}"/>`,
    ),
  three: (c) =>
    `${EYES.angry(c)}<path d="M172 142Q200 98 228 142Q200 168 172 142Z" fill="${c.background}"/>${slitEye(c, 200, 140, 13)}`,
  one: (c) =>
    `<circle cx="200" cy="172" r="54" fill="${c.background}"/><circle cx="200" cy="172" r="44" fill="#fff"/><circle cx="200" cy="178" r="24" fill="${c.eye}"/><circle cx="200" cy="178" r="12" fill="${c.background}"/><circle cx="210" cy="167" r="6" fill="#fff"/><path d="M144 158Q200 84 256 158Q200 132 144 158Z" fill="${c.light}"/>`,
};

function headphones(c) {
  const band = 'M66 196C62 92 128 44 200 44C272 44 338 92 334 196';
  const cup = `<rect x="28" y="160" width="54" height="104" rx="24" fill="${PHONES}"/><rect x="40" y="180" width="10" height="64" rx="5" fill="${c.accent}"/>`;
  return `<path d="${band}" fill="none" stroke="${PHONES}" stroke-width="24"/><path d="${band}" fill="none" stroke="${c.accent}" stroke-width="6"/>${mirrored(cup)}`;
}

/** An open mouth with a waveform hanging from above and one standing below. */
function roar(c, { halfWidth, top = 228, bottom = 360, tongue, fangs }, random) {
  const left = 200 - halfWidth;
  const right = 200 + halfWidth;
  const corner = top + 42;
  const d = `M${left} ${corner}Q${left + 4} ${top} 200 ${top}Q${right - 4} ${top} ${right} ${corner}Q${right + 2} ${bottom} 200 ${bottom}Q${left - 2} ${bottom} ${left} ${corner}Z`;
  const count = Math.floor((halfWidth * 2 - 8) / 18);
  const start = 200 - (count * 18 - 6) / 2;
  const shift = Math.floor(random() * 5);
  const teeth = Array.from({ length: count }, (_, i) => {
    const x = start + i * 18;
    const side = ((x - 194) / halfWidth) ** 2;
    const scale = ((1 - side * 0.45) * (bottom - top)) / 132;
    const upper = WAVE[(i + shift) % WAVE.length] * scale;
    const lower = WAVE[(i * 3 + shift + 4) % WAVE.length] * scale * 0.8;
    const from = top + side * 34;
    const to = bottom - side * 52;
    return fangs
      ? `<path d="M${n(x - 2)} ${n(from - 12)}h16L${n(x + 6)} ${n(from + upper + 6)}ZM${n(x - 2)} ${n(to + 12)}h16L${n(x + 6)} ${n(to - lower - 4)}Z"/>`
      : `<rect x="${n(x)}" y="${n(from - 12)}" width="12" height="${n(upper + 12)}" rx="6"/><rect x="${n(x)}" y="${n(to - lower)}" width="12" height="${n(lower + 12)}" rx="6"/>`;
  });
  const lick = tongue
    ? `<ellipse cx="200" cy="${bottom}" rx="${n(halfWidth * 0.55)}" ry="42" fill="${TONGUE}"/>`
    : '';
  return `<clipPath id="mouth"><path d="${d}"/></clipPath><path d="${d}" fill="${c.background}"/><g clip-path="url(#mouth)">${lick}<g fill="${TEETH}">${teeth.join('')}</g></g>`;
}

/** A closed mouth: the waveform runs along the grin. */
function grin(c, { halfWidth, y, sag, loudness }) {
  const count = Math.floor(halfWidth / 8);
  const teeth = Array.from({ length: count }, (_, i) => {
    const x = 200 - (count * 16 - 6) / 2 + i * 16;
    const side = ((x - 195) / halfWidth) ** 2;
    const height = Math.max(10, WAVE[(i * 2 + 1) % WAVE.length] * loudness * (1 - side * 0.7));
    return `<rect x="${n(x)}" y="${n(y + sag * (1 - side) - height / 2)}" width="10" height="${n(height)}" rx="5"/>`;
  });
  const left = 184 - halfWidth;
  const right = 216 + halfWidth;
  const open = 40 * loudness + 8;
  const low = n(y + sag * 1.2 + open * 0.7);
  return `<path d="M${left} ${y - 10}Q200 ${n(y + sag * 2 - open)} ${right} ${y - 10}Q${right - 20} ${low} 200 ${n(y + sag + open)}Q${left + 20} ${low} ${left} ${y - 10}Z" fill="${c.background}" stroke="${c.background}" stroke-width="8" stroke-linejoin="round"/><g fill="${TEETH}">${teeth.join('')}</g>`;
}

function plaster(x, y, angle) {
  const holes = [-6, 6].flatMap((dx) =>
    [-6, 6].map((dy) => `<circle cx="${dx}" cy="${dy}" r="2.2"/>`),
  );
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(1.3)"><rect x="-44" y="-15" width="88" height="30" rx="15" fill="#fff1dc" stroke="#3a1d17" stroke-width="4"/><rect x="-15" y="-15" width="30" height="30" fill="#ff8fa3"/><g fill="#a33a50">${holes.join('')}</g></g>`;
}
