'use strict';
/* Builds the HTML pages. server.js calls it for each request. tools/build.js calls it to write dist/. */
const fs = require('node:fs');
const path = require('node:path');
const strings = require('./strings');

const LANGS = ['en', 'lv'];
const MARK = fs.readFileSync(path.join(__dirname, '..', 'assets', 'favicon.svg'), 'utf8').match(/<path[^>]*>/g).join('').replace(/<path d/g, () => '<path d');

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Keeps ranges such as 15–25°C on one line. */
const range = s => s.replace(/(\d)–(\d)/g, '$1\u2060–\u2060$2');
const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');

const ICON = {
  truck: '<path d="M2 7h12v10H2zM14 11h4l4 3v3h-8z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  modes: '<path d="M12 2v6M12 8l8 5-8 4-8-4zM4 13v3c0 3 4 5 8 6 4-1 8-3 8-6v-3"/>',
  store: '<path d="M3 21V9l9-6 9 6v12M7 21v-8h10v8M7 17h10"/>',
};
const icon = name => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[name] || ICON.store}</svg>`;
const logo = () => `<svg class="logo" viewBox="0 0 262 100" aria-hidden="true"><g class="mark">${MARK.replace(/<path /g, () => '<path class="seg" ')}</g><text class="w1" x="118" y="52" textLength="142" lengthAdjust="spacingAndGlyphs">CARGO</text><text class="w2" x="118" y="85" textLength="142" lengthAdjust="spacingAndGlyphs">SERVICES</text></svg>`;

/* Faint road, skyway and seaway lines. */
const schematic = cls => `<svg class="schematic ${cls}" viewBox="0 0 1200 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<path d="M-20 400H180L330 250H520L640 130H900L1010 240H1220"/><path d="M-20 90H240L330 180H470"/><path class="dash" d="M420 470H760L860 370H1220"/><path d="M700 540L820 420V300L940 180V-20"/>
<circle class="dash" cx="1010" cy="240" r="110"/><circle class="dash" cx="180" cy="400" r="80"/>
<circle cx="330" cy="250" r="9"/><circle cx="640" cy="130" r="9"/><circle cx="760" cy="470" r="7"/><circle cx="330" cy="180" r="7"/><circle cx="1010" cy="240" r="14"/><circle cx="1010" cy="240" r="5"/></svg>`;

/* The plane and ship that follow a path as the visitor scrolls. */
const ROUTE = `<svg id="route" aria-hidden="true"><path class="base"/><path class="trail"/></svg>
<div id="craft" aria-hidden="true">
  <svg class="plane" viewBox="0 0 40 40"><path d="M20 2.500c1.700 0 2.800 3 2.800 7.200v5.300L37 23.500v3.800l-14.200-4.200-.5 8.400 5.200 3.700v2.800L20 35.800 12.500 38v-2.800l5.200-3.700-.5-8.400L3 27.300v-3.800L17.200 15V9.700c0-4.200 1.100-7.200 2.800-7.200z" fill="#f05a28" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>
  <svg class="ship" viewBox="0 0 40 40"><path d="M20 1.500c5 5.500 7.500 10.500 7.500 15.500v17.500a4 4 0 01-4 4h-7a4 4 0 01-4-4V17c0-5 2.500-10 7.500-15.500z" fill="#231f20" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><rect x="15.200" y="15" width="9.600" height="4.600" rx="1" fill="#f05a28"/><rect x="15.200" y="20.800" width="9.600" height="4.600" rx="1" fill="#fff"/><rect x="15.200" y="26.600" width="9.600" height="4.600" rx="1" fill="#f05a28"/><rect x="16.500" y="33" width="7" height="2.600" rx="1" fill="#fff"/></svg>
</div>`;

function render(content, lang, opts) {
  opts = Object.assign({ preview: false, live: false, isStatic: false, baseUrl: 'https://siacargoservice.com', retentionDays: 180 }, opts);
  const t = strings[lang], other = lang === 'en' ? 'lv' : 'en';
  const list = name => (content[name] || []).filter(r => opts.preview || r.status[lang] === 'published');
  const T = r => r.text[lang] || {};
  const draft = r => (r.status[lang] === 'published' ? '' : ` <span class="draft">${esc(t.draft)}</span>`);
  const paras = s => String(s || '').split('\n').filter(Boolean);
  const place = r => `${T(r).city}, ${T(r).country}`;

  const locations = list('locations'), locById = Object.fromEntries(locations.map(l => [l.id, l]));
  const lanes = list('lanes'), offices = list('offices'), creds = list('credentials'), cold = list('coldchain');
  const head = offices.find(o => o.head), regional = offices.filter(o => !o.head);
  const mail = (head && head.email) || 'info@siacargoservice.com';
  const kindLabel = { hq: t.hq, hub: t.hub, destination: t.destination, origin: t.origin };

  const services = list('services').map(s => {
    const lines = paras(T(s).body);
    const modes = lines.length > 1 && lines.every(l => /^[^:]{2,20}: /.test(l));
    const body = modes
      ? `<dl class="modes">${lines.map(l => { const i = l.indexOf(': '); return `<div><dt>${esc(l.slice(0, i))}</dt><dd>${esc(l.slice(i + 2))}</dd></div>`; }).join('')}</dl>`
      : lines.map(l => `<p>${esc(l)}</p>`).join('');
    return `<article class="service rv">${icon(s.icon)}<h3>${esc(T(s).title)}${draft(s)}</h3>${body}</article>`;
  }).join('');

  const providers = [...new Set(cold.flatMap(c => c.providers || []))];
  const coldLanes = lanes.filter(l => cold.some(c => (c.lanes || []).includes(l.id)));
  const select = (id, label, options) => `<label for="${id}">${esc(label)}<select id="${id}"><option value="">${esc(t.all)}</option>${options.map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('')}</select></label>`;
  const coldHtml = cold.map(c => `<article class="cold-row rv" data-id="${esc(c.id)}" data-providers="${esc((c.providers || []).join('|'))}" data-lanes="${esc((c.lanes || []).join('|'))}">
<h3>${esc(T(c).title)}${draft(c)}</h3><p>${range(esc(T(c).body))}</p><p class="risk"><b>${esc(t.risk)}</b>${esc(T(c).risk)}</p></article>`).join('');

  const laneHtml = lanes.map(l => `<li data-lane="${esc(l.id)}"><p>${esc(T(l).title)}${draft(l)}</p><div class="lane-acts"><button type="button" class="link show-lane" hidden>${esc(t.showLane)}</button><a class="link lane-quote" href="#quote">${esc(t.quote)}</a></div></li>`).join('');
  const chips = locations.map(l => `<li><button type="button" class="chip ${esc(l.kind)}" data-loc="${esc(l.id)}" aria-pressed="false"><i aria-hidden="true"></i><span>${esc(place(l))}</span><small>${esc(kindLabel[l.kind])}</small></button></li>`).join('');
  const mapData = {
    locations: locations.map(l => ({ id: l.id, kind: l.kind, x: l.x, y: l.y, city: T(l).city, name: place(l), alt: LANGS.map(k => Object.values(l.text[k] || {}).join(' ')).join(' ') })),
    lanes: lanes.map(l => ({ id: l.id, title: T(l).title, from: l.from.filter(i => locById[i]), via: locById[l.via] ? l.via : '', to: l.to.filter(i => locById[i]) })),
  };
  const ui = { lang, isStatic: opts.isStatic, mail, lanesH: t.lanesH, lanesFor: t.lanesFor, mapLabel: t.mapLabel, sending: t.sending, send: t.send, errors: t.errors, failFix: t.failFix, failSend: t.failSend, failMany: t.failMany, staticNote: t.staticNote, kind: kindLabel };

  const logos = creds.filter(c => c.kind === 'logo'), statements = creds.filter(c => c.kind === 'statement');
  const credHtml = creds.length ? `<div class="creds rv">${statements.map(c => `<p>${esc(T(c).title)}${draft(c)}</p>`).join('')}${logos.length ? `<ul class="marks" aria-label="${esc(t.affiliations)}">${logos.map(c => `<li>${c.image ? `<img src="../assets/${esc(c.image)}" alt="${esc(T(c).title)}" height="64" loading="lazy">` : `<b>${esc(T(c).title)}</b>`}${draft(c)}</li>`).join('')}</ul>` : ''}</div>` : '';

  const star = '<span aria-hidden="true">*</span>';
  const field = (name, label, attrs, req) => `<div class="field"><label for="f-${name}">${esc(label)}${req ? star : ''}</label><input id="f-${name}" name="${name}" ${attrs || ''}${req ? ' required' : ''} aria-describedby="e-${name}"><p class="err" id="e-${name}"></p></div>`;
  const form = `<form id="quoteForm" method="post" action="../api/inquiries" novalidate>
<p class="note">${esc(t.required)}</p>
<div class="chosen" id="chosen" hidden><div><b>${esc(t.fRoute)}</b><span id="chosenText"></span></div><button type="button" class="link" id="clearRoute">${esc(t.clearRoute)}</button></div>
<input type="hidden" name="route"><div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
<div class="form-cols"><fieldset><legend>${esc(t.shipment)}</legend>
${field('origin', t.fOrigin, 'list="places" maxlength="120" autocomplete="off"', true)}
${field('destination', t.fDest, 'list="places" maxlength="120" autocomplete="off"', true)}
<datalist id="places">${locations.map(l => `<option value="${esc(place(l))}">`).join('')}</datalist>
<div class="field" role="radiogroup" aria-labelledby="l-temp" aria-describedby="e-temperature"><span class="lab" id="l-temp">${esc(t.fTemp)}${star}</span><div class="picks">${Object.entries(t.temps).map(([v, n], i) => `<label class="pick"><input type="radio" name="temperature" value="${v}"${i ? '' : ' id="f-temperature"'} required><span>${esc(n)}</span></label>`).join('')}</div><p class="err" id="e-temperature"></p></div>
<div id="tempOther" hidden>${field('temperatureOther', t.fTempOther, 'maxlength="60"', true)}</div>
<div class="field"><label for="f-mode">${esc(t.fMode)}</label><select id="f-mode" name="mode">${Object.entries(t.modes).reverse().map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('')}</select></div>
<div class="two">${field('quantity', t.fQty, 'inputmode="decimal" maxlength="12"')}<div class="field"><label for="f-unit">${esc(t.fUnit)}</label><select id="f-unit" name="unit">${Object.entries(t.units).map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('')}</select></div></div>
<div class="field"><label for="f-stability">${esc(t.fStability)}</label><textarea id="f-stability" name="stability" rows="3" maxlength="1500"></textarea></div>
</fieldset><fieldset><legend>${esc(t.handling)}</legend>
<div class="field" role="group" aria-labelledby="l-req"><span class="lab" id="l-req">${esc(t.fReq)}</span><div class="picks">${Object.entries(t.reqs).map(([v, n]) => `<label class="pick"><input type="checkbox" name="requirements" value="${v}"><span>${esc(n)}</span></label>`).join('')}</div></div>
${field('company', t.fCompany, 'maxlength="120" autocomplete="organization"', true)}
${field('email', t.fEmail, 'type="email" maxlength="200" autocomplete="email" inputmode="email"', true)}
<p class="note">${esc(t.privacyLine)} <a href="privacy.html">${esc(t.privacyLink)}</a>.</p>
<p class="form-msg" id="formMsg" role="alert"></p>
<button class="btn" type="submit" id="sendBtn">${esc(t.send)}</button>
</fieldset></div></form>
<div class="sent" id="sent" tabindex="-1" hidden><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/><path d="M15 25l6 6 13-14"/></svg><p>${esc(t.sent)}</p><button type="button" class="btn ghost" id="another">${esc(t.another)}</button></div>`;

  const tel = p => String(p).replace(/[^+\d]/g, '');
  const contactLinks = o => `${o.phone ? `<a href="tel:${esc(tel(o.phone))}">${esc(o.phone)}</a>` : ''}${o.email ? `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>` : ''}`;
  const officeHtml = regional.map(o => `<li class="rv"><h3>${esc(place(o))}${draft(o)}</h3>${o.addressConfirmed && o.address ? `<address>${esc(o.address)}</address>` : ''}${contactLinks(o)}</li>`).join('');

  const main = `<section class="hero" id="top">${schematic('on-dark')}
<div class="wrap hero-in"><div><h1><span class="tag">${esc(t.h1a)}</span><span class="vh"> — </span><span class="sub">${esc(t.h1b)}</span></h1>
<div class="cta"><a class="btn" href="#quote">${esc(t.quote)}</a><a class="btn ghost" href="#routes">${esc(t.findRoute)}</a></div></div>
<img class="framed" src="../assets/hero.webp" width="426" height="426" alt="${esc(t.heroAlt)}" fetchpriority="high"></div></section>
<section id="about"><div class="wrap split"><h2>${esc(t.aboutH)}</h2><div><p class="lead">${esc(t.aboutP)}</p>${credHtml}</div></div></section>
<section id="services" class="gray"><div class="wrap"><h2>${esc(t.servicesH)}</h2><div class="services">${services}</div>
<details class="abbr"><summary>${esc(t.abbrH)}</summary><dl>${t.abbr.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></details></div></section>
<section id="cold"><div class="wrap"><h2>${esc(t.coldH)}</h2>
<div class="filters" id="coldFilters" hidden>${select('c-type', t.packout, cold.map(c => [c.id, T(c).title]))}${select('c-prov', t.provider, providers.map(p => [p, p]))}${coldLanes.length ? select('c-lane', t.lane, coldLanes.map(l => [l.id, T(l).title])) : ''}</div>
<div id="coldList">${coldHtml}</div><p id="coldNone" role="status" class="none" data-text="${esc(t.noOptions)}"></p><p class="note">${esc(t.coldNote)}</p></div></section>
<section id="routes" class="gray"><div class="wrap"><h2>${esc(t.routesH)}</h2><p class="lead">${esc(t.routesP)}</p>
<div id="map" class="map" hidden></div>
<p class="selected" id="selected" aria-live="polite" hidden><b>${esc(t.selected)}</b><span></span></p>
<div class="route-cols"><div><label class="search" for="citySearch" hidden>${esc(t.search)}<input id="citySearch" type="search" autocomplete="off"></label><ul class="chips" id="chips">${chips}</ul><p id="noCity" class="none" role="status" data-text="${esc(t.noCity)}"></p></div>
<div><div class="lanes-head"><h3 id="lanesH">${esc(t.lanesH)}</h3><button type="button" class="link" id="showAll" hidden>${esc(t.showAll)}</button></div><ul class="lanes" id="lanes">${laneHtml}</ul><p id="noLanes" class="none" hidden>${esc(t.noLanes)} <a class="link lane-quote" href="#quote">${esc(t.quote)}</a></p></div></div></div></section>
<section id="control"><div class="wrap"><h2>${esc(t.chainH)}</h2><p class="lead">${esc(t.chainP)}</p>
<ol class="stages" id="stages">${t.stages.map(([a, b], i) => `<li style="--i:${i}"><h3>${esc(a)}</h3><p>${esc(b)}</p></li>`).join('')}</ol>
<p class="trap">${esc(t.chainNote)}</p><p class="note">${esc(t.bonded)}</p></div></section>
<section id="quote" class="gray"><div class="wrap"><h2>${esc(t.quote)}</h2>${form}</div></section>
<section id="contact" class="contact"><div class="wrap"><h2>${esc(t.contactH)}</h2>
${head ? `<div class="head-office"><div><p>${esc(t.head)}</p><h3>Cargo Services SIA</h3><p>${esc(place(head))}</p></div><div><address>${esc(head.address)}</address>${contactLinks(head)}</div></div>` : ''}<ul class="offices">${officeHtml}</ul></div></section>`;

  return shell({ t, lang, other, opts, page: '', title: t.title, description: t.description, main, intro: true,
    data: `<script type="application/json" id="mapData">${json(mapData)}</script><script type="application/json" id="ui">${json(ui)}</script>` });
}

function shell({ t, lang, other, opts, page, title, description, main, data, intro }) {
  const base = opts.baseUrl.replace(/\/$/, ''), home = page ? './' : '';
  const links = [['about', t.about], ['services', t.services], ['routes', t.routes], ['cold', t.cold], ['contact', t.contact]];
  const q = opts.preview ? '?preview=1' : '';
  const pick = l => `<a href="../${l}/${page}${q}" hreflang="${l}" lang="${l}" class="lang"${l === lang ? ' aria-current="true"' : ''}>${l.toUpperCase()}<span class="vh"> ${l === 'en' ? 'English' : 'Latviešu'}</span></a>`;
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${opts.live && !opts.preview ? '' : '<meta name="robots" content="noindex, nofollow">\n'}<link rel="canonical" href="${esc(base)}/${lang}/${page}">
<link rel="alternate" hreflang="en" href="${esc(base)}/en/${page}">
<link rel="alternate" hreflang="lv" href="${esc(base)}/lv/${page}">
<link rel="alternate" hreflang="x-default" href="${esc(base)}/en/${page}">
<meta name="theme-color" content="#4a4a4a">
<link rel="icon" href="../assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="../assets/site.css">
</head>
<body>
<a class="skip" href="#main">${esc(t.skip)}</a>
${intro ? `<div id="intro" hidden aria-hidden="true">${logo()}</div>` : ''}
${opts.preview ? `<p class="preview-bar">${esc(t.previewBar)}</p>` : ''}
<header id="header"><div class="wrap bar"><a class="brand" href="${home}#top" aria-label="${esc(t.home)}">${logo()}</a>
<button type="button" id="burger" aria-expanded="false" aria-controls="nav"><span>${esc(t.menu)}</span><i aria-hidden="true"></i></button>
<nav id="nav" aria-label="${esc(t.nav)}">${links.map(([id, n]) => `<a href="${home}#${id}">${esc(n)}</a>`).join('')}</nav>
<div class="langs" role="group" aria-label="${esc(t.langNav)}">${pick('lv')}<span aria-hidden="true">/</span>${pick('en')}</div></div></header>
${intro ? ROUTE : ''}
<main id="main">${main}</main>
<footer><div class="wrap foot"><p>© <span>${new Date().getFullYear()}</span> Cargo Services SIA. ${esc(t.rights)}</p>${opts.live ? '' : `<p>${esc(t.preview)}</p>`}<p><a href="privacy.html">${esc(t.privacyH)}</a><a href="#top">${esc(t.top)}</a></p></div></footer>
${data || ''}<script src="../assets/site.js" defer></script>
</body>
</html>
`;
}

function renderPrivacy(lang, opts) {
  opts = Object.assign({ preview: false, live: false, baseUrl: 'https://siacargoservice.com', retentionDays: 180 }, opts);
  const t = strings[lang];
  const main = `<section id="top" class="text-page"><div class="wrap"><h1>${esc(t.privacyH)}</h1>${opts.privacyApproved ? '' : `<p class="trap">${esc(t.privacyDraft)}</p>`}${t.privacy.map(([h, p]) => `<h2>${esc(h)}</h2><p>${esc(p.replace('{days}', opts.retentionDays))}</p>`).join('')}</div></section>`;
  return shell({ t, lang, other: lang === 'en' ? 'lv' : 'en', opts, page: 'privacy.html', title: `${t.privacyH} | Cargo Services SIA`, description: t.privacyH + '. Cargo Services SIA.', main });
}

module.exports = { render, renderPrivacy, LANGS, esc };
