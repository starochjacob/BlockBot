// Validace formulářů (adresa, kontakt, IČO).

const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);

function isEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '')) && String(v).length <= 120;
}

function normalizePhone(v) {
  return str(v, 40).replace(/[^\d+ ]/g, '').replace(/\s+/g, ' ');
}

function isPhone(v) {
  const digits = String(v || '').replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

function normalizeZip(v) {
  const d = String(v || '').replace(/\D/g, '');
  return d.length === 5 ? `${d.slice(0, 3)} ${d.slice(3)}` : str(v, 15);
}

// Kontrolní součet IČO (mod 11).
function isIco(v) {
  const s = String(v || '').replace(/\s/g, '');
  if (!/^\d{8}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += Number(s[i]) * (8 - i);
  const mod = sum % 11;
  const check = mod === 0 ? 1 : mod === 1 ? 0 : 11 - mod;
  return check === Number(s[7]);
}

// Kontaktní a fakturační údaje (používá registrace, profil i pokladna).
function contact(body, { requireAddress = true, requirePhone = true } = {}) {
  const data = {
    email: str(body.email, 120).toLowerCase(),
    first_name: str(body.first_name, 60),
    last_name: str(body.last_name, 60),
    phone: normalizePhone(body.phone),
    company: str(body.company, 120),
    ico: str(body.ico, 12).replace(/\s/g, ''),
    dic: str(body.dic, 14).replace(/\s/g, '').toUpperCase(),
    street: str(body.street, 64),
    city: str(body.city, 45),
    zip: normalizeZip(body.zip),
    country: str(body.country || 'CZ', 2).toUpperCase() || 'CZ',
  };
  const errors = {};
  if (!isEmail(data.email)) errors.email = 'Zadejte platný e-mail, např. jana@seznam.cz.';
  if (!data.first_name) errors.first_name = 'Vyplňte jméno.';
  if (!data.last_name) errors.last_name = 'Vyplňte příjmení.';
  if (requirePhone && !isPhone(data.phone)) errors.phone = 'Zadejte telefon, na kterém vás zastihne dopravce.';
  if (data.phone && !isPhone(data.phone)) errors.phone = 'Telefon má mít 9 až 15 číslic.';
  if (requireAddress) {
    if (!data.street) errors.street = 'Vyplňte ulici a číslo popisné.';
    if (!data.city) errors.city = 'Vyplňte město.';
    if (!/^\d{3} \d{2}$/.test(data.zip)) errors.zip = 'PSČ má 5 číslic, např. 602 00.';
  }
  if (data.ico && !isIco(data.ico)) errors.ico = 'IČO nemá platný tvar (8 číslic s kontrolním součtem).';
  if (data.dic && !/^[A-Z]{2}\d{8,10}$/.test(data.dic)) errors.dic = 'DIČ zadejte ve tvaru CZ12345678.';
  if (!['CZ', 'SK'].includes(data.country)) errors.country = 'Doručujeme do Česka a na Slovensko.';
  return { data, errors };
}

function slugify(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

module.exports = { str, isEmail, isPhone, isIco, normalizePhone, normalizeZip, contact, slugify };
