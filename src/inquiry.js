'use strict';
/* Checks a quote inquiry and turns it into an email. */
const TEMPS = ['2-8', '15-25', 'other', 'tbc'];
const MODES = ['road', 'sea', 'air', 'rail', 'courier', 'advise'];
const UNITS = ['containers', 'pallets', 'tons'];
const REQS = ['wraps', 'boxes', 'loggers', 'labelling', 'other'];

const line = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const block = (v, max) => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const one = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
const validEmail = v => v.length <= 200 && /^[^\s@<>(),;:"[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(v);

function check(input) {
  const q = {
    lang: input.lang === 'lv' ? 'lv' : 'en',
    origin: line(input.origin, 120), destination: line(input.destination, 120), route: line(input.route, 300),
    temperature: one(input.temperature, TEMPS, ''), temperatureOther: '',
    stability: block(input.stability, 1500), mode: one(input.mode, MODES, 'advise'),
    quantity: line(input.quantity, 12).replace(',', '.'), unit: one(input.unit, UNITS, 'containers'),
    requirements: (Array.isArray(input.requirements) ? input.requirements : []).filter((v, i, a) => REQS.includes(v) && a.indexOf(v) === i),
    company: line(input.company, 120), email: line(input.email, 201),
  };
  const errors = [];
  if (q.origin.length < 2) errors.push('origin');
  if (q.destination.length < 2) errors.push('destination');
  if (!q.temperature) errors.push('temperature');
  if (q.temperature === 'other') { q.temperatureOther = line(input.temperatureOther, 60); if (!q.temperatureOther) errors.push('temperatureOther'); }
  if (q.quantity && !(/^\d+(\.\d+)?$/.test(q.quantity) && Number(q.quantity) > 0)) errors.push('quantity');
  if (!q.company) errors.push('company');
  if (!validEmail(q.email)) errors.push('email');
  return { q, errors };
}

function toMail(rec, from, to) {
  const q = rec.inquiry, t = require('./strings').en;
  const rows = [
    ['Reference', rec.id], ['Company', q.company], ['Work email', q.email], ['Origin', q.origin], ['Destination', q.destination], ['Chosen route', q.route],
    ['Temperature', q.temperature === 'other' ? q.temperatureOther : t.temps[q.temperature]], ['Mode', t.modes[q.mode]],
    ['Average volume', q.quantity ? `${q.quantity} ${q.unit} per shipment` : ''], ['Requirements', q.requirements.map(r => t.reqs[r]).join(', ')],
    ['Stability profile', q.stability], ['Page language', q.lang.toUpperCase()], ['Sent at', rec.createdAt],
  ];
  return { from, to, replyTo: q.email, subject: `Quote inquiry: ${q.origin} to ${q.destination} (${q.company})`, messageId: `<inquiry-${rec.id}@siacargoservice.com>`, text: rows.filter(r => r[1]).map(r => `${r[0]}: ${r[1]}`).join('\n') + '\n' };
}
module.exports = { check, toMail, line, block };
