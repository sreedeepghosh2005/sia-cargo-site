'use strict';
/* The record types that staff can edit, and the checks before a record is saved. */
const { line, block } = require('./inquiry');
const text = (key, label, type) => ({ key, label, type: type || 'line' });
const SCHEMA = {
  services: { label: 'Services', text: [text('title', 'Title'), text('body', 'Text, one paragraph per line. For transport modes write "Road: details" on every line', 'area')], fields: [{ key: 'icon', label: 'Icon', type: 'choice', options: ['truck', 'modes', 'store'] }] },
  coldchain: { label: 'Cold chain', text: [text('title', 'Title'), text('body', 'Text', 'area'), text('risk', 'Protects against')], fields: [{ key: 'providers', label: 'Providers, separated by commas', type: 'words' }, { key: 'lanes', label: 'Available on lanes (shows the lane filter)', type: 'refs', from: 'lanes' }] },
  locations: { label: 'Hubs & cities', text: [text('city', 'City'), text('country', 'Country')], fields: [{ key: 'kind', label: 'Type', type: 'choice', options: ['hub', 'hq', 'destination', 'origin'] }, { key: 'x', label: 'Diagram position, left to right (60–1140)', type: 'number', min: 60, max: 1140 }, { key: 'y', label: 'Diagram position, top to bottom (60–470)', type: 'number', min: 60, max: 470 }] },
  lanes: { label: 'Lanes', text: [text('title', 'Lane text')], fields: [{ key: 'from', label: 'From cities', type: 'refs', from: 'locations' }, { key: 'via', label: 'Via', type: 'ref', from: 'locations' }, { key: 'to', label: 'To cities', type: 'refs', from: 'locations' }] },
  offices: { label: 'Offices', text: [text('city', 'City'), text('country', 'Country')], fields: [{ key: 'address', label: 'Address', type: 'line' }, { key: 'addressConfirmed', label: 'Address confirmed (visitors see it)', type: 'flag' }, { key: 'phone', label: 'Phone', type: 'line' }, { key: 'email', label: 'Email', type: 'line' }, { key: 'head', label: 'Head office', type: 'flag' }] },
  credentials: { label: 'Credentials', text: [text('title', 'Text or organisation name')], fields: [{ key: 'kind', label: 'Type', type: 'choice', options: ['statement', 'logo'] }, { key: 'image', label: 'Logo file name in assets/ (empty shows the name)', type: 'file' }] },
};
function clean(content, name, input) {
  const s = SCHEMA[name], rec = { text: {}, status: {} };
  for (const f of s.fields) {
    const v = input[f.key], ids = f.from && content[f.from].map(r => r.id);
    if (f.type === 'choice') rec[f.key] = f.options.includes(v) ? v : f.options[0];
    else if (f.type === 'number') { const n = Math.round(Number(v)); if (!(n >= f.min && n <= f.max)) return { error: `${f.label}: enter a number from ${f.min} to ${f.max}.` }; rec[f.key] = n; }
    else if (f.type === 'flag') rec[f.key] = v === true;
    else if (f.type === 'words') rec[f.key] = (Array.isArray(v) ? v : String(v || '').split(',')).map(w => line(w, 60).replace(/\|/g, '')).filter(Boolean).slice(0, 20);
    else if (f.type === 'refs') rec[f.key] = (Array.isArray(v) ? v : []).filter(i => ids.includes(i));
    else if (f.type === 'ref') rec[f.key] = ids.includes(v) ? v : '';
    else if (f.type === 'file') { rec[f.key] = line(v, 80); if (rec[f.key] && !/^[a-z0-9_-]+\.(webp|png|svg|jpg)$/i.test(rec[f.key])) return { error: 'The logo file name is not valid.' }; }
    else rec[f.key] = line(v, 200);
  }
  if (rec.email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(rec.email)) return { error: 'The office email is not valid.' };
  for (const l of ['en', 'lv']) {
    const src = (input.text && input.text[l]) || {};
    rec.text[l] = {};
    for (const f of s.text) rec.text[l][f.key] = f.type === 'area' ? block(src[f.key], 1500) : line(src[f.key], 250);
    rec.status[l] = input.status && input.status[l] === 'published' ? 'published' : 'draft';
    const empty = s.text.find(f => !rec.text[l][f.key]);
    if (rec.status[l] === 'published' && empty) return { error: `${l.toUpperCase()}: fill in "${empty.key}" before you publish.` };
  }
  rec.owner = line(input.owner, 120); rec.note = line(input.note, 300);
  return { rec };
}
/* Records that point at this one. Such a record cannot be deleted. */
function usedBy(content, name, id) {
  const out = [];
  for (const [n, s] of Object.entries(SCHEMA)) for (const f of s.fields) if (f.from === name) for (const r of content[n]) if ([].concat(r[f.key]).includes(id)) out.push(`${s.label}: ${r.text.en.title || r.id}`);
  return out;
}
module.exports = { SCHEMA, clean, usedBy };
