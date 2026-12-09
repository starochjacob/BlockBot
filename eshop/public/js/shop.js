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
