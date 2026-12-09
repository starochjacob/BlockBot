// QR Platba (formát SPD 1.0 České bankovní asociace) – zákazník naskenuje v bankovní aplikaci.
const QRCode = require('qrcode');
const { toDecimal } = require('./money');

function spdString({ iban, amount, vs, message }) {
  const clean = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/\*/g, '')
      .toUpperCase()
      .slice(0, 60);
  const parts = ['SPD', '1.0', `ACC:${String(iban).replace(/\s/g, '').toUpperCase()}`, `AM:${toDecimal(amount)}`, 'CC:CZK'];
  if (vs) parts.push(`X-VS:${String(vs).replace(/\D/g, '').slice(0, 10)}`);
  if (message) parts.push(`MSG:${clean(message)}`);
  return parts.join('*');
}

function isValidIban(iban) {
  const s = String(iban || '').replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const rearranged = s.slice(4) + s.slice(0, 4);
  const numeric = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let remainder = 0;
  for (const ch of numeric) remainder = (remainder * 10 + Number(ch)) % 97;
  return remainder === 1;
}

async function svg(payment) {
  if (!isValidIban(payment.iban)) return null;
  return QRCode.toString(spdString(payment), { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#1d2420', light: '#ffffff' } });
}

async function png(payment) {
  if (!isValidIban(payment.iban)) return null;
  return QRCode.toBuffer(spdString(payment), { type: 'png', errorCorrectionLevel: 'M', margin: 2, width: 240 });
}

module.exports = { spdString, isValidIban, svg, png };
