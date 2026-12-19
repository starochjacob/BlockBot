// Výdělky kurýra – výpočet výdělku a zisku z tras. Data zůstávají jen v telefonu (localStorage).
'use strict';

var KLIC_TRASY = 'vydelky.trasy.v1';
var KLIC_NAST = 'vydelky.nastaveni.v1';

var VYCHOZI = {
  city: 210,        // základ za trasu Ostrava (City)
  region: 490,      // základ za trasu Region
  express: 230,     // základ za trasu Express
  zakaznik: 68,     // za jednoho zákazníka
  auto: 112,        // pronájem auta za trasu (Ostrava, Region i Express stejně)
  telefon: 15,      // pronájem telefonu za den
  box: 15,          // pronájem polyboxu za den
  posledni: 250,    // region v posledním kole
  bonus: 900,       // individuální bonus
  nadrozmer: 60,    // jedna nadrozměrná zásilka
  autoOn: true, telOn: true, boxOn: true
};

// ---------- data ----------
function nacti(klic, vychozi) {
  try { var v = JSON.parse(localStorage.getItem(klic)); return v == null ? vychozi : v; } catch (e) { return vychozi; }
}
var nast = Object.assign({}, VYCHOZI, nacti(KLIC_NAST, {}));
var trasy = nacti(KLIC_TRASY, []);
function ulozTrasy() { localStorage.setItem(KLIC_TRASY, JSON.stringify(trasy)); }
function ulozNast() { localStorage.setItem(KLIC_NAST, JSON.stringify(nast)); }

// sazby se ukládají ke každé trase, aby změna v nastavení nepřepsala historii
function snimekSazeb() {
  return { city: nast.city, region: nast.region, express: nast.express, zakaznik: nast.zakaznik, nadrozmer: nast.nadrozmer, auto: nast.autoOn ? nast.auto : 0,
    bonus: nast.bonus, telefon: nast.telOn ? nast.telefon : 0, box: nast.boxOn ? nast.box : 0, posledni: nast.posledni };
}

// ---------- výpočty ----------
function n(x) { x = Number(x); return isFinite(x) ? x : 0; }

function spocitej(t) {
  var s = t.s;
  var kolecka = t.typ === 'region' ? 2 : 1;
  var zaklad = t.typ === 'region' ? n(s.region) : t.typ === 'express' ? n(s.express != null ? s.express : nast.express) : n(s.city);
  var zak = n(t.zak) * n(s.zakaznik);
  var nadr = n(t.nadr) * n(s.nadrozmer != null ? s.nadrozmer : nast.nadrozmer);
  var peak = n(t.peak);
  var posl = t.typ === 'region' && t.posledni ? n(s.posledni) : 0;
  var dyska = n(t.dyska);
  var bonus = n(t.bonus);
  var prijem = zaklad + zak + nadr + peak + posl + bonus + dyska;
  var auto = n(s.auto); // auto se platí jednou za trasu, i u Regionu
  return { kolecka: kolecka, zaklad: zaklad, zak: zak, nadr: nadr, peak: peak, posl: posl, bonus: bonus, dyska: dyska, prijem: prijem, auto: auto, zisk: prijem - auto };
}

// náklady za den (telefon + box) – jen jednou za den, ve kterém byla aspoň jedna trasa
function denniNaklady(seznam) {
  var tel = 0, box = 0;
  seznam.forEach(function (t) { tel = Math.max(tel, n(t.s.telefon)); box = Math.max(box, n(t.s.box)); });
  return { tel: tel, box: box, celkem: tel + box };
}

function seskupDny(seznam) {
  var dny = {};
  seznam.forEach(function (t) { (dny[t.datum] = dny[t.datum] || []).push(t); });
  return dny;
}

function souhrn(seznam) {
  var o = { tras: seznam.length, city: 0, region: 0, express: 0, zakazniku: 0, zakladCity: 0, zakladRegion: 0, zakladExpress: 0, zak: 0, nadrPocet: 0, nadr: 0, peak: 0, peakPocet: 0, bonus: 0, bonusPocet: 0,
    posl: 0, poslPocet: 0, dyska: 0, prijem: 0, kolecka: 0, auto: 0, autoPocet: 0, tel: 0, box: 0, dnu: 0 };
  seznam.forEach(function (t) {
    var v = spocitej(t);
    if (t.typ === 'region') { o.region++; o.zakladRegion += v.zaklad; } else if (t.typ === 'express') { o.express++; o.zakladExpress += v.zaklad; } else { o.city++; o.zakladCity += v.zaklad; }
    o.zakazniku += n(t.zak); o.zak += v.zak; o.nadrPocet += n(t.nadr); o.nadr += v.nadr; o.peak += v.peak; if (v.peak) o.peakPocet++;
    o.bonus += v.bonus; if (v.bonus) o.bonusPocet++;
    o.posl += v.posl; if (v.posl) o.poslPocet++;
    o.dyska += v.dyska; o.prijem += v.prijem; o.kolecka += v.kolecka; o.auto += v.auto; if (v.auto) o.autoPocet++;
  });
  var dny = seskupDny(seznam);
  Object.keys(dny).forEach(function (d) { var dn = denniNaklady(dny[d]); o.tel += dn.tel; o.box += dn.box; o.dnu++; });
  o.naklady = o.auto + o.tel + o.box;
  o.zisk = o.prijem - o.naklady;
  return o;
}

// ---------- formátování ----------
function kc(x) { return Math.round(n(x)).toLocaleString('cs-CZ').replace(/ /g, ' ') + ' Kč'; }
function dnes() { var d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
function p2(x) { return (x < 10 ? '0' : '') + x; }
function datumCZ(iso) { var a = iso.split('-'); return Number(a[2]) + '.' + Number(a[1]) + '.' + a[0]; }
var DNY = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
var MESICE = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
function denTydne(iso) { var a = iso.split('-'); return DNY[new Date(a[0], a[1] - 1, a[2]).getDay()]; }
function mesicCZ(ym) { var a = ym.split('-'); return MESICE[Number(a[1]) - 1] + ' ' + a[0]; }
function sklon(x, a, b, c) { return x === 1 ? a : (x >= 2 && x <= 4 ? b : c); }
function tras(x) { return x + ' ' + sklon(x, 'trasa', 'trasy', 'tras'); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function nazevTypu(t) { return t.typ === 'region' ? 'Region' : t.typ === 'express' ? 'Express' : 'Ostrava'; }
function popisTrasy(t) {
  var c = [t.zak + ' zák.'];
  if (n(t.nadr)) c.push(t.nadr + '× nadrozměr');
  if (n(t.peak)) c.push('PEAK +' + t.peak);
  if (n(t.bonus)) c.push('bonus +' + t.bonus);
  if (t.typ === 'region' && t.posledni) c.push('poslední kolo');
  if (n(t.dyska)) c.push('dýško ' + t.dyska);
  if (t.pozn) c.push(t.pozn);
  return c.join(' · ');
}
function trasyMesice(ym) { return trasy.filter(function (t) { return t.datum.slice(0, 7) === ym; }); }
function posunMesic(ym, o) { var a = ym.split('-'); var d = new Date(a[0], a[1] - 1 + o, 1); return d.getFullYear() + '-' + p2(d.getMonth() + 1); }
function serad(seznam) { return seznam.slice().sort(function (a, b) { return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : b.vytvoreno - a.vytvoreno; }); }

// ---------- navigace ----------
var obsah = document.getElementById('obsah');
var stav = { tab: 'prehled', mesic: dnes().slice(0, 7), form: null, ulozena: null, detail: null };

function jdi(tab, extra) {
  stav.tab = tab; stav.ulozena = null; stav.detail = null;
  if (tab === 'pridat') stav.form = extra && extra.form ? extra.form : novyForm();
  Object.assign(stav, extra || {});
  vykresli();
  window.scrollTo(0, 0);
}
document.getElementById('lista').addEventListener('click', function (e) {
  var b = e.target.closest('button[data-tab]'); if (b) jdi(b.dataset.tab);
});

function vykresli() {
  document.querySelectorAll('#lista button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === stav.tab); });
  if (stav.tab === 'pridat') obsah.innerHTML = stav.ulozena ? vUlozena() : vForm();
  else if (stav.tab === 'historie') obsah.innerHTML = stav.detail ? vDetail() : vHistorie();
  else if (stav.tab === 'statistiky') obsah.innerHTML = vStatistiky();
  else if (stav.tab === 'nastaveni') obsah.innerHTML = vNastaveni();
  else obsah.innerHTML = vPrehled();
}

function toast(text) {
  var t = document.createElement('div'); t.className = 'toast'; t.textContent = text; document.body.appendChild(t);
  setTimeout(function () { t.style.opacity = 0; }, 1600); setTimeout(function () { t.remove(); }, 2000);
}

// ---------- obrazovky ----------
function vPrehled() {
  var d = dnes();
  var dnesni = trasy.filter(function (t) { return t.datum === d; });
  var sd = souhrn(dnesni);
  var sm = souhrn(trasyMesice(d.slice(0, 7)));
  var posledni = serad(trasy).slice(0, 5);
  var h = '<h1>Přehled</h1>' + vInstalace();
  h += '<div class="karta stred"><div class="label">Dnes · ' + denTydne(d) + ' ' + datumCZ(d) + '</div>' +
    '<div class="obri ' + (sd.zisk < 0 ? 'cerv' : 'zel') + ' num">' + kc(sd.zisk) + '</div>' +
    '<div class="dim">čistý zisk · ' + tras(sd.tras) + '</div>' +
    '<div class="mrizka" style="text-align:left">' +
    '<div><small>Výdělek</small><b class="num">' + kc(sd.prijem) + '</b></div>' +
    '<div><small>Náklady</small><b class="num cerv">' + (sd.naklady ? '−' : '') + kc(sd.naklady) + '</b></div>' +
    '<div><small>Zákazníci</small><b>' + sd.zakazniku + '</b></div>' +
    '<div><small>Kolečka</small><b>' + sd.kolecka + '</b></div></div></div>';
  h += '<div class="karta"><div class="label">Tento měsíc · ' + mesicCZ(d.slice(0, 7)) + '</div>' +
    '<div class="velke num ' + (sm.zisk < 0 ? 'cerv' : 'zel') + '" style="margin-top:6px">' + kc(sm.zisk) + '</div>' +
    '<div class="dim" style="font-size:15px">čistý zisk z ' + kc(sm.prijem) + ' výdělku</div>' +
    '<div class="mrizka">' +
    '<div><small>Trasy</small><b>' + sm.tras + '</b></div>' +
    '<div><small>Odpracované dny</small><b>' + sm.dnu + '</b></div>' +
    '<div><small>Zisk na den</small><b class="num">' + kc(sm.dnu ? sm.zisk / sm.dnu : 0) + '</b></div>' +
    '<div><small>Zisk na trasu</small><b class="num">' + kc(sm.tras ? sm.zisk / sm.tras : 0) + '</b></div></div></div>';
  h += '<button class="tlac" data-akce="pridat">Přidat trasu</button>';
  if (posledni.length) {
    h += '<div class="sekce">Poslední trasy</div><div class="den">' + posledni.map(radekTrasy).join('') + '</div>';
  }
  return h;
}

function radekTrasy(t) {
  var v = spocitej(t);
  return '<button class="trasa" data-trasa="' + t.id + '"><span class="stitek' + (t.typ === 'region' ? ' reg' : t.typ === 'express' ? ' exp' : '') + '">' + (t.typ === 'region' ? 'REG' : t.typ === 'express' ? 'EXP' : 'OVA') + '</span>' +
    '<span class="roste"><b>' + nazevTypu(t) + '</b> <span class="dim" style="font-size:14px">' + datumCZ(t.datum) + '</span><small>' + esc(popisTrasy(t)) + '</small></span>' +
    '<span class="vpravo"><b class="num">' + kc(v.prijem) + '</b><small class="num">po autě ' + kc(v.zisk) + '</small></span></button>';
}

function novyForm() {
  return { id: null, datum: dnes(), typ: 'city', zak: 0, nadr: 0, peak: 0, bonus: 0, posledni: false, dyska: '', pozn: '', s: snimekSazeb() };
}

function vForm() {
  var f = stav.form;
  var s = f.s;
  var h = '<h1>' + (f.id ? 'Upravit trasu' : 'Nová trasa') + '</h1><div class="karta">';
  h += '<div class="pole"><label for="f-datum">Datum</label><input type="date" id="f-datum" value="' + f.datum + '"></div>';
  h += '<div class="pole"><span class="lbl">Trasa</span><div class="segment" data-pole="typ">' +
    seg('city', f.typ, 'Ostrava<small>' + kc(s.city) + ' · 1 kolečko</small>') +
    seg('region', f.typ, 'Region<small>' + kc(s.region) + ' · 2 kolečka</small>') +
    seg('express', f.typ, 'Express<small>' + kc(s.express != null ? s.express : nast.express) + ' · 1 kolečko</small>') + '</div></div>';
  h += '<div class="pole"><label for="f-zak">Počet zákazníků</label><div class="stepper">' +
    '<button type="button" data-krok="-1" data-cil="f-zak" aria-label="Méně">−</button>' +
    '<input type="number" inputmode="numeric" min="0" id="f-zak" value="' + f.zak + '">' +
    '<button type="button" data-krok="1" data-cil="f-zak" aria-label="Více">+</button></div>' +
    '<div class="napoveda">' + kc(s.zakaznik) + ' za zákazníka</div></div>';
  h += '<div class="pole"><label for="f-nadr">Nadrozměrné zásilky</label><div class="stepper">' +
    '<button type="button" data-krok="-1" data-cil="f-nadr" aria-label="Méně">−</button>' +
    '<input type="number" inputmode="numeric" min="0" id="f-nadr" value="' + n(f.nadr) + '">' +
    '<button type="button" data-krok="1" data-cil="f-nadr" aria-label="Více">+</button></div>' +
    '<div class="napoveda">' + kc(s.nadrozmer != null ? s.nadrozmer : nast.nadrozmer) + ' za nadrozměr</div></div>';
  h += '<div class="pole"><span class="lbl">PEAK blok</span><div class="segment" data-pole="peak">' +
    seg('0', String(f.peak), 'Ne') + seg('150', String(f.peak), '+150', true) + seg('300', String(f.peak), '+300', true) + '</div></div>';
  var bonusSazba = n(s.bonus != null ? s.bonus : nast.bonus);
  h += '<div class="pole"><span class="lbl">Individuální bonus</span><div class="segment" data-pole="bonus">' +
    seg('0', n(f.bonus) ? 'x' : '0', 'Ne') + seg('ano', n(f.bonus) ? 'ano' : 'x', '+' + bonusSazba, true) + '</div></div>';
  var poslAno = f.typ === 'region' && f.posledni ? 'ano' : 'ne';
  h += '<div class="pole"><span class="lbl">Region v posledním kole (+' + s.posledni + ' Kč)</span><div class="segment" data-pole="posledni">' +
    seg('ne', poslAno, 'Ne') + seg('ano', poslAno, 'Ano', true) + '</div>' +
    (f.typ !== 'region' ? '<div class="napoveda">Platí jen pro Region – po zvolení „Ano“ se trasa přepne na Region.</div>' : '') + '</div>';
  h += '<div class="pole"><label for="f-dyska">Dýško (Kč)</label><input type="number" inputmode="numeric" min="0" id="f-dyska" placeholder="0" value="' + esc(f.dyska) + '"></div>';
  h += '<div class="pole" style="margin-bottom:0"><label for="f-pozn">Poznámka</label><input type="text" id="f-pozn" placeholder="nepovinné" value="' + esc(f.pozn) + '"></div>';
  h += '</div>';
  h += '<div class="nahled" id="nahled"></div>';
  h += '<div class="karta rozpis" id="f-rozpis"></div>';
  h += '<button class="tlac" data-akce="ulozit">' + (f.id ? 'Uložit změny' : 'Uložit trasu') + '</button>';
  if (f.id) h += '<button class="tlac sede" data-akce="zrusit">Zrušit</button>';
  setTimeout(obnovNahled, 0);
  return h;
}
function seg(hodnota, aktualni, text, zelene) {
  return '<button type="button" data-hodnota="' + hodnota + '" class="' + (hodnota === aktualni ? 'on' : '') + (zelene ? ' zelene' : '') + '">' + text + '</button>';
}

function nactiForm() {
  var f = stav.form;
  var el = function (id) { return document.getElementById(id); };
  if (el('f-datum')) f.datum = el('f-datum').value || dnes();
  if (el('f-zak')) f.zak = Math.max(0, Math.round(n(el('f-zak').value)));
  if (el('f-nadr')) f.nadr = Math.max(0, Math.round(n(el('f-nadr').value)));
  if (el('f-dyska')) f.dyska = el('f-dyska').value;
  if (el('f-pozn')) f.pozn = el('f-pozn').value.trim();
}

function rozpisHTML(t, sDnem) {
  var v = spocitej(t);
  var h = '<div class="r"><span>Základ – ' + nazevTypu(t) + '</span><span class="num">' + kc(v.zaklad) + '</span></div>' +
    '<div class="r"><span>Zákazníci<small>' + n(t.zak) + ' × ' + kc(t.s.zakaznik) + '</small></span><span class="num">' + kc(v.zak) + '</span></div>';
  if (v.nadr) h += '<div class="r"><span>Nadrozměrné zásilky<small>' + n(t.nadr) + ' × ' + kc(v.nadr / n(t.nadr)) + '</small></span><span class="num">' + kc(v.nadr) + '</span></div>';
  if (v.peak) h += '<div class="r"><span>PEAK blok</span><span class="num zel">+' + kc(v.peak) + '</span></div>';
  if (v.bonus) h += '<div class="r"><span>Individuální bonus</span><span class="num zel">+' + kc(v.bonus) + '</span></div>';
  if (v.posl) h += '<div class="r"><span>Region v posledním kole</span><span class="num zel">+' + kc(v.posl) + '</span></div>';
  if (v.dyska) h += '<div class="r"><span>Dýško</span><span class="num">' + kc(v.dyska) + '</span></div>';
  h += '<div class="r sum"><span>Výdělek za trasu</span><span class="num zel">' + kc(v.prijem) + '</span></div>';
  if (v.auto) h += '<div class="r"><span>Pronájem auta<small>za trasu</small></span><span class="num cerv">−' + kc(v.auto) + '</span></div>';
  h += '<div class="r sum"><span>Zisk po odečtení auta</span><span class="num ' + (v.zisk < 0 ? 'cerv' : '') + '">' + kc(v.zisk) + '</span></div>';
  if (sDnem) h += '<div class="napoveda">Telefon a polybox (' + kc(n(t.s.telefon) + n(t.s.box)) + ') se odečítají jednou za den – viz přehled dne.</div>';
  return h;
}

function obnovNahled() {
  if (stav.tab !== 'pridat' || stav.ulozena) return;
  nactiForm();
  var v = spocitej(stav.form);
  var nh = document.getElementById('nahled');
  if (nh) nh.innerHTML = '<div><small>Výdělek za trasu</small><b class="num">' + kc(v.prijem) + '</b></div><div style="text-align:right"><small>Po autě</small><b class="num">' + kc(v.zisk) + '</b></div>';
  var r = document.getElementById('f-rozpis'); if (r) r.innerHTML = rozpisHTML(stav.form, true);
}

function ulozForm() {
  nactiForm();
  var f = stav.form;
  var t = { id: f.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), datum: f.datum, typ: f.typ, zak: f.zak, nadr: f.nadr,
    peak: n(f.peak), bonus: n(f.bonus), posledni: f.typ === 'region' && !!f.posledni, dyska: Math.max(0, n(f.dyska)), pozn: f.pozn, s: f.s,
    vytvoreno: f.vytvoreno || Date.now() };
  var i = trasy.findIndex(function (x) { return x.id === t.id; });
  if (i >= 0) trasy[i] = t; else trasy.push(t);
  ulozTrasy();
  if (f.id) { toast('Změny uloženy'); stav.tab = 'historie'; stav.detail = t.id; vykresli(); return; }
  stav.ulozena = t.id; vykresli(); window.scrollTo(0, 0);
}

function vUlozena() {
  var t = trasy.find(function (x) { return x.id === stav.ulozena; });
  var v = spocitej(t);
  var dne = trasy.filter(function (x) { return x.datum === t.datum; });
  var sd = souhrn(dne);
  var h = '<h1>Trasa uložena</h1><div class="karta stred">' +
    '<div class="fajfka"><svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17 19 7.5"/></svg></div>' +
    '<div class="dim">' + nazevTypu(t) + ' · ' + datumCZ(t.datum) + ' · uloženo</div>' +
    '<div class="label" style="margin-top:14px">Výdělek za trasu</div><div class="obri zel num">' + kc(v.prijem) + '</div>' +
    '<div class="vnitrni"><div class="dim" style="font-size:15px">Celkem za ' + (t.datum === dnes() ? 'dnešek' : datumCZ(t.datum)) + '</div>' +
    '<div class="velke num">' + kc(sd.prijem) + '</div><div class="dim" style="font-size:15px">' + tras(sd.tras) +
    ' · čistý zisk <b class="' + (sd.zisk < 0 ? 'cerv' : 'zel') + '">' + kc(sd.zisk) + '</b></div></div></div>';
  h += '<div class="karta rozpis">' + rozpisHTML(t, true) + '</div>';
  h += '<button class="tlac" data-akce="pridat">Přidat další trasu</button>';
  h += '<button class="tlac sede" data-akce="prehled">Zobrazit přehled</button>';
  return h;
}

function vHistorie() {
  var ym = stav.mesic;
  var seznam = serad(trasyMesice(ym));
  var h = '<h1>Historie</h1>' + mesicNav(ym);
  if (!seznam.length) return h + '<div class="karta prazdno">V tomto měsíci nejsou žádné trasy.</div>';
  var sm = souhrn(seznam);
  h += '<div class="karta" style="display:flex;justify-content:space-between;align-items:center"><div><div class="label">Čistý zisk</div><div class="velke num ' + (sm.zisk < 0 ? 'cerv' : 'zel') + '">' + kc(sm.zisk) + '</div></div>' +
    '<div style="text-align:right" class="dim">' + tras(sm.tras) + '<br>' + sm.dnu + ' ' + sklon(sm.dnu, 'den', 'dny', 'dnů') + '</div></div>';
  var dny = seskupDny(seznam);
  Object.keys(dny).sort().reverse().forEach(function (d) {
    var sd = souhrn(dny[d]);
    h += '<div class="den"><div class="den-hlava"><div><b>' + denTydne(d) + ' ' + datumCZ(d) + '</b><small>' + tras(sd.tras) + ' · výdělek ' + kc(sd.prijem) + ' · náklady ' + kc(sd.naklady) + '</small></div>' +
      '<b class="num ' + (sd.zisk < 0 ? 'cerv' : 'zel') + '">' + kc(sd.zisk) + '</b></div>' + dny[d].map(radekTrasy).join('') + '</div>';
  });
  return h;
}

function mesicNav(ym) {
  return '<div class="mesic-nav"><button data-mesic="-1" aria-label="Předchozí měsíc">‹</button><b>' + mesicCZ(ym) + '</b>' +
    '<button data-mesic="1" aria-label="Další měsíc">›</button></div>';
}

function vDetail() {
  var t = trasy.find(function (x) { return x.id === stav.detail; });
  if (!t) { stav.detail = null; return vHistorie(); }
  var dne = trasy.filter(function (x) { return x.datum === t.datum; });
  var sd = souhrn(dne);
  var h = '<h1>' + nazevTypu(t) + '</h1><div class="dim" style="margin:-8px 2px 16px">' + denTydne(t.datum) + ' ' + datumCZ(t.datum) + (t.pozn ? ' · ' + esc(t.pozn) : '') + '</div>';
  h += '<div class="karta rozpis">' + rozpisHTML(t, false) + '</div>';
  h += '<div class="sekce">Celý den ' + datumCZ(t.datum) + '</div><div class="karta rozpis">' +
    '<div class="r"><span>Výdělek<small>' + tras(sd.tras) + '</small></span><span class="num">' + kc(sd.prijem) + '</span></div>' +
    (sd.auto ? '<div class="r"><span>Pronájem auta<small>' + sd.autoPocet + ' × ' + kc(sd.autoPocet ? sd.auto / sd.autoPocet : 0) + '</small></span><span class="num cerv">−' + kc(sd.auto) + '</span></div>' : '') +
    (sd.tel ? '<div class="r"><span>Pronájem telefonu</span><span class="num cerv">−' + kc(sd.tel) + '</span></div>' : '') +
    (sd.box ? '<div class="r"><span>Pronájem polyboxu</span><span class="num cerv">−' + kc(sd.box) + '</span></div>' : '') +
    '<div class="r sum"><span>Čistý zisk za den</span><span class="num ' + (sd.zisk < 0 ? 'cerv' : 'zel') + '">' + kc(sd.zisk) + '</span></div></div>';
  h += '<div class="dva"><button class="tlac male sede" data-akce="upravit">Upravit</button><button class="tlac male cervene" data-akce="smazat">Smazat</button></div>';
  h += '<button class="tlac sede male" data-akce="zpet">Zpět na historii</button>';
  return h;
}

function vStatistiky() {
  var ym = stav.mesic;
  var s = souhrn(trasyMesice(ym));
  var a = ym.split('-');
  var h = '<h1>Statistiky</h1>' + mesicNav(ym);
  h += '<div class="vypis"><div class="hlava"><b>' + a[1] + '/' + a[0] + '</b><b class="num">' + kc(s.prijem) + '</b></div>';
  h += pol('Objednávky Ostrava', s.city, s.city ? s.zakladCity / s.city : nast.city, s.zakladCity);
  h += pol('Objednávky Region', s.region, s.region ? s.zakladRegion / s.region : nast.region, s.zakladRegion);
  h += pol('Objednávky Express', s.express, s.express ? s.zakladExpress / s.express : nast.express, s.zakladExpress);
  h += pol('Doručené zásilky', s.zakazniku, s.zakazniku ? s.zak / s.zakazniku : nast.zakaznik, s.zak);
  h += pol('Nadměrné zásilky', s.nadrPocet, s.nadrPocet ? s.nadr / s.nadrPocet : nast.nadrozmer, s.nadr);
  h += pol('Region v posledním kole', s.poslPocet, s.poslPocet ? s.posl / s.poslPocet : nast.posledni, s.posl);
  h += '<div class="p plus"><span>Odměna za PEAK blok' + (s.peakPocet ? ' <span class="dim">(' + s.peakPocet + '×)</span>' : '') + '</span><span class="vpravo"><b class="num">' + kc(s.peak) + '</b></span></div>';
  h += '<div class="p plus"><span>Individuální bonus' + (s.bonusPocet ? ' <span class="dim">(' + s.bonusPocet + '×)</span>' : '') + '</span><span class="vpravo"><b class="num">' + kc(s.bonus) + '</b></span></div>';
  h += '<div class="p"><span>Spropitné</span><span class="vpravo"><b class="num">' + kc(s.dyska) + '</b></span></div>';
  h += '<div class="pruh modry"><span>CELKEM</span><span class="num">' + kc(s.prijem) + '</span></div>';
  h += pol('Pronájem vozidla', s.autoPocet, s.autoPocet ? s.auto / s.autoPocet : nast.auto, s.auto, true);
  h += pol('Pronájem telefonu', s.dnu, s.dnu ? s.tel / s.dnu : nast.telefon, s.tel, true, 'den');
  h += pol('Pronájem polyboxu', s.dnu, s.dnu ? s.box / s.dnu : nast.box, s.box, true, 'den');
  h += '<div class="pruh ' + (s.zisk < 0 ? 'cerveny' : 'zeleny') + '"><span>ČISTÝ ZISK</span><span class="num">' + kc(s.zisk) + '</span></div></div>';

  // graf zisku po dnech
  var pocetDnu = new Date(a[0], a[1], 0).getDate();
  var dny = seskupDny(trasyMesice(ym));
  var hodnoty = [];
  for (var d = 1; d <= pocetDnu; d++) { var k = ym + '-' + p2(d); hodnoty.push(dny[k] ? souhrn(dny[k]).zisk : 0); }
  var max = Math.max.apply(null, hodnoty.concat([1]));
  h += '<div class="karta" style="margin-top:14px"><div class="label">Zisk po dnech</div><div class="graf">' +
    hodnoty.map(function (v, i) { return '<div class="' + (v > 0 ? '' : 'zero') + '" style="height:' + Math.max(0, v) / max * 100 + '%" title="' + (i + 1) + '. ' + kc(v) + '"></div>'; }).join('') +
    '</div><div class="graf-osa"><span>1.</span><span>' + Math.ceil(pocetDnu / 2) + '.</span><span>' + pocetDnu + '.</span></div></div>';

  h += '<div class="karta"><div class="label">Průměry</div><div class="mrizka">' +
    '<div><small>Zisk na den</small><b class="num">' + kc(s.dnu ? s.zisk / s.dnu : 0) + '</b></div>' +
    '<div><small>Zisk na trasu</small><b class="num">' + kc(s.tras ? s.zisk / s.tras : 0) + '</b></div>' +
    '<div><small>Zákazníků na trasu</small><b>' + (s.tras ? (s.zakazniku / s.tras).toLocaleString('cs-CZ', { maximumFractionDigits: 1 }) : 0) + '</b></div>' +
    '<div><small>Dýško na trasu</small><b class="num">' + kc(s.tras ? s.dyska / s.tras : 0) + '</b></div>' +
    '<div><small>Náklady celkem</small><b class="num cerv">' + kc(s.naklady) + '</b></div>' +
    '<div><small>Nejlepší den</small><b class="num">' + kc(Math.max.apply(null, hodnoty.concat([0]))) + '</b></div></div></div>';
  return h;
}
function pol(nazev, pocet, sazba, celkem, minus, jednotka) {
  return '<div class="p' + (minus ? ' minus' : '') + '"><span>' + nazev + '</span><span class="vpravo"><small class="num">' + pocet + ' × ' + kc(sazba) + '</small>' +
    '<b class="num">' + (minus && celkem ? '−' : '') + kc(celkem) + '</b></span></div>';
}

function vNastaveni() {
  var h = '<h1>Nastavení</h1>';
  h += '<div class="sekce">Výdělek</div><div class="karta">' +
    sazba('city', 'Základ – Ostrava (City)', 'za trasu') + sazba('region', 'Základ – Region', 'za trasu') + sazba('express', 'Základ – Express', 'za trasu') +
    sazba('zakaznik', 'Zákazník', 'za jednoho') + sazba('nadrozmer', 'Nadrozměrná zásilka', 'za kus') + sazba('posledni', 'Region v posledním kole', 'příplatek') + sazba('bonus', 'Individuální bonus', 'za trasu') + '</div>';
  h += '<div class="sekce">Náklady</div><div class="karta">' +
    prep('autoOn', 'Pronajímám auto', kc(nast.auto) + ' za trasu · stejně u Ostravy, Regionu i Expressu') +
    prep('telOn', 'Pronajímám telefon', kc(nast.telefon) + ' za den') +
    prep('boxOn', 'Pronajímám polybox', kc(nast.box) + ' za den') + '</div>';
  h += '<div class="karta">' + sazba('auto', 'Auto', 'za trasu') + sazba('telefon', 'Telefon', 'za den') + sazba('box', 'Polybox', 'za den') + '</div>';
  h += '<div class="napoveda" style="margin:-4px 6px 0">Změna sazeb platí pro nově přidané trasy. Uložené trasy si drží sazby, se kterými byly zadány.</div>';
  h += '<div class="sekce">Sdílet s ostatními</div><div class="karta">' +
    '<div class="dim" style="font-size:15px">Pošli odkaz kamarádům. Každý si zadává vlastní trasy a vidí jen svoje data.</div>' +
    '<div style="font-weight:600;margin:10px 0 2px;word-break:break-all">' + esc(ADRESA) + '</div>' +
    '<button class="tlac male" data-akce="sdilet">Sdílet odkaz na aplikaci</button>' +
    '<button class="tlac male sede" data-akce="navod">Jak ji nainstalovat</button></div>';
  h += '<div class="sekce">Data</div><div class="karta">' +
    '<div class="dim" style="font-size:15px">Uloženo ' + tras(trasy.length) + ', jen v tomto telefonu. Zálohu si stáhni do souboru.</div>' +
    '<div class="dva" style="margin-top:6px"><button class="tlac male sede" data-akce="export">Stáhnout zálohu</button><button class="tlac male sede" data-akce="import">Nahrát zálohu</button></div>' +
    '<button class="tlac male cervene" data-akce="smazatVse">Smazat všechny trasy</button>' +
    '<button class="tlac male sede" data-akce="vychozi">Obnovit výchozí sazby</button></div>';
  return h;
}
function sazba(k, nazev, pozn) {
  return '<label class="sazba"><span>' + nazev + '<br><small class="dim" style="font-size:13px">' + pozn + '</small></span>' +
    '<input type="number" inputmode="numeric" min="0" data-sazba="' + k + '" value="' + nast[k] + '"></label>';
}
function prep(k, nazev, pozn) {
  return '<label class="prep"><span>' + nazev + '<small>' + pozn + '</small></span><input type="checkbox" class="switch" data-prep="' + k + '"' + (nast[k] ? ' checked' : '') + '></label>';
}

// ---------- události ----------
obsah.addEventListener('click', function (e) {
  var b;
  if ((b = e.target.closest('.segment button'))) {
    nactiForm();
    var pole = b.parentNode.dataset.pole, h = b.dataset.hodnota;
    if (pole === 'typ') { stav.form.typ = h; if (h !== 'region') stav.form.posledni = false; }
    else if (pole === 'peak') stav.form.peak = Number(h);
    else if (pole === 'bonus') stav.form.bonus = h === 'ano' ? n(stav.form.s.bonus != null ? stav.form.s.bonus : nast.bonus) : 0;
    else if (pole === 'posledni') { stav.form.posledni = h === 'ano'; if (h === 'ano') stav.form.typ = 'region'; }
    var y = window.scrollY; vykresli(); window.scrollTo(0, y); return;
  }
  if ((b = e.target.closest('[data-krok]'))) {
    var inp = document.getElementById(b.dataset.cil || 'f-zak');
    inp.value = Math.max(0, Math.round(n(inp.value)) + Number(b.dataset.krok));
    obnovNahled(); return;
  }
  if ((b = e.target.closest('[data-mesic]'))) { stav.mesic = posunMesic(stav.mesic, Number(b.dataset.mesic)); vykresli(); return; }
  if ((b = e.target.closest('[data-trasa]'))) { stav.tab = 'historie'; stav.detail = b.dataset.trasa; stav.mesic = trasy.find(function (t) { return t.id === b.dataset.trasa; }).datum.slice(0, 7); vykresli(); window.scrollTo(0, 0); return; }
  if (!(b = e.target.closest('[data-akce]'))) return;
  var akce = b.dataset.akce;
  if (akce === 'pridat') jdi('pridat');
  else if (akce === 'prehled') jdi('prehled');
  else if (akce === 'ulozit') ulozForm();
  else if (akce === 'zrusit') { stav.tab = 'historie'; stav.detail = stav.form.id; vykresli(); }
  else if (akce === 'zpet') { stav.detail = null; vykresli(); }
  else if (akce === 'upravit') {
    var t = trasy.find(function (x) { return x.id === stav.detail; });
    jdi('pridat', { form: Object.assign({}, t, { dyska: t.dyska ? String(t.dyska) : '', pozn: t.pozn || '' }) });
  }
  else if (akce === 'smazat') {
    if (confirm('Opravdu smazat tuto trasu?')) { trasy = trasy.filter(function (x) { return x.id !== stav.detail; }); ulozTrasy(); stav.detail = null; toast('Trasa smazána'); vykresli(); }
  }
  else if (akce === 'export') exportuj();
  else if (akce === 'import') document.getElementById('soubor').click();
  else if (akce === 'smazatVse') {
    if (trasy.length && confirm('Smazat všech ' + trasy.length + ' tras? Tohle nejde vrátit.')) { trasy = []; ulozTrasy(); toast('Vše smazáno'); vykresli(); }
  }
  else if (akce === 'sdilet') sdilej();
  else if (akce === 'navod') { localStorage.removeItem(KLIC_NAVOD); jdi('prehled'); }
  else if (akce === 'skrytNavod') { localStorage.setItem(KLIC_NAVOD, '1'); vykresli(); }
  else if (akce === 'instalovat') { if (instalPrompt) { instalPrompt.prompt(); instalPrompt = null; } }
  else if (akce === 'vychozi') {
    if (confirm('Vrátit sazby na výchozí hodnoty?')) { nast = Object.assign({}, VYCHOZI); ulozNast(); toast('Sazby obnoveny'); vykresli(); }
  }
});

obsah.addEventListener('input', function (e) {
  if (stav.tab === 'pridat') obnovNahled();
});
obsah.addEventListener('change', function (e) {
  var el = e.target;
  if (el.dataset.sazba) { nast[el.dataset.sazba] = Math.max(0, n(el.value)); ulozNast(); toast('Uloženo'); vykresli(); }
  else if (el.dataset.prep) { nast[el.dataset.prep] = el.checked; ulozNast(); vykresli(); }
});

function exportuj() {
  var data = JSON.stringify({ aplikace: 'vydelky', verze: 1, exportovano: new Date().toISOString(), nastaveni: nast, trasy: trasy }, null, 1);
  var blob = new Blob([data], { type: 'application/json' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'vydelky-zaloha-' + dnes() + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
}
document.getElementById('soubor').addEventListener('change', function (e) {
  var f = e.target.files[0]; if (!f) return;
  var r = new FileReader();
  r.onload = function () {
    try {
      var d = JSON.parse(r.result);
      if (!d || !Array.isArray(d.trasy)) throw new Error();
      var platne = d.trasy.filter(function (t) { return t && t.id && /^\d{4}-\d{2}-\d{2}$/.test(t.datum) && t.s; });
      var ids = {}; trasy.forEach(function (t) { ids[t.id] = true; });
      var nove = platne.filter(function (t) { return !ids[t.id]; });
      if (!confirm('Nahrát ' + nove.length + ' nových tras ze zálohy?' + (d.nastaveni ? ' Přepíšou se i sazby.' : ''))) return;
      trasy = trasy.concat(nove); ulozTrasy();
      if (d.nastaveni) { nast = Object.assign({}, VYCHOZI, d.nastaveni); ulozNast(); }
      toast('Záloha nahrána'); vykresli();
    } catch (err) { alert('Soubor se nepodařilo přečíst – není to záloha z této aplikace.'); }
  };
  r.readAsText(f);
  e.target.value = '';
});

// ---------- instalace a sdílení ----------
var KLIC_NAVOD = 'vydelky.navodSkryt';
var ADRESA = location.origin + location.pathname.replace(/index\.html$/, '');
var instalPrompt = null;
window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); instalPrompt = e; if (stav.tab === 'prehled') vykresli(); });
function jeNainstalovana() { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }

function vInstalace() {
  if (jeNainstalovana() || localStorage.getItem(KLIC_NAVOD)) return '';
  var ua = navigator.userAgent;
  var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var h = '<div class="karta"><div style="font-weight:700;font-size:18px;margin-bottom:6px">Přidej si appku na plochu</div>';
  if (ios) {
    var safari = !/CriOS|FxiOS|EdgiOS|GSA|Instagram|FBAN|FBAV/.test(ua);
    if (!safari) h += '<div class="dim" style="font-size:15px;margin-bottom:8px">Nejdřív tenhle odkaz otevři v <b>Safari</b> (v jiném prohlížeči to na iPhonu nejde).</div>';
    h += '<ol style="margin:0;padding-left:22px;font-size:15px;line-height:1.6">' +
      '<li>Dole klepni na <b>Sdílet</b> <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M12 3v13M7 8l5-5 5 5M5 12v8h14v-8"/></svg></li>' +
      '<li>Vyber <b>Přidat na plochu</b></li><li>Klepni na <b>Přidat</b></li></ol>';
  } else if (instalPrompt) {
    h += '<div class="dim" style="font-size:15px">Nainstaluj si ji jako normální aplikaci.</div><button class="tlac male" data-akce="instalovat">Nainstalovat</button>';
  } else {
    h += '<div class="dim" style="font-size:15px">V Chromu klepni na <b>⋮</b> vpravo nahoře a vyber <b>Přidat na plochu</b> (nebo <b>Nainstalovat aplikaci</b>).</div>';
  }
  h += '<div class="napoveda">Tvoje trasy se ukládají jen v tvém telefonu, nikdo jiný je nevidí.</div>' +
    '<button class="tlac male sede" data-akce="skrytNavod">Skrýt</button></div>';
  return h;
}

function sdilej() {
  var data = { title: 'Výdělky kurýra', text: 'Appka na počítání výdělku a zisku z tras:', url: ADRESA };
  if (navigator.share) { navigator.share(data).catch(function () {}); return; }
  if (navigator.clipboard) navigator.clipboard.writeText(ADRESA).then(function () { toast('Odkaz zkopírován'); }, function () { prompt('Zkopíruj odkaz:', ADRESA); });
  else prompt('Zkopíruj odkaz:', ADRESA);
}

vykresli();
if ('serviceWorker' in navigator) {
  // nová verze: po instalaci nového service workeru se stránka jednou sama obnoví
  var mělController = !!navigator.serviceWorker.controller, obnoveno = false;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!mělController || obnoveno) { mělController = true; return; }
    if (stav.tab === 'pridat' && !stav.ulozena) return; // nepřerušit rozepsanou trasu
    obnoveno = true; location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () {}); });
  }).catch(function () {});
}
