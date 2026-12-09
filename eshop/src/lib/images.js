// Fotografie produktů: originál (až 4K) se uloží jako JPEG a k němu se vytvoří zmenšené verze WebP pro web.
// Šablony pak používají srcset, takže telefon stáhne malý soubor a detail se zoomem plné rozlišení.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const config = require('../config');

const SIZES = [360, 720, 1440];
const MASTER_MAX = { width: 2160, height: 3840 };

function stem(file) {
  return file.replace(/\.[a-z0-9]+$/i, '');
}

// Zpracuje nahraný soubor: vytvoří <název>.jpg (max. 2160×3840) a <název>-360/720/1440.webp.
async function storeProductImage(srcPath, baseName) {
  const base = String(baseName).replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
  const master = `${base}.jpg`;
  const input = sharp(srcPath, { failOn: 'none' }).rotate();
  await input
    .clone()
    .resize({ ...MASTER_MAX, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toFile(path.join(config.uploadsDir, master));
  for (const w of SIZES) {
    await input
      .clone()
      .resize({ width: w, withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .webp({ quality: w > 1000 ? 82 : 80, effort: 5 })
      .toFile(path.join(config.uploadsDir, `${base}-${w}.webp`));
  }
  return master;
}

function removeProductImage(file) {
  if (!file) return;
  const s = stem(file);
  for (const f of [file, ...SIZES.map((w) => `${s}-${w}.webp`)]) fs.rmSync(path.join(config.uploadsDir, f), { force: true });
}

// Zmenšené verze existují jen u fotek zpracovaných přes storeProductImage (starší nahrávky je nemají).
const variantCache = new Map();
function hasVariants(file) {
  if (!variantCache.has(file)) variantCache.set(file, fs.existsSync(path.join(config.uploadsDir, `${stem(file)}-720.webp`)));
  return variantCache.get(file);
}
function forget(file) {
  variantCache.delete(file);
}

module.exports = { SIZES, storeProductImage, removeProductImage, hasVariants, forget, stem };
