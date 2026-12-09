// Generované ilustrace lahví (SVG) pro produkty bez vlastní fotografie.
// Tvar a barva skla odpovídá typu vína, etiketa nese odrůdu, ročník a vinařství.

const SHAPES = {
  // Bordeaux – rovná ramena (červená vína)
  bordeaux: {
    body: 'M85,20 L115,20 L115,150 C115,176 138,182 138,208 L138,492 Q138,500 130,500 L70,500 Q62,500 62,492 L62,208 C62,182 85,176 85,150 Z',
    capsule: 'M83,14 L117,14 L117,92 L83,92 Z',
    label: { x: 66, y: 300, w: 68, h: 132 },
    highlight: 'M70,214 L76,214 L76,480 L70,480 Z',
    shoulderY: 205,
  },
  // Rýnská / alsaská – štíhlá a vysoká (bílá vína)
  flute: {
    body: 'M88,10 L112,10 L112,120 C112,190 132,214 132,272 L132,492 Q132,500 124,500 L76,500 Q68,500 68,492 L68,272 C68,214 88,190 88,120 Z',
    capsule: 'M86,4 L114,4 L114,78 L86,78 Z',
    label: { x: 71, y: 318, w: 58, h: 118 },
    highlight: 'M75,280 L80,280 L80,480 L75,480 Z',
    shoulderY: 262,
  },
  // Burgundská – skloněná ramena (růžová vína, chardonnay)
  burgundy: {
    body: 'M86,26 L114,26 L114,132 C114,202 142,216 142,266 L142,490 Q142,500 132,500 L68,500 Q58,500 58,490 L58,266 C58,216 86,202 86,132 Z',
    capsule: 'M84,20 L116,20 L116,96 L84,96 Z',
    label: { x: 63, y: 312, w: 74, h: 124 },
    highlight: 'M66,272 L72,272 L72,480 L66,480 Z',
    shoulderY: 258,
  },
  // Šumivé – mohutné, se zlatou fólií (prosecco, sekt)
  sparkling: {
    body: 'M83,30 L117,30 L117,140 C117,206 144,222 144,272 L144,488 Q144,500 132,500 L68,500 Q56,500 56,488 L56,272 C56,222 83,206 83,140 Z',
    capsule: 'M80,24 Q100,10 120,24 L120,140 C120,166 125,182 130,194 L70,194 C75,182 80,166 80,140 Z',
    label: { x: 62, y: 318, w: 76, h: 112 },
    highlight: 'M64,280 L70,280 L70,478 L64,478 Z',
    shoulderY: 262,
  },
};

const STYLE = {
  red: { shape: 'bordeaux', glass: ['#121a15', '#2a3a2f'], liquid: null, capsule: '#6e1a28', accents: ['#7a1f2b', '#4f1420', '#8c3a2a'] },
  white: { shape: 'flute', glass: ['#6f8a4c', '#b9c98f'], liquid: null, capsule: '#c9a646', accents: ['#8a7a2a', '#4f6b3a', '#b38b2d'] },
  rose: { shape: 'burgundy', glass: ['#d9d9cf', '#f4f2ec'], liquid: ['#d9798a', '#f2b3bc'], capsule: '#d8c7c2', accents: ['#b8506a', '#9a4256', '#c46a5a'] },
  sparkling: { shape: 'sparkling', glass: ['#1f3a2e', '#3f6b52'], liquid: null, capsule: '#c9a646', accents: ['#1f3a2e', '#7a6420', '#2f5a6a'] },
};

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function hash(s) {
  let h = 0;
  for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

// Rozdělí název na nejvýše 2 řádky podle délky.
function wrap(text, maxChars) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    if (!line) line = w;
    else if ((line + ' ' + w).length <= maxChars) line += ' ' + w;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > 2) return [lines[0], lines.slice(1).join(' ')];
  return lines;
}

function svg(product) {
  const style = STYLE[product.wine_type] || STYLE.white;
  const shape = SHAPES[style.shape];
  const accent = style.accents[hash(product.code || product.name) % style.accents.length];
  const id = `b${product.id || hash(product.name)}`;
  const { x, y, w, h } = shape.label;
  const cx = x + w / 2;

  const title = product.variety || product.name;
  const maxChars = Math.max(7, Math.floor(w / 6.2));
  const lines = wrap(title, maxChars);
  const longest = Math.max(...lines.map((l) => l.length), 1);
  const fontSize = Math.max(8, Math.min(13, (w - 8) / (longest * 0.52)));
  const producer = String(product.producer || '').replace(/^(Vinařství|Vinný sklep|Cantina|Tenuta|Sklep)\s+/i, '');
  const prodSize = Math.max(5.2, Math.min(7, (w - 8) / (Math.max(producer.length, 1) * 0.55)));
  const vintage = product.vintage ? String(product.vintage) : product.quality || '';
  const titleY = y + h / 2 - ((lines.length - 1) * fontSize * 1.1) / 2 + 2;

  const liquid = style.liquid
    ? `<clipPath id="${id}c"><path d="${shape.body}"/></clipPath>
       <rect clip-path="url(#${id}c)" x="0" y="${shape.shoulderY - 10}" width="200" height="${510 - shape.shoulderY}" fill="url(#${id}l)"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 530" role="img" aria-label="${esc(product.name)}">
  <defs>
    <linearGradient id="${id}g" x1="0" x2="1">
      <stop offset="0" stop-color="${style.glass[0]}"/>
      <stop offset="0.38" stop-color="${style.glass[1]}"/>
      <stop offset="0.62" stop-color="${style.glass[0]}"/>
      <stop offset="1" stop-color="${style.glass[0]}" stop-opacity="0.92"/>
    </linearGradient>
    ${style.liquid ? `<linearGradient id="${id}l" x1="0" x2="1"><stop offset="0" stop-color="${style.liquid[0]}"/><stop offset="0.45" stop-color="${style.liquid[1]}"/><stop offset="1" stop-color="${style.liquid[0]}"/></linearGradient>` : ''}
    <radialGradient id="${id}s" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#000" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#000" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <ellipse cx="100" cy="503" rx="62" ry="9" fill="url(#${id}s)"/>
  <path d="${shape.body}" fill="url(#${id}g)"/>
  ${liquid}
  ${style.liquid ? `<path d="${shape.body}" fill="none" stroke="#b9b6a8" stroke-width="1.2" opacity="0.7"/>` : ''}
  <path d="${shape.capsule}" fill="${style.capsule}"/>
  <path d="${shape.capsule}" fill="#fff" opacity="0.12" transform="translate(4 0) scale(0.96 1)"/>
  <path d="${shape.highlight}" fill="#fff" opacity="${style.liquid ? 0.45 : 0.16}"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#f6f2e7"/>
  <rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}" rx="1" fill="none" stroke="${accent}" stroke-width="0.8"/>
  <rect x="${x}" y="${y + h - 18}" width="${w}" height="18" fill="${accent}"/>
  <text x="${cx}" y="${y + 17}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="${prodSize.toFixed(1)}" letter-spacing="0.4" fill="#5e5a4f">${esc(producer)}</text>
  ${lines
    .map(
      (line, i) =>
        `<text x="${cx}" y="${(titleY + i * fontSize * 1.1).toFixed(1)}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="${fontSize.toFixed(1)}" font-style="italic" fill="#1d2420">${esc(line)}</text>`,
    )
    .join('\n  ')}
  <text x="${cx}" y="${y + h - 5.5}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="9" letter-spacing="1" fill="#f6f2e7">${esc(vintage)}</text>
</svg>`;
}

module.exports = { svg };
