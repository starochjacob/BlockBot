// Připraví atmosférickou fotku pro web: npm run foto -- <soubor> <název> [šířky]
// Příklad: npm run foto -- ~/Fotky/sklep.jpg uvod
// Vytvoří public/img/foto/<název>-800.webp, -1600.webp a -2400.webp (nebo zadané šířky, např. 800,1600,2400,3840).
const path = require('node:path');
const fs = require('node:fs');
const sharp = require('sharp');

const [src, name, list] = process.argv.slice(2);
if (!src || !name || !/^[a-z0-9-]+$/.test(name)) {
  console.error('Použití: npm run foto -- <soubor> <název> [šířky oddělené čárkou]\nNázev: uvod, uvod-mobil, vernost nebo adresa kategorie (např. bila-vina).');
  process.exit(1);
}
const widths = (list || '800,1600,2400').split(',').map(Number).filter((w) => w > 0);
const dir = path.join(__dirname, '..', 'public', 'img', 'foto');

(async () => {
  fs.mkdirSync(dir, { recursive: true });
  const meta = await sharp(src).metadata();
  for (const f of fs.readdirSync(dir)) if (new RegExp(`^${name}-\\d+\\.webp$`).test(f)) fs.rmSync(path.join(dir, f));
  let use = widths.filter((w) => w <= meta.width);
  if (use.length < widths.length) {
    console.log(`Originál má ${meta.width} px na šířku, větší verze se nevytvoří.`);
    if (!use.length || use[use.length - 1] < meta.width) use = [...use, meta.width];
  }
  for (const w of use) {
    const out = path.join(dir, `${name}-${w}.webp`);
    await sharp(src).rotate().resize({ width: w }).webp({ quality: w >= 2400 ? 80 : 78, effort: 5 }).toFile(out);
    console.log(path.relative(process.cwd(), out));
  }
  console.log('Hotovo. Restartujte e-shop, aby načetl nové šířky.');
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
