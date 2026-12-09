// Drobná vylepšení stránek. Vše funguje i bez JavaScriptu (formuláře mají tlačítka).
(function () {
  'use strict';

  document.documentElement.classList.add('js');
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  // Filtry a řazení se odešlou hned po změně.
  $$('form[data-autosubmit]').forEach(function (form) {
    $$('.js-hide', form).forEach(function (el) { el.hidden = true; });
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

  updateShipping();
})();
