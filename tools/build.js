'use strict';
/* Writes a static copy to dist/, for example for GitHub Pages. It has no admin page and cannot send inquiries. */
const fs = require('node:fs'), path = require('node:path');
const { render, renderPrivacy, LANGS } = require('../src/render');
const root = path.join(__dirname, '..'), dist = path.join(root, 'dist');
const content = JSON.parse(fs.readFileSync(path.join(root, 'data', 'content.json'), 'utf8'));
const opts = { isStatic: true, baseUrl: process.env.BASE_URL || 'https://siacargoservice.com' };
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
/* Copy only logos that a published record uses. */
const used = LANGS.map(l => render(content, l, opts)).join('');
for (const f of fs.readdirSync(path.join(root, 'assets'))) if (!f.startsWith('admin') && (!f.endsWith('.webp') || used.includes(f))) fs.copyFileSync(path.join(root, 'assets', f), path.join(dist, 'assets', f));
for (const l of LANGS) { fs.mkdirSync(path.join(dist, l)); fs.writeFileSync(path.join(dist, l, 'index.html'), render(content, l, opts)); fs.writeFileSync(path.join(dist, l, 'privacy.html'), renderPrivacy(l, opts)); }
fs.writeFileSync(path.join(dist, 'index.html'), '<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><title>Cargo Services SIA</title><meta http-equiv="refresh" content="0;url=en/"><a href="en/">English</a> <a href="lv/">Latviešu</a></html>\n');
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
console.log('Wrote dist/');
