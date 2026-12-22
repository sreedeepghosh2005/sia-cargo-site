/* Admin page: login, inquiries, and the records shown on the website. */
(function(){
  var main = document.getElementById('main'), me = null, db = null, tab = 'inquiries', note = null;
  function h(tag, props){
    var e = document.createElement(tag), kids = [].slice.call(arguments, 2);
    Object.keys(props || {}).forEach(function(k){ if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), props[k]); else if (k === 'text') e.textContent = props[k]; else if (k in e && k !== 'list') e[k] = props[k]; else e.setAttribute(k, props[k]); });
    kids.forEach(function add(c){ if (Array.isArray(c)) c.forEach(add); else if (c != null && c !== false) e.append(c); });
    return e;
  }
  function api(method, url, body){
    return fetch('/api' + url, {method: method, headers: body ? {'Content-Type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined}).then(function(r){
      return r.json().then(function(j){ if (r.ok) return j; var e = new Error(j.error || 'Error ' + r.status); e.status = r.status; throw e; });
    });
  }
  function fail(box){ return function(e){ if (e.status === 401 && me){ me = null; login('Your session ended. Log in again.'); return; } box.className = 'msg bad'; box.textContent = e.message; box.scrollIntoView({block: 'center'}); }; }
  function draw(){ main.replaceChildren.apply(main, [].slice.call(arguments).flat(3).filter(Boolean)); document.getElementById('who').hidden = !me; document.getElementById('email').textContent = me ? me.email : ''; }
  function button(text, fn, cls){ return h('button', {type: 'button', className: cls || 'link', text: text, onclick: fn}); }

  function login(text){
    var box = h('p', {className: 'msg bad', role: 'alert', text: text || ''}), u = h('input', {type: 'email', autocomplete: 'username', required: true}), p = h('input', {type: 'password', autocomplete: 'current-password', required: true});
    draw(h('form', {className: 'card', onsubmit: function(e){ e.preventDefault(); api('POST', '/login', {email: u.value, password: p.value}).then(function(r){ me = r; start(); }).catch(fail(box)); }},
      h('h1', {text: 'Staff login'}), box, h('label', {}, 'Email', u), h('label', {}, 'Password', p), h('button', {className: 'btn', text: 'Log in'})));
  }
  function password(){
    var box = h('p', {className: 'msg bad', role: 'alert'}), f = ['current-password', 'new-password', 'new-password'].map(function(a){ return h('input', {type: 'password', autocomplete: a, required: true}); });
    draw(h('form', {className: 'card', onsubmit: function(e){ e.preventDefault(); if (f[1].value !== f[2].value){ fail(box)(new Error('The two new passwords are different.')); return; }
      api('POST', '/password', {current: f[0].value, next: f[1].value}).then(function(){ me.mustChangePassword = false; load('Your password is changed.'); }).catch(fail(box)); }},
      h('h1', {text: 'Set a new password'}), box, h('label', {}, 'Current password', f[0]), h('label', {}, 'New password, at least 12 characters', f[1]), h('label', {}, 'New password again', f[2]), h('button', {className: 'btn', text: 'Save password'}), me.mustChangePassword ? null : button('Cancel', function(){ list(); })));
  }
  function start(){ if (me.mustChangePassword) password(); else load(); }
  function load(text){ note = text; return api('GET', '/admin').then(function(r){ db = r; list(); }).catch(function(e){ me = e.status === 401 ? null : me; login(e.message); }); }

  function confirmDelete(acts, fn){ acts.replaceChildren(h('span', {text: 'Delete for good?'}), button('Yes, delete', fn), button('Keep', function(){ list(); })); }
  function tabs(){
    var n = {inquiries: 'Inquiries (' + db.inquiries.length + ')'}; Object.keys(db.schema).forEach(function(k){ n[k] = db.schema[k].label; });
    return h('div', {className: 'tabs'}, Object.keys(n).map(function(k){ return h('button', {type: 'button', text: n[k], 'aria-pressed': String(k === tab), onclick: function(){ tab = k; list(); }}); }));
  }
  function nameOf(k, r){ var t = r.text.en, u = r.text.lv; return t.title || u.title || [t.city || u.city, t.country || u.country].filter(Boolean).join(', ') || r.id; }
  function list(){
    var box = h('p', {className: 'msg', role: 'status', text: note || ''}); note = null;
    if (tab === 'inquiries') return draw(tabs(), box, h('p', {className: 'note', text: 'Each inquiry is deleted ' + db.retentionDays + ' days after it arrives.'}), h('br'), db.inquiries.length ? db.inquiries.map(inquiry(box)) : h('p', {text: 'No inquiries yet.'}));
    var s = db.schema[tab];
    draw(tabs(), box, h('div', {className: 'top'}, h('a', {className: 'link', href: '/en/?preview=1', target: '_blank', text: 'Preview the website with drafts'}), button('Add a record', function(){ edit(null); }, 'btn')),
      db.content[tab].map(function(r){
        var acts = h('div', {className: 'acts'}, button('Edit', function(){ edit(r); }), button('Delete', function(){ confirmDelete(acts, function(){ api('DELETE', '/admin/content/' + tab + '/' + r.id).then(function(){ return load('Deleted.'); }).catch(fail(box)); }); }));
        return h('div', {className: 'row'}, h('div', {}, h('h3', {text: nameOf(tab, r)}), r.note ? h('small', {text: r.note}) : null, r.owner ? h('small', {text: 'Owner: ' + r.owner}) : null,
          ['en', 'lv'].map(function(l){ return h('span', {className: 'st' + (r.status[l] === 'published' ? ' ok' : ''), text: l.toUpperCase() + ' ' + r.status[l]}); }),
          tab === 'offices' && !r.addressConfirmed ? h('span', {className: 'st', text: 'Address hidden'}) : null), acts);
      }));
  }
  function inquiry(box){ return function(r){
    var q = r.inquiry, rows = [['Email', q.email], ['Route', q.route], ['Temperature', q.temperature === 'other' ? q.temperatureOther : {'2-8': '2–8°C', '15-25': '15–25°C', tbc: 'To be confirmed'}[q.temperature]], ['Mode', q.mode], ['Volume', q.quantity && q.quantity + ' ' + q.unit], ['Requirements', q.requirements.join(', ')], ['Stability profile', q.stability]];
    var acts = h('div', {className: 'acts'}, r.delivery === 'sent' ? null : button('Send the email again', function(){ this.disabled = true; api('POST', '/admin/inquiries/' + r.id + '/retry').then(function(){ return load('The email is sent.'); }).catch(function(e){ load().then(function(){ fail(main.querySelector('.msg'))(e); }); }); }), button('Delete', function(){ confirmDelete(acts, function(){ api('DELETE', '/admin/inquiries/' + r.id).then(function(){ return load('Deleted.'); }).catch(fail(box)); }); }));
    return h('div', {className: 'row'}, h('div', {}, h('h3', {text: q.origin + ' → ' + q.destination}), h('small', {text: q.company + ', ' + new Date(r.createdAt).toLocaleString()}), h('span', {className: 'st ' + (r.delivery === 'sent' ? 'ok' : 'bad'), text: r.delivery === 'sent' ? 'Email sent' : 'Email not sent'}),
      h('dl', {className: 'q'}, rows.filter(function(x){ return x[1]; }).map(function(x){ return [h('dt', {text: x[0]}), h('dd', {text: x[1]})]; }))), acts);
  }; }

  function edit(r){
    var s = db.schema[tab], get = [], box = h('p', {className: 'msg bad', role: 'alert'});
    function input(f, v){ var e = f.type === 'area' ? h('textarea', {rows: 6, value: v || ''}) : h('input', {value: v == null ? '' : v, type: f.type === 'number' ? 'number' : 'text'}); if (f.type === 'number'){ e.min = f.min; e.max = f.max; } return e; }
    var cols = ['en', 'lv'].map(function(l){
      var st = h('select', {}, h('option', {value: 'draft', text: 'Draft, hidden'}), h('option', {value: 'published', text: 'Published'})); st.value = r ? r.status[l] : 'draft';
      get.push(function(o){ o.status[l] = st.value; });
      return h('fieldset', {}, h('legend', {text: l === 'en' ? 'English' : 'Latvian'}), s.text.map(function(f){ var e = input(f, r && r.text[l][f.key]); get.push(function(o){ o.text[l][f.key] = e.value; }); return h('label', {}, f.label, e); }), h('label', {}, 'Status', st));
    });
    var shared = s.fields.map(function(f){
      var v = r && r[f.key], e;
      if (f.type === 'flag'){ e = h('input', {type: 'checkbox', checked: !!v}); get.push(function(o){ o[f.key] = e.checked; }); return h('label', {className: 'flag'}, e, f.label); }
      if (f.type === 'choice' || f.type === 'ref'){
        e = h('select', {}, f.type === 'ref' ? h('option', {value: '', text: 'None'}) : null, f.options ? f.options.map(function(x){ return h('option', {value: x, text: x}); }) : db.content[f.from].map(function(x){ return h('option', {value: x.id, text: nameOf(f.from, x)}); }));
        e.value = v || (f.options ? f.options[0] : ''); get.push(function(o){ o[f.key] = e.value; }); return h('label', {}, f.label, e);
      }
      if (f.type === 'refs'){
        var cs = db.content[f.from].map(function(x){ return [x.id, h('input', {type: 'checkbox', checked: (v || []).indexOf(x.id) >= 0}), nameOf(f.from, x)]; });
        get.push(function(o){ o[f.key] = cs.filter(function(c){ return c[1].checked; }).map(function(c){ return c[0]; }); });
        return h('fieldset', {}, h('b', {text: f.label}), h('div', {className: 'checks'}, cs.map(function(c){ return h('label', {}, c[1], c[2]); })));
      }
      e = input(f, Array.isArray(v) ? v.join(', ') : v); get.push(function(o){ o[f.key] = e.value; }); return h('label', {}, f.label, e);
    });
    var owner = h('input', {value: r ? r.owner : ''}), memo = h('input', {value: r && r.note || ''});
    draw(h('form', {className: 'edit', onsubmit: function(e){
      e.preventDefault(); var o = {text: {en: {}, lv: {}}, status: {}, owner: owner.value, note: memo.value, updatedAt: r && r.updatedAt}; get.forEach(function(g){ g(o); });
      api(r ? 'PUT' : 'POST', '/admin/content/' + tab + (r ? '/' + r.id : ''), o).then(function(){ return load('Saved. The website shows it now.'); }).catch(fail(box));
    }}, h('h1', {text: r ? 'Edit: ' + nameOf(tab, r) : 'New record: ' + s.label}), box, h('div', {className: 'cols'}, cols), shared, h('div', {className: 'cols'}, h('label', {}, 'Owner (person responsible)', owner), h('label', {}, 'Staff note, not shown on the website', memo)),
      h('div', {className: 'acts', style: 'justify-content:flex-start'}, h('button', {className: 'btn', text: 'Save'}), button('Cancel', function(){ list(); }))));
    scrollTo(0, 0);
  }
  document.getElementById('pwBtn').addEventListener('click', password);
  document.getElementById('outBtn').addEventListener('click', function(){ api('POST', '/logout').catch(function(){}).then(function(){ me = null; login(); }); });
  api('GET', '/me').then(function(r){ me = r; start(); }).catch(function(){ login(); });
})();
