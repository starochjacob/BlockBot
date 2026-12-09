// Výpočet ceny objednávky. Stejná logika se použije v košíku, v pokladně
// i při posílání do POHODY – proto musí výsledek sedět i s výpočtem POHODY:
//  - sleva úrovně jde na řádky zboží jako procentní sleva (discountPercentage),
//  - body jsou samostatný záporný řádek,
//  - doprava a platba jsou samostatné řádky,
//  - celková částka se zaokrouhluje matematicky na celé koruny (math2one).
const settings = require('./settings');
const loyalty = require('./loyalty');
const coupons = require('./coupons');
const gateway = require('./comgate');

function shippingMethods() {
  return settings.get().shipping.methods.filter((m) => m.active);
}

function paymentMethods(shippingCode) {
  return settings
    .get()
    .payment.methods.filter((m) => m.active && (!m.gateway || gateway.configured()))
    .filter((m) => !shippingCode || !m.allowedShipping?.length || m.allowedShipping.includes(shippingCode));
}

function findShipping(code) {
  return shippingMethods().find((m) => m.code === code) || null;
}

function findPayment(code, shippingCode) {
  return paymentMethods(shippingCode).find((m) => m.code === code) || null;
}

/**
 * @param {Array<{product: object, quantity: number}>} lines
 * @param {object} opts { user, shippingCode, paymentCode, pointsRequested, couponCode, email }
 *
 * Pořadí slev: věrnostní úroveň + množstevní sleva (procenta na řádcích zboží),
 * pak slevový kód a body (samostatné záporné řádky), nakonec doprava a platba.
 */
function calculate(lines, { user = null, shippingCode = null, paymentCode = null, pointsRequested = 0, couponCode = '', email = '' } = {}) {
  const s = settings.get();
  const tier = s.loyalty.enabled && user ? loyalty.tierFor(user) : null;
  const tierPct = tier?.discountPct || 0;

  const quantity = lines.reduce((sum, l) => sum + l.quantity, 0);
  const cartonQty = Number(s.sales.cartonQty) || 0;
  const cartonActive = cartonQty > 0 && Number(s.sales.cartonDiscountPct) > 0;
  const cartonPct = cartonActive && quantity >= cartonQty ? Number(s.sales.cartonDiscountPct) : 0;
  const discountPct = Math.min(90, tierPct + cartonPct);

  const items = lines.map(({ product, quantity: q }) => {
    const gross = product.price * q;
    const lineTotal = Math.round(gross * (1 - discountPct / 100));
    return {
      product,
      productId: product.id,
      code: product.code,
      name: product.name,
      quantity: q,
      unitPrice: product.price,
      vatRate: product.vat_rate,
      discountPct,
      gross,
      lineTotal,
    };
  });

  const itemsTotal = items.reduce((sum, i) => sum + i.gross, 0);
  const goodsAfterTier = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const lineDiscount = itemsTotal - goodsAfterTier;
  // Rozdělení slevy na řádcích mezi věrnostní a množstevní (jen pro zobrazení a doklady).
  const tierDiscount = !cartonPct ? lineDiscount : !tierPct ? 0 : Math.round((lineDiscount * tierPct) / discountPct);
  const qtyDiscount = lineDiscount - tierDiscount;

  const couponResult = coupons.evaluate(couponCode, goodsAfterTier, { email });
  const couponDiscount = couponResult.error ? 0 : couponResult.discount;
  const goodsAfterCoupon = goodsAfterTier - couponDiscount;

  const maxPoints = loyalty.maxRedeemable(user, goodsAfterCoupon);
  const pointsUsed = Math.max(0, Math.min(Math.floor(Number(pointsRequested) || 0), maxPoints));
  const pointsDiscount = pointsUsed * s.loyalty.pointValue;

  const shipping = shippingCode ? findShipping(shippingCode) : null;
  const freeShipping = Boolean(shipping?.freeEligible && goodsAfterCoupon >= s.shipping.freeFrom);
  const shippingPrice = shipping ? (freeShipping ? 0 : shipping.price) : 0;

  const payment = paymentCode ? findPayment(paymentCode, shippingCode) : null;
  const paymentPrice = payment ? payment.price : 0;

  const subtotal = goodsAfterCoupon - pointsDiscount + shippingPrice + paymentPrice;
  const total = Math.round(subtotal / 100) * 100;
  const rounding = total - subtotal;

  const pointsEarned = user ? loyalty.pointsForPurchase(goodsAfterCoupon - pointsDiscount, tier) : 0;
  const pointsIfRegistered = loyalty.pointsForPurchase(goodsAfterCoupon - pointsDiscount, loyalty.tiers()[0]);

  return {
    items,
    quantity,
    itemsTotal,
    tier,
    tierPct,
    discountPct,
    tierDiscount,
    cartonQty: cartonActive ? cartonQty : 0,
    cartonPct,
    cartonOfferPct: cartonActive ? Number(s.sales.cartonDiscountPct) : 0,
    cartonMissing: cartonActive && !cartonPct ? cartonQty - quantity : 0,
    qtyDiscount,
    goodsAfterTier,
    coupon: couponResult.coupon && !couponResult.error ? couponResult.coupon : null,
    couponCode: couponResult.code || '',
    couponError: couponResult.error,
    couponDiscount,
    goodsAfterCoupon,
    maxPoints,
    pointsUsed,
    pointsDiscount,
    shipping,
    shippingPrice,
    freeShipping,
    freeShippingFrom: s.shipping.freeFrom,
    remainingForFreeShipping: Math.max(0, s.shipping.freeFrom - goodsAfterCoupon),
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
