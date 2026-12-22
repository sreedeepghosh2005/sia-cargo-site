'use strict';
/* node tools/add-user.js name@example.com   Creates a staff account or resets its password. */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { makeUser } = require('../src/users');
const email = (process.argv[2] || '').trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) { console.error('Usage: node tools/add-user.js name@example.com'); process.exit(1); }
const dir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), file = path.join(dir, 'users.json');
let users = {}; try { users = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
const password = crypto.randomBytes(9).toString('base64url');
users[email] = makeUser(password, true);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(file, JSON.stringify(users, null, 2) + '\n', { mode: 0o600 });
console.log(`${email}\nOne-time password: ${password}\nThe person must change it at the first login.`);
