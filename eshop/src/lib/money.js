// Peníze držíme v haléřích (celá čísla), aby nevznikaly chyby zaokrouhlení.

const nbsp = ' ';

function formatCzk(halere, { decimals = 'auto' } = {}) {
  const value = Number(halere || 0) / 100;
  const showDecimals = decimals === 'auto' ? Math.round(value * 100) % 100 !== 0 : Boolean(decimals);
  const s = value.toLocaleString('cs-CZ', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  return `${s.replace(/\s/g, nbsp)}${nbsp}Kč`;
}

// "1 234,50" / "1234.5" / "1 234 Kč" -> 123450
function parseCzk(input) {
  if (input === undefined || input === null) return null;
  const cleaned = String(input).replace(/kč/i, '').replace(/[\s ]/g, '').replace(',', '.');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

// Částka pro XML / QR: 1234.50
function toDecimal(halere) {
  const sign = halere < 0 ? '-' : '';
  const abs = Math.abs(Math.round(halere));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

// Rozpad DPH z ceny vč. DPH (výpočet „shora“ za celý doklad).
function vatFromGross(gross, rate) {
  if (!rate) return { base: gross, vat: 0 };
  const vat = Math.round((gross * rate) / (100 + rate));
  return { base: gross - vat, vat };
}

module.exports = { formatCzk, parseCzk, toDecimal, vatFromGross };
