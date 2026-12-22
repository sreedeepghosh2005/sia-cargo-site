'use strict';
/* Staff accounts. tools/add-user.js creates them. There is no default password. */
const crypto = require('node:crypto');
const hash = (password, salt) => crypto.scryptSync(password, salt, 64).toString('hex');
function makeUser(password, mustChange) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: hash(password, salt), mustChangePassword: !!mustChange, passwordChangedAt: new Date().toISOString() };
}
const DUMMY = makeUser('no such user');
function verify(user, password) {
  const u = user || DUMMY;                 /* same work for an unknown email */
  const ok = crypto.timingSafeEqual(Buffer.from(hash(password, u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
  return !!user && ok;
}
module.exports = { makeUser, verify };
