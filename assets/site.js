/* Menu, language links, route diagram, cold chain filters and the inquiry form. */
(function(){
  var d = document, $ = function(id){ return d.getElementById(id); }, all = function(s, r){ return [].slice.call((r || d).querySelectorAll(s)); };
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  d.documentElement.classList.add('js');

  /* ----- opening animation: once per visit, about 1.5 seconds ----- */
  var intro = $('intro'), seen = true;
  try { seen = sessionStorage.getItem('intro') === '1'; sessionStorage.setItem('intro', '1'); } catch (e) {}
  if (intro && !seen && !calm && !location.hash){
    all('.seg', intro).forEach(function(p, i){ p.style.setProperty('--i', i); });
    intro.hidden = false;
    var close = function(){ intro.classList.add('done'); setTimeout(function(){ intro.remove(); }, 600); };
    var timer = setTimeout(close, 1500);
    ['click', 'keydown', 'wheel', 'touchstart'].forEach(function(n){ addEventListener(n, function(){ clearTimeout(timer); close(); }, {once: true, passive: true}); });
  } else if (intro) intro.remove();

  /* ----- menu ----- */
  var burger = $('burger'), nav = $('nav');
  function menu(open){ nav.classList.toggle('open', open); burger.setAttribute('aria-expanded', open); }
  burger.addEventListener('click', function(){ menu(!nav.classList.contains('open')); });
  nav.addEventListener('click', function(e){ if (e.target.closest('a')) menu(false); });
  d.addEventListener('keydown', function(e){ if (e.key === 'Escape' && nav.classList.contains('open')){ menu(false); burger.focus(); } });
  d.addEventListener('click', function(e){ if (!e.target.closest('#header')) menu(false); });

  /* ----- active section: marks the menu link and keeps the section when the language changes ----- */
  var secs = all('main > section[id]'), langs = all('.lang'), active = null;
  langs.forEach(function(a){ a.dataset.base = a.getAttribute('href'); });
  function mark(){
    var y = innerHeight * .35, cur = secs[0];
    secs.forEach(function(s){ if (s.getBoundingClientRect().top <= y) cur = s; });
    if (secs.length > 1 && scrollY > 0 && innerHeight + scrollY >= d.documentElement.scrollHeight - 4) cur = secs[secs.length - 1];
    if (cur === active) return; active = cur;
    all('a', nav).forEach(function(a){ var on = secs.length > 1 && a.hash === '#' + cur.id; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
    langs.forEach(function(a){ a.href = a.dataset.base + (cur.id === 'top' ? '' : '#' + cur.id); });
  }
  addEventListener('scroll', mark, {passive: true}); mark();

  /* ----- reveal on scroll ----- */
  var movers = all('.rv, .stages');
  if ('IntersectionObserver' in window && !calm){
    var io = new IntersectionObserver(function(es){ es.forEach(function(e){ if (e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } }); }, {rootMargin: '0px 0px -8% 0px'});
    movers.forEach(function(m){ io.observe(m); });
  } else movers.forEach(function(m){ m.classList.add('in'); });

  if (!$('mapData')) return;
  var data = JSON.parse($('mapData').textContent), ui = JSON.parse($('ui').textContent), loc = {}, lane = {};
  data.locations.forEach(function(l){ loc[l.id] = l; }); data.lanes.forEach(function(l){ lane[l.id] = l; });

  /* ----- scroll route: a plane follows the path going down, a ship going up ----- */
  (function(){
  var route = document.getElementById('route'), base = route.querySelector('.base'), trail = route.querySelector('.trail'), craft = document.getElementById('craft');
  var pts = [], total = 0, cur = 0, target = 0, dir = 1, lastY = window.scrollY, raf = 0, builtW = 0, builtH = 0;
  function buildRoute(){
    var w = document.documentElement.clientWidth, docH = document.querySelector('footer').offsetTop;
    if (w === builtW && docH === builtH) return;
    builtW = w; builtH = docH;
    route.setAttribute('viewBox', '0 0 ' + w + ' ' + docH);
    route.style.height = docH + 'px';
    var g = Math.max(20, (w - 1160) / 2 + 24), xl = Math.max(14, g / 2), xr = w - xl;
    craft.classList.toggle('sm', g < 70);
    var secs = [].slice.call(document.querySelectorAll('main > *'));
    var x = xr, d = 'M' + x + ' 100';
    for (var i = 0; i < secs.length - 1; i++){
      var c = secs[i].offsetTop + secs[i].offsetHeight - 30, nx = x === xr ? xl : xr;
      d += 'L' + x + ' ' + (c - 44) + 'C' + x + ' ' + c + ' ' + nx + ' ' + c + ' ' + nx + ' ' + (c + 44);
      x = nx;
    }
    d += 'L' + x + ' ' + (docH - 50);
    base.setAttribute('d', d); trail.setAttribute('d', d);
    total = base.getTotalLength();
    var n = Math.ceil(total / 6); pts = [];
    for (var j = 0; j <= n; j++){ var p = base.getPointAtLength(total * j / n); pts.push([p.x, p.y]); }
    trail.style.strokeDasharray = total;
    target = targetIdx(); cur = target; place();
  }
  function targetIdx(){
    var vh = window.innerHeight, max = document.documentElement.scrollHeight - vh;
    var p = max > 0 ? Math.min(1, window.scrollY / max) : 0, ty = window.scrollY + vh * (.28 + .44 * p);
    var lo = 0, hi = pts.length - 1;
    while (lo < hi){ var mid = (lo + hi) >> 1; if (pts[mid][1] < ty) lo = mid + 1; else hi = mid; }
    return lo;
  }
  function place(){
    if (!pts.length) return;
    var last = pts.length - 1, i = Math.max(0, Math.min(last, Math.round(cur)));
    var a = pts[Math.max(0, i - 3)], b = pts[Math.min(last, i + 3)], p = pts[i];
    var ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + 90 + (dir < 0 ? 180 : 0);
    craft.style.transform = 'translate(' + p[0].toFixed(1) + 'px,' + p[1].toFixed(1) + 'px) rotate(' + ang.toFixed(1) + 'deg)';
    trail.style.strokeDashoffset = (total * (1 - i / last)).toFixed(1);
  }
  function frame(){
    raf = 0;
    var diff = target - cur;
    if (calm || Math.abs(diff) < .6) cur = target; else cur += diff * .13;
    place();
    if (cur !== target) raf = requestAnimationFrame(frame);
  }
  window.addEventListener('scroll', function(){
    var y = window.scrollY;
    if (Math.abs(y - lastY) > 2){ dir = y > lastY ? 1 : -1; craft.classList.toggle('up', dir < 0); lastY = y; }
    target = targetIdx();
    if (!raf) raf = requestAnimationFrame(frame);
  }, {passive:true});
  buildRoute();
  window.addEventListener('load', buildRoute);
  window.addEventListener('resize', buildRoute);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(buildRoute);
  if ('ResizeObserver' in window) new ResizeObserver(buildRoute).observe(document.querySelector('main'));
  })();

  /* ----- cold chain filters ----- */
  var cType = $('c-type'), cProv = $('c-prov'), cLane = $('c-lane'), noneText = $('coldNone').dataset.text;
  $('coldFilters').hidden = false;
  function filterCold(){
    var n = 0;
    all('.cold-row').forEach(function(r){
      var ok = (!cType.value || r.dataset.id === cType.value) && (!cProv.value || r.dataset.providers.split('|').indexOf(cProv.value) >= 0) && (!cLane || !cLane.value || r.dataset.lanes.split('|').indexOf(cLane.value) >= 0);
      r.hidden = !ok; if (ok){ n++; r.classList.add('in'); }
    });
    $('coldNone').textContent = n ? '' : noneText;
  }
  [cType, cProv, cLane].forEach(function(s){ if (s) s.addEventListener('change', filterCold); });

  /* ----- route diagram ----- */
  var NS = 'http://www.w3.org/2000/svg', map = $('map'), runs, pins = {}, picked = null, pickedLane = null;
  function el(tag, attrs, parent){ var e = d.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function track(a, b){                       /* straight, then 45 degrees, then straight */
    var dx = b.x - a.x, dy = b.y - a.y, m = Math.min(Math.abs(dx), Math.abs(dy)), sx = Math.sign(dx), sy = Math.sign(dy);
    var hx = (Math.abs(dx) - m) / 2 * sx, hy = (Math.abs(dy) - m) / 2 * sy;
    return 'M' + a.x + ' ' + a.y + 'l' + hx + ' ' + hy + 'l' + m * sx + ' ' + m * sy + 'L' + b.x + ' ' + b.y;
  }
  function legs(l, only){                     /* only: keep the legs that touch this city */
    var out = [], from = l.from, to = l.to, side = only && only !== l.via;
    if (side && from.indexOf(only) >= 0) from = [only]; else if (side && to.indexOf(only) >= 0) to = [only];
    if (l.via){ from.forEach(function(f){ out.push([f, l.via]); }); to.forEach(function(t){ out.push([l.via, t]); }); }
    else from.forEach(function(f){ to.forEach(function(t){ out.push([f, t]); }); });
    return out;
  }
  function on(l, id){ return l.via === id || l.from.indexOf(id) >= 0 || l.to.indexOf(id) >= 0; }
  function buildMap(){
    var s = el('svg', {viewBox: '0 0 1160 530', role: 'group', 'aria-label': ui.mapLabel}), net = el('g', {}, s), done = {};
    data.lanes.forEach(function(l){ legs(l).forEach(function(p){ var k = p.slice().sort().join(); if (!done[k]){ done[k] = 1; el('path', {'class': 'net', d: track(loc[p[0]], loc[p[1]])}, net); } }); });
    runs = el('g', {}, s);
    data.locations.forEach(function(l){
      var g = el('g', {'class': 'pin', transform: 'translate(' + l.x + ' ' + l.y + ')', tabindex: 0, role: 'button', 'aria-pressed': 'false', 'aria-label': l.name + ', ' + ui.kind[l.kind]}, s);
      el('rect', {x: -40, y: -40, width: 80, height: 90, fill: 'transparent'}, g);
      el('circle', {'class': 'ring', r: l.kind === 'hq' ? 34 : 28}, g);
      if (l.kind === 'hub' || l.kind === 'hq'){
        var k = l.kind === 'hq' ? 1.3 : 1, p = el('g', {transform: 'scale(' + k + ')'}, g);
        el('path', {'class': 'drop', d: 'M0 22C-6 12-17 4-17-6a17 17 0 0 1 34 0C17 4 6 12 0 22z'}, p);
        el('circle', {cy: -6, r: 11, fill: '#fff'}, p);
        for (var i = 0; i < 12; i++) el('path', {d: 'M0-4.500V-9', stroke: '#f15a24', 'stroke-width': 2.4, transform: 'translate(0 -6) rotate(' + i * 30 + ')'}, p);
      } else if (l.kind === 'destination'){ el('path', {'class': 'dia', d: 'M0-18L18 0 0 18-18 0z'}, g); el('circle', {'class': 'eye', r: 6}, g); }
      else el('circle', {'class': 'org', r: 11}, g);
      el('text', {y: l.kind === 'hq' ? 56 : 48}, g).textContent = l.city;
      g.addEventListener('click', function(){ pick(l.id); });
      g.addEventListener('keydown', function(e){ if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); pick(l.id); } });
      pins[l.id] = g;
    });
    map.appendChild(s); map.hidden = false;
  }
  try { buildMap(); all('.show-lane').forEach(function(b){ b.hidden = !legs(lane[b.closest('li').dataset.lane]).length; }); } catch (e) { map.hidden = true; map.textContent = ''; runs = null; }

  function names(ids){ return ids.map(function(i){ return loc[i].city; }).join(' / '); }
  function show(){
    var shown = data.lanes.filter(function(l){ return pickedLane ? l.id === pickedLane : !picked || on(l, picked); }), lit = {}, n = 0;
    all('#lanes li').forEach(function(li){ li.hidden = !shown.some(function(l){ return l.id === li.dataset.lane; }); });
    $('noLanes').hidden = shown.length > 0;
    $('lanesH').textContent = picked ? ui.lanesFor + ' ' + loc[picked].name : ui.lanesH;
    $('showAll').hidden = !picked && !pickedLane;
    all('.chip').forEach(function(c){ c.setAttribute('aria-pressed', c.dataset.loc === picked); });
    if (runs){
      runs.textContent = '';
      if (picked || pickedLane) shown.forEach(function(l){ legs(l, picked).forEach(function(p){ lit[p[0]] = lit[p[1]] = 1; el('path', {'class': 'run', pathLength: 1, d: track(loc[p[0]], loc[p[1]])}, runs); n++; }); });
      if (picked) lit[picked] = 1;
      Object.keys(pins).forEach(function(i){ pins[i].classList.toggle('lit', !!lit[i]); pins[i].setAttribute('aria-pressed', i === picked); });
      map.classList.toggle('active', !!picked || n > 0);
    }
    var text = '';
    if (pickedLane){ var l = lane[pickedLane]; text = [l.from, l.via ? [l.via] : [], l.to].filter(function(a){ return a.length; }).map(names).join(' → '); if (!n) text = l.title; }
    else if (picked){
      var only = shown.length === 1 && shown[0].via && picked !== shown[0].via ? shown[0] : null, side = function(ids){ return names(ids.indexOf(picked) >= 0 ? [picked] : ids); };
      text = only ? [side(only.from), loc[only.via].city, side(only.to)].join(' → ') : loc[picked].name;
    }
    $('selected').hidden = !text; $('selected').querySelector('span').textContent = text;
  }
  function pick(id){ pickedLane = null; picked = picked === id ? null : id; show(); }
  $('chips').addEventListener('click', function(e){ var c = e.target.closest('.chip'); if (c) pick(c.dataset.loc); });
  $('showAll').addEventListener('click', function(){ picked = pickedLane = null; show(); $('lanesH').tabIndex = -1; $('lanesH').focus(); });
  $('lanes').addEventListener('click', function(e){ var b = e.target.closest('.show-lane'); if (!b) return; picked = null; pickedLane = b.closest('li').dataset.lane; show(); map.scrollIntoView({block: 'center', behavior: calm ? 'auto' : 'smooth'}); });
  var plain = function(s){ return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  $('citySearch').parentNode.hidden = false;
  $('citySearch').addEventListener('input', function(){
    var q = plain(this.value.trim()), n = 0;
    all('.chip').forEach(function(c){ var l = loc[c.dataset.loc], ok = plain(l.alt).indexOf(q) >= 0; c.parentNode.hidden = !ok; if (ok) n++; });
    $('noCity').textContent = n ? '' : $('noCity').dataset.text;
  });

  /* ----- inquiry form ----- */
  var form = $('quoteForm'), key = newKey(), filled = {}, sending = false;
  function newKey(){ var a = new Uint8Array(16); crypto.getRandomValues(a); return [].map.call(a, function(b){ return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function setRoute(l){
    ['origin', 'destination'].forEach(function(n){ if (filled[n] && form[n].value === filled[n]) form[n].value = ''; filled[n] = ''; });
    var title = l ? l.title : '';
    form.route.value = title; $('chosenText').textContent = title; $('chosen').hidden = !title;
    var put = function(n, id){ if (id && !form[n].value){ form[n].value = filled[n] = loc[id].name; problem(n, ''); } };
    if (l){
      put('origin', l.from.indexOf(picked) >= 0 ? picked : l.via && l.from.length === 1 ? l.from[0] : '');
      put('destination', l.to.indexOf(picked) >= 0 ? picked : l.via && l.to.length === 1 ? l.to[0] : '');
    } else if (picked) put(loc[picked].kind === 'destination' ? 'destination' : 'origin', picked);
  }
  d.addEventListener('click', function(e){ var a = e.target.closest('.lane-quote'); if (!a) return; var li = a.closest('li'); setRoute(li ? lane[li.dataset.lane] : null); });
  $('clearRoute').addEventListener('click', function(){ var keep = picked; picked = null; setRoute(null); picked = keep; form.origin.focus(); });

  function problem(name, text){
    $('e-' + name).textContent = text;
    var f = form[name]; if (f.length && !f.tagName) f = f[0];
    if (f.type === 'radio') all('[name=temperature]').forEach(function(r){ if (text) r.setAttribute('aria-invalid', 'true'); else r.removeAttribute('aria-invalid'); });
    else if (text) f.setAttribute('aria-invalid', 'true'); else f.removeAttribute('aria-invalid');
    return f;
  }
  function values(){
    var o = {lang: ui.lang, key: key, requirements: []};
    new FormData(form).forEach(function(v, k){ if (k === 'requirements') o.requirements.push(v); else o[k] = v; });
    return o;
  }
  function check(v){
    var bad = [];
    if (v.origin.trim().length < 2) bad.push('origin');
    if (v.destination.trim().length < 2) bad.push('destination');
    if (!v.temperature) bad.push('temperature');
    if (v.temperature === 'other' && !v.temperatureOther.trim()) bad.push('temperatureOther');
    if (v.quantity.trim() && !(/^\d+([.,]\d+)?$/.test(v.quantity.trim()) && parseFloat(v.quantity.replace(',', '.')) > 0)) bad.push('quantity');
    if (!v.company.trim()) bad.push('company');
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.email.trim())) bad.push('email');
    return bad;
  }
  function showErrors(bad){
    var first = null;
    ['origin', 'destination', 'temperature', 'temperatureOther', 'quantity', 'company', 'email'].forEach(function(n){ var f = problem(n, bad.indexOf(n) >= 0 ? ui.errors[n] : ''); if (!first && bad.indexOf(n) >= 0) first = f; });
    $('formMsg').textContent = bad.length ? ui.failFix : '';
    if (first) first.focus();
  }
  function failed(text){ var m = $('formMsg'), a = d.createElement('a'); a.href = 'mailto:' + ui.mail; a.textContent = ui.mail; m.textContent = text + ' '; m.appendChild(a); }
  form.addEventListener('change', function(e){ if (e.target.name === 'temperature'){ $('tempOther').hidden = e.target.value !== 'other'; problem('temperature', ''); } });
  form.addEventListener('input', function(e){ if (e.target.getAttribute('aria-invalid') && e.target.name !== 'temperature') problem(e.target.name, ''); });
  form.addEventListener('submit', function(e){
    e.preventDefault();
    if (sending) return;
    var v = values(), bad = check(v); showErrors(bad);
    if (bad.length) return;
    if (ui.isStatic || location.protocol === 'file:'){ failed(ui.staticNote); return; }
    sending = true; $('sendBtn').disabled = true; $('sendBtn').textContent = ui.sending;
    fetch('../api/inquiries', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(v)}).then(function(r){
      if (r.ok){ form.reset(); $('tempOther').hidden = true; filled = {}; setRoute(null); form.origin.value = form.destination.value = ''; key = newKey(); form.hidden = true; $('sent').hidden = false; $('sent').focus(); return; }
      if (r.status === 422) return r.json().then(function(b){ showErrors(b.errors); });
      failed(r.status === 429 ? ui.failMany : ui.failSend);
    }).catch(function(){ failed(ui.failSend); }).then(function(){ sending = false; $('sendBtn').disabled = false; $('sendBtn').textContent = ui.send; });
  });
  $('another').addEventListener('click', function(){ $('sent').hidden = true; form.hidden = false; form.origin.focus(); });
})();
