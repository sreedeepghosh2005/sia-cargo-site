'use strict';
/* npm test. Uses a temporary data folder. Sends no real email. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const net = require('node:net'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const root = path.join(__dirname, '..');
const kids = [], dirs = [];
function start(env, seed) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sia-')); dirs.push(dir);
  if (seed) seed(dir);
  const kid = spawn(process.execPath, ['server.js'], { cwd: root, env: { PATH: process.env.PATH, PORT: '0', DATA_DIR: dir, ...env } }); kids.push(kid);
  return new Promise((ok, no) => { let s = ''; kid.stdout.on('data', c => { s += c; const m = /127\.0\.0\.1:(\d+)/.exec(s); if (m) ok({ dir, url: 'http://127.0.0.1:' + m[1] }); }); kid.on('exit', c => no(new Error('server exit ' + c))); });
}
const call = (s, method, p, body, cookie, extra) => fetch(s.url + p, { method, redirect: 'manual', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...extra }, body: body && JSON.stringify(body) });
const good = { lang: 'en', origin: 'Mundra, India', destination: 'Tashkent, Uzbekistan', temperature: '2-8', company: 'Test Co', email: 'buyer@example.com', quantity: '12,5', unit: 'pallets', requirements: ['wraps', 'bogus'] };
const outbox = s => { try { return fs.readdirSync(path.join(s.dir, 'outbox')); } catch (e) { return []; } };
let a;
before(async () => { a = await start({ MAIL_MODE: 'file' }); });
after(() => { kids.forEach(k => { k.removeAllListeners('exit'); k.kill(); }); dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })); });

test('pages: both languages, one H1, hreflang, noindex until live', async () => {
  for (const l of ['en', 'lv']) {
    const h = await (await call(a, 'GET', `/${l}/`)).text();
    assert.equal((h.match(/<h1/g) || []).length, 1); assert.match(h, new RegExp(`<html lang="${l}">`));
    assert.match(h, new RegExp(`canonical" href="https://siacargoservice.com/${l}/"`)); assert.match(h, /hreflang="lv"/); assert.match(h, /noindex/); assert.doesNotMatch(h, /undefined|\[object/);
  }
  assert.equal((await call(a, 'GET', '/')).status, 302);
});
test('drafts and unconfirmed addresses stay off the public page', async () => {
  for (const q of ['', '?preview=1']) { const h = await (await call(a, 'GET', '/en/' + q)).text(); for (const s of ['ISO 9001', 'MHRA', 'WHO and IATA', 'Lemna Road']) assert.ok(!h.includes(s), s); assert.ok(h.includes('iata.webp')); }
});
test('private files are not served', async () => {
  for (const p of ['/data/content.json', '/server.js', '/assets/..%2fserver.js', '/assets/%2e%2e/data/users.json', '/src/admin.html']) assert.equal((await call(a, 'GET', p)).status, 404, p);
});
test('inquiry: errors, one email for a double submit, honeypot, wrong origin', async () => {
  const bad = await call(a, 'POST', '/api/inquiries', { ...good, email: 'x', temperature: 'other' });
  assert.equal(bad.status, 422); assert.deepEqual((await bad.json()).errors, ['temperatureOther', 'email']);
  const b = { ...good, company: 'Test\r\nBcc: evil@example.com', key: 'a'.repeat(32) };
  const rs = await Promise.all([1, 2, 3].map(() => call(a, 'POST', '/api/inquiries', b))); rs.forEach(r => assert.equal(r.status, 200));
  assert.equal(outbox(a).length, 1);
  const eml = fs.readFileSync(path.join(a.dir, 'outbox', outbox(a)[0]), 'utf8');
  assert.match(eml, /To: info@siacargoservice\.com/); assert.match(eml, /Reply-To: buyer@example\.com/); assert.doesNotMatch(eml, /^Bcc:/m); assert.match(eml, /12\.5 pallets/);
  assert.equal((await call(a, 'POST', '/api/inquiries', { ...good, website: 'spam' })).status, 200); assert.equal(outbox(a).length, 1);
  assert.equal((await call(a, 'POST', '/api/inquiries', good, '', { Origin: 'https://evil.example' })).status, 403);
});
test('inquiry: failure is reported, then a retry sends the same record', async () => {
  const mails = []; let up = false;
  const smtp = net.createServer(c => { if (!up) return c.destroy(); let data = false, buf = ''; c.on('error', () => {}); c.write('220 x\r\n'); c.on('data', d => { buf += d; if (data) { if (buf.endsWith('\r\n.\r\n')) { mails.push(buf); buf = ''; data = false; c.write('250 ok\r\n'); } return; } const l = buf; buf = ''; if (/^DATA/i.test(l)) { data = true; c.write('354 go\r\n'); } else if (/^QUIT/i.test(l)) c.end('221 bye\r\n'); else c.write('250 ok\r\n'); }); });
  await new Promise(r => smtp.listen(0, '127.0.0.1', r));
  const s = await start({ SMTP_URL: `smtp://127.0.0.1:${smtp.address().port}` }), b = { ...good, key: 'b'.repeat(32) };
  assert.equal((await call(s, 'POST', '/api/inquiries', b)).status, 502);
  up = true;
  assert.equal((await call(s, 'POST', '/api/inquiries', { ...b, company: 'Corrected Co' })).status, 200);
  const saved = JSON.parse(fs.readFileSync(path.join(s.dir, 'inquiries.json')));
  assert.equal(saved.length, 1); assert.equal(saved[0].delivery, 'sent'); assert.equal(mails.length, 1); assert.match(mails[0], /Corrected Co/);
  smtp.close();
});
test('retention: old inquiries are deleted at start', async () => {
  const rec = (id, days) => ({ id, key: id, createdAt: new Date(Date.now() - days * 864e5).toISOString(), inquiry: good, delivery: 'sent', tries: 1 });
  const s = await start({ MAIL_MODE: 'file', RETENTION_DAYS: '30' }, d => fs.writeFileSync(path.join(d, 'inquiries.json'), JSON.stringify([rec('new', 29), rec('old', 31)])));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(s.dir, 'inquiries.json'))).map(r => r.id), ['new']);
});
test('admin: login, forced password change, edit a route in each language, delete an inquiry', async () => {
  assert.equal((await call(a, 'GET', '/api/admin')).status, 401);
  const out = execFileSync(process.execPath, ['tools/add-user.js', 'staff@example.com'], { cwd: root, env: { ...process.env, DATA_DIR: a.dir } }).toString(), pw = /password: (\S+)/.exec(out)[1];
  assert.equal((await call(a, 'POST', '/api/login', { email: 'staff@example.com', password: '12345678' })).status, 401);
  assert.equal((await call(a, 'POST', '/api/login', { email: '__proto__', password: 'x' })).status, 401);
  const r = await call(a, 'POST', '/api/login', { email: 'staff@example.com', password: pw }); assert.equal(r.status, 200);
  const c = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await call(a, 'GET', '/api/admin', null, c)).status, 403);
  assert.equal((await call(a, 'POST', '/api/password', { current: pw, next: 'short' }, c)).status, 400);
  assert.equal((await call(a, 'POST', '/api/password', { current: pw, next: 'a long new password' }, c)).status, 200);
  const db = await (await call(a, 'GET', '/api/admin', null, c)).json(), lane = db.content.lanes.find(l => l.id === 'uae-cee');
  lane.text.en.title = 'Changed <b>EN</b> lane'; lane.text.lv.title = 'Mainīts LV maršruts';
  assert.equal((await call(a, 'PUT', '/api/admin/content/lanes/uae-cee', lane, c)).status, 200);
  assert.equal((await call(a, 'PUT', '/api/admin/content/lanes/uae-cee', lane, c)).status, 409, 'stale edit');
  assert.ok((await (await call(a, 'GET', '/en/')).text()).includes('Changed &lt;b&gt;EN&lt;/b&gt; lane')); assert.ok((await (await call(a, 'GET', '/lv/')).text()).includes('Mainīts LV maršruts'));
  assert.equal((await call(a, 'DELETE', '/api/admin/content/locations/riga', null, c)).status, 409);
  assert.ok((await (await call(a, 'GET', '/en/?preview=1', null, c)).text()).includes('ISO 9001'));
  const id = db.inquiries[0].id; assert.equal((await call(a, 'DELETE', '/api/admin/inquiries/' + id, null, c)).status, 200); assert.ok(!outbox(a).includes(id + '.eml'));
});
