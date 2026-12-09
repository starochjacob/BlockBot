// Číselné řady: RR + řada + pořadí (5 míst), např. 261100001.
// Čísla jsou čistě číselná, takže fungují i jako variabilní symbol a v POHODĚ.
const db = require('../db');
const settings = require('./settings');

function next(name, series, date = new Date()) {
  const year = date.getFullYear();
  return db.tx(() => {
    db.run(
      `INSERT INTO counters (name, year, value) VALUES (?, ?, 1)
       ON CONFLICT(name, year) DO UPDATE SET value = value + 1`,
      [name, year],
    );
    const { value } = db.get('SELECT value FROM counters WHERE name = ? AND year = ?', [name, year]);
    return `${String(year).slice(-2)}${String(series || '').replace(/\D/g, '')}${String(value).padStart(5, '0')}`;
  });
}

module.exports = {
  nextOrderNumber: () => next('order', settings.get().shop.orderSeries),
  nextInvoiceNumber: () => next('invoice', settings.get().shop.invoiceSeries),
};
