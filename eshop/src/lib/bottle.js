// Zástupný obrázek (SVG) pro produkty bez vlastní fotografie: světlá silueta lahve
// ve tvaru podle typu vína. Na webu se nahradí fotkou nahranou v administraci.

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

// Tvar lahve podle typu vína
const SHAPE_OF = { red: 'bordeaux', white: 'flute', rose: 'burgundy', sparkling: 'sparkling' };

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Neutrální silueta lahve: zástupný obrázek, dokud v administraci nenahrajete fotografii.
function svg(product) {
  const shape = SHAPES[SHAPE_OF[product.wine_type]] || SHAPES.flute;
  const id = `b${Number(product.id) || 0}`;
  const { x, y, w, h } = shape.label;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 530" role="img" aria-label="${esc(product.name)} – fotografie se připravuje">
  <defs>
    <linearGradient id="${id}g" x1="0" x2="1">
      <stop offset="0" stop-color="#e4e2dc"/>
      <stop offset="0.35" stop-color="#f1efea"/>
      <stop offset="0.7" stop-color="#e2e0da"/>
      <stop offset="1" stop-color="#d9d7d0"/>
    </linearGradient>
    <radialGradient id="${id}s" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#000" stop-opacity="0.12"/>
      <stop offset="1" stop-color="#000" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <ellipse cx="100" cy="503" rx="60" ry="7" fill="url(#${id}s)"/>
  <path d="${shape.body}" fill="url(#${id}g)"/>
  <path d="${shape.capsule}" fill="#d6d3cb"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#f7f6f3"/>
  <rect x="${x + 4}" y="${y + 4}" width="${w - 8}" height="${h - 8}" fill="none" stroke="#dcd9d2" stroke-width="0.8"/>
  <text x="100" y="524" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" fill="#9a978f">Fotografie se připravuje</text>
</svg>`;
}

module.exports = { svg };
