// Drobná vylepšení stránek. Vše funguje i bez JavaScriptu (formuláře mají tlačítka).
(function () {
  'use strict';

  document.documentElement.classList.add('js');
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  // Filtry a řazení se odešlou hned po změně.
  $$('.js-hide').forEach(function (el) { el.hidden = true; });
  $$('form[data-autosubmit]').forEach(function (form) {
    form.addEventListener('change', function () { form.submit(); });
  });

  // Počet kusů v košíku – přepočet po změně.
  $$('[data-autosubmit-field]').forEach(function (input) {
    input.addEventListener('change', function () { input.form.submit(); });
  });

  // Zaškrtávátka, která ukazují další pole.
  $$('[data-toggle]').forEach(function (box) {
    var target = document.getElementById(box.getAttribute('data-toggle'));
    if (!target) return;
    var sync = function () { target.hidden = !box.checked; };
    box.addEventListener('change', sync);
    sync();
  });

  // Tisk faktury.
  $$('[data-print]').forEach(function (btn) { btn.addEventListener('click', function () { window.print(); }); });

  // Potvrzení nevratných akcí v administraci.
  $$('form[data-confirm]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (!window.confirm(form.getAttribute('data-confirm'))) e.preventDefault();
    });
  });
  $$('select[data-confirm-value]').forEach(function (select) {
    select.form.addEventListener('submit', function (e) {
      if (select.value === select.getAttribute('data-confirm-value') && !window.confirm(select.getAttribute('data-confirm'))) e.preventDefault();
    });
  });

  // Filtry v katalogu: na počítači otevřené, na mobilu sbalené pod tlačítkem.
  $$('details[data-desktop-open]').forEach(function (d) {
    if (window.matchMedia('(min-width: 1001px)').matches) d.open = true;
  });

  // Zvětšení fotografie lahve (plné rozlišení). Klepnutí přiblíží, druhé oddálí.
  $$('[data-zoom]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var box = document.createElement('div');
      box.className = 'zoom';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Fotografie v plném rozlišení');
      var img = document.createElement('img');
      img.alt = btn.querySelector('img') ? btn.querySelector('img').alt : '';
      img.src = btn.getAttribute('data-zoom');
      var close = document.createElement('button');
      close.type = 'button';
      close.className = 'close';
      close.setAttribute('aria-label', 'Zavřít');
      close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>';
      var tip = document.createElement('span');
      tip.className = 'tip';
      tip.textContent = 'Klepnutím přiblížíte detail etikety';
      box.appendChild(img);
      box.appendChild(close);
      box.appendChild(tip);
      document.body.appendChild(box);
      var prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      close.focus();
      function shut() {
        box.remove();
        document.body.style.overflow = prevOverflow;
        document.removeEventListener('keydown', onKey);
        btn.focus();
      }
      function onKey(e) { if (e.key === 'Escape') shut(); }
      document.addEventListener('keydown', onKey);
      close.addEventListener('click', function (e) { e.stopPropagation(); shut(); });
      img.addEventListener('click', function (e) {
        var r = img.getBoundingClientRect();
        var fx = (e.clientX - r.left) / r.width;
        var fy = (e.clientY - r.top) / r.height;
        var big = box.classList.toggle('big');
        tip.textContent = big ? 'Klepnutím oddálíte' : 'Klepnutím přiblížíte detail etikety';
        if (big) {
          var r2 = img.getBoundingClientRect();
          box.scrollLeft = fx * r2.width - box.clientWidth / 2;
          box.scrollTop = fy * r2.height - box.clientHeight / 2;
        }
      });
      box.addEventListener('click', function (e) { if (e.target === box && !box.classList.contains('big')) shut(); });
    });
  });

  // Mobilní menu.
  $$('[data-menu]').forEach(function (btn) {
    var nav = document.getElementById(btn.getAttribute('aria-controls'));
    if (!nav) return;
    btn.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });

  // Řazení na mobilu: výběr přejde na adresu.
  $$('select[data-nav]').forEach(function (select) {
    select.addEventListener('change', function () { window.location.href = select.value; });
  });

  // Tlačítka − / + u počtu kusů.
  $$('[data-step]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var input = btn.parentNode.querySelector('input[type="number"]');
      if (!input) return;
      var min = Number(input.min || 0);
      var max = Number(input.max || 99);
      var v = Math.max(min, Math.min(max, (Number(input.value) || 0) + Number(btn.getAttribute('data-step'))));
      if (String(v) === input.value) return;
      input.value = v;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });

  // Přidání do košíku bez přenačtení stránky + okno s potvrzením.
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function showAdded(data) {
    var old = document.querySelector('.added');
    if (old) old.remove();
    var overlay = el('div', 'added');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'added-title');
    var box = el('div', 'box');
    var head = el('p', 'head');
    head.id = 'added-title';
    head.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
    head.appendChild(document.createTextNode(data.type === 'warn' ? data.message : 'Přidáno do košíku'));
    box.appendChild(head);
    if (data.product) {
      var item = el('div', 'item');
      var img = el('img');
      img.src = data.product.image;
      img.alt = '';
      item.appendChild(img);
      var txt = el('div');
      txt.appendChild(el('b', null, data.product.name));
      txt.appendChild(el('span', 'muted small', (data.added || 1) + ' ks, ' + data.product.producer));
      item.appendChild(txt);
      item.appendChild(el('b', 'nowrap', data.product.price));
      box.appendChild(item);
    }
    var notes = [];
    if (data.cartonMissing > 0) notes.push('Přidejte ještě ' + data.cartonMissing + ' ' + (data.cartonMissing === 1 ? 'lahev' : data.cartonMissing < 5 ? 'lahve' : 'lahví') + ' a získáte slevu ' + data.cartonPct + ' % na celý nákup.');
    else if (data.cartonPct && data.cartonQty) notes.push('Máte ' + data.cartonQty + ' a více lahví, sleva ' + data.cartonPct + ' % se odečte v košíku.');
    if (data.freeShippingMissing) notes.push('Do dopravy zdarma zbývá ' + data.freeShippingMissing + '.');
    else notes.push('Máte dopravu zdarma.');
    box.appendChild(el('p', 'note', notes.join(' ')));
    var actions = el('div', 'actions');
    var back = el('button', 'btn btn-ghost', 'Pokračovat v nákupu');
    back.type = 'button';
    var go = el('a', 'btn btn-buy', 'Přejít do košíku');
    go.href = '/kosik';
    actions.appendChild(back);
    actions.appendChild(go);
    box.appendChild(actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    var prev = document.activeElement;
    go.focus();
    function shut() {
      overlay.remove();
      document.removeEventListener('keydown', onKey);
      if (prev && prev.focus) prev.focus();
    }
    function onKey(e) { if (e.key === 'Escape') shut(); }
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', shut);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) shut(); });
  }
  function updateHeader(data) {
    $$('[data-cart-count]').forEach(function (b) { b.textContent = data.cartCount; b.hidden = !data.cartCount; });
    $$('[data-cart-total]').forEach(function (b) { b.textContent = data.cartCount ? data.cartTotal : 'je prázdný'; });
  }
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.hasAttribute || !form.hasAttribute('data-add') || !window.fetch) return;
    e.preventDefault();
    var btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    fetch(form.action, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      credentials: 'same-origin',
      body: new URLSearchParams(new FormData(form)).toString(),
    })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (btn) btn.disabled = false;
        if (!data.ok) { window.alert(data.message); return; }
        if (window.location.pathname === '/kosik') { window.location.reload(); return; }
        updateHeader(data);
        showAdded(data);
      })
      .catch(function () { if (btn) btn.disabled = false; form.removeAttribute('data-add'); form.submit(); });
  });

  // Lišta „Do košíku“ dole na mobilu, když hlavní tlačítko odjede z obrazovky.
  var buybar = document.querySelector('[data-buybar]');
  var buyform = document.getElementById('buyform');
  if (buybar && buyform) {
    var ticking = false;
    var check = function () {
      ticking = false;
      buybar.classList.toggle('show', buyform.getBoundingClientRect().bottom < 0);
    };
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(check); }
    }, { passive: true });
    check();
  }

  // ---- Pokladna ----
  var checkout = document.getElementById('checkout');
  if (!checkout) return;
  var summary = document.getElementById('summary');
  var pointsInput = checkout.querySelector('input[name="points"]');
  var timer = null;

  function selected(name) {
    var el = checkout.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : '';
  }

  function updateShipping() {
    var ship = checkout.querySelector('input[name="shipping"]:checked');
    var code = ship ? ship.value : '';
    $$('[data-show-for="pickup"]', checkout).forEach(function (el) { el.hidden = !(ship && ship.getAttribute('data-needs-pickup') === '1'); });
    $$('[data-show-for="address"]', checkout).forEach(function (el) { el.hidden = !(ship && ship.getAttribute('data-needs-address') === '1'); });
    var firstAllowed = null;
    var currentStillAllowed = false;
    $$('[data-allowed-shipping]', checkout).forEach(function (label) {
      var list = label.getAttribute('data-allowed-shipping');
      var ok = !list || list.split(',').indexOf(code) !== -1;
      var input = label.querySelector('input');
      input.disabled = !ok;
      label.classList.toggle('disabled', !ok);
      if (ok && !firstAllowed) firstAllowed = input;
      if (ok && input.checked) currentStillAllowed = true;
      if (!ok) input.checked = false;
    });
    if (!currentStillAllowed && firstAllowed) firstAllowed.checked = true;
  }

  function refreshSummary() {
    if (!summary) return;
    var params = new URLSearchParams({ doprava: selected('shipping'), platba: selected('payment'), body: pointsInput ? pointsInput.value : '' });
    fetch(summary.getAttribute('data-endpoint') + '?' + params.toString(), { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { if (data) summary.innerHTML = data.html; })
      .catch(function () {});
  }

  checkout.addEventListener('change', function (e) {
    if (e.target.name === 'shipping') updateShipping();
    if (['shipping', 'payment', 'points'].indexOf(e.target.name) !== -1) refreshSummary();
  });
  if (pointsInput) {
    pointsInput.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(refreshSummary, 350);
    });
  }
  $$('[data-fill-points]', checkout).forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!pointsInput) return;
      pointsInput.value = btn.getAttribute('data-fill-points');
      refreshSummary();
    });
  });

  // Zásilkovna: výběr výdejního místa ve widgetu (načte se až po kliknutí).
  $$('[data-packeta]', checkout).forEach(function (btn) {
    var idInput = checkout.querySelector('input[name="pickup_point_id"]');
    var nameInput = checkout.querySelector('input[name="pickup_point"]');
    var chosen = checkout.querySelector('[data-packeta-chosen]');
    function open() {
      window.Packeta.Widget.pick(btn.getAttribute('data-packeta'), function (point) {
        if (!point) return;
        idInput.value = point.id;
        nameInput.value = point.formatedValue || point.name;
        chosen.textContent = nameInput.value;
        chosen.hidden = false;
        btn.textContent = 'Změnit výdejní místo';
        // livePickupPoint: jen výdejní místa s obsluhou, která ověří věk 18+ (víno nesmí do Z-BOXu)
      }, { country: 'cz,sk', language: 'cs', livePickupPoint: true });
    }
    btn.addEventListener('click', function () {
      if (window.Packeta) return open();
      var sc = document.createElement('script');
      sc.src = 'https://widget.packeta.com/v6/www/js/library.js';
      sc.onload = open;
      sc.onerror = function () { window.alert('Mapu výdejních míst se nepodařilo načíst. Zkuste to prosím znovu.'); };
      document.head.appendChild(sc);
    });
  });

  updateShipping();
})();
