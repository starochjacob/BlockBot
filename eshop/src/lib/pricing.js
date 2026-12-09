// Výpočet ceny objednávky. Stejná logika se použije v košíku, v pokladně
// i při posílání do POHODY – proto musí výsledek sedět i s výpočtem POHODY:
//  - sleva úrovně jde na řádky zboží jako procentní sleva (discountPercentage),
//  - body jsou samostatný záporný řádek,
//  - doprava a platba jsou samostatné řádky,
//  - celková částka se zaokrouhluje matematicky na celé koruny (math2one).
const settings = require('./settings');
const loyalty = require('./loyalty');

function shippingMethods() {
  return settings.get().shipping.methods.filter((m) => m.active);
}

function paymentMethods(shippingCode) {
  return settings
    .get()
    .payment.methods.filter((m) => m.active && (!shippingCode || !m.allowedShipping?.length || m.allowedShipping.includes(shippingCode)));
}

function findShipping(code) {
  return shippingMethods().find((m) => m.code === code) || null;
}

function findPayment(code, shippingCode) {
  return paymentMethods(shippingCode).find((m) => m.code === code) || null;
}

/**
 * @param {Array<{product: object, quantity: number}>} lines
 * @param {object} opts { user, shippingCode, paymentCode, pointsRequested }
 */
function calculate(lines, { user = null, shippingCode = null, paymentCode = null, pointsRequested = 0 } = {}) {
  const s = settings.get();
  const tier = s.loyalty.enabled && user ? loyalty.tierFor(user) : null;
  const discountPct = tier?.discountPct || 0;

  const items = lines.map(({ product, quantity }) => {
    const gross = product.price * quantity;
    const lineTotal = Math.round(gross * (1 - discountPct / 100));
    return {
      product,
      productId: product.id,
      code: product.code,
      name: product.name,
      quantity,
      unitPrice: product.price,
      vatRate: product.vat_rate,
      discountPct,
      gross,
      lineTotal,
    };
  });

  const itemsTotal = items.reduce((sum, i) => sum + i.gross, 0);
  const goodsAfterTier = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const tierDiscount = itemsTotal - goodsAfterTier;

  const maxPoints = loyalty.maxRedeemable(user, goodsAfterTier);
  const pointsUsed = Math.max(0, Math.min(Math.floor(Number(pointsRequested) || 0), maxPoints));
  const pointsDiscount = pointsUsed * s.loyalty.pointValue;

  const shipping = shippingCode ? findShipping(shippingCode) : null;
  const freeShipping = Boolean(shipping?.freeEligible && goodsAfterTier >= s.shipping.freeFrom);
  const shippingPrice = shipping ? (freeShipping ? 0 : shipping.price) : 0;

  const payment = paymentCode ? findPayment(paymentCode, shippingCode) : null;
  const paymentPrice = payment ? payment.price : 0;

  const subtotal = goodsAfterTier - pointsDiscount + shippingPrice + paymentPrice;
  const total = Math.round(subtotal / 100) * 100;
  const rounding = total - subtotal;

  const pointsEarned = user ? loyalty.pointsForPurchase(goodsAfterTier - pointsDiscount, tier) : 0;
  const pointsIfRegistered = loyalty.pointsForPurchase(goodsAfterTier - pointsDiscount, loyalty.tiers()[0]);

  return {
    items,
    quantity: items.reduce((sum, i) => sum + i.quantity, 0),
    itemsTotal,
    tier,
    discountPct,
    tierDiscount,
    goodsAfterTier,
    maxPoints,
    pointsUsed,
    pointsDiscount,
    shipping,
    shippingPrice,
    freeShipping,
    freeShippingFrom: s.shipping.freeFrom,
    remainingForFreeShipping: Math.max(0, s.shipping.freeFrom - goodsAfterTier),
    payment,
    paymentPrice,
    subtotal,
    rounding,
    total,
    pointsEarned,
    pointsIfRegistered,
  };
}

module.exports = { calculate, shippingMethods, paymentMethods, findShipping, findPayment };
