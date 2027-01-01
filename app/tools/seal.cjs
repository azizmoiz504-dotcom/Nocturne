#!/usr/bin/env node
/* Locks the private data inside the main app, so the app file (the APK, the Google Play bundle) never holds
   customer balances, the customer list or prices as readable text.

   node tools/seal.cjs people <out people.js> <out key.hex>     (stdin: {"people":[{name,role,pin}], "url": ""})
     a new random data key; for each person a small box opened only by their PIN (PBKDF2, salted, slow) holding
     their name, role and, for the owner and salesmen, the data key. No PIN and no fast PIN hash is in the file.
   node tools/seal.cjs data <www dir> <key.hex>
     takes the balances, the customer list and the Bait Al Maqdis prices out of the page files and puts them,
     locked with the data key, in auth/sealed.js. web/stock.js opens them after a PIN that holds the key. */
'use strict';
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const IT = 150000, b64 = b => Buffer.from(b).toString('base64');
function lock(key, text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(Buffer.from(text, 'utf8')), c.final(), c.getAuthTag()]);   // WebCrypto reads the tag at the end
  return { iv: b64(iv), c: b64(ct) };
}
const pinKey = (pin, salt) => crypto.pbkdf2Sync(Buffer.from('bam-app|' + pin, 'utf8'), salt, IT, 32, 'sha256');
const SEES_DATA = { owner: 1, salesman: 1 };

const [cmd, a1, a2] = process.argv.slice(2);
if (cmd === 'people') {
  const inp = JSON.parse(fs.readFileSync(0, 'utf8'));
  const key = crypto.randomBytes(32), salt = crypto.randomBytes(16);
  const people = inp.people.map(p => lock(pinKey(p.pin, salt), JSON.stringify({ name: p.name, role: p.role, k: SEES_DATA[p.role] ? key.toString('hex') : null })));
  people.sort((x, y) => (x.c < y.c ? -1 : 1));   // no order that gives away who is who
  fs.writeFileSync(a1, '/* made by app/tools/make_pins.py: one locked box per person, opened by their PIN. No PINs here. */\nwindow.FT_AUTH = ' +
    JSON.stringify({ v: 2, salt: b64(salt), it: IT, people, url: inp.url || '', cloud: inp.cloud || '' }) + ';\n');
  fs.writeFileSync(a2, key.toString('hex') + '\n', { mode: 0o600 });
  console.log(people.length + ' locked boxes -> ' + a1);
} else if (cmd === 'data') {
  // key file '-': the app signs in on the cloud server, so balances, customers and prices are left OUT of the app entirely
  const W = a1, strip = a2 === '-', key = strip ? null : Buffer.from(fs.readFileSync(a2, 'utf8').trim(), 'hex');
  if (!strip && key.length !== 32) throw new Error('bad key file');
  const read = f => { const g = { window: {} }; new Function('window', fs.readFileSync(path.join(W, f), 'utf8'))(g.window); return g.window; };
  const acct = read('acct/balances.js').ACCT || {};
  const clients = read('bam/clients.js').BAM_CLIENTS || null;
  const dataSrc = fs.readFileSync(path.join(W, 'bam/data.js'), 'utf8');
  const D = read('bam/data.js').BAM_DATA;
  const prices = [];
  D.cats.forEach(c => (c.secs || []).forEach(s => (s.items || []).forEach(it => (it.r || []).forEach(r => { prices.push(r.length > 2 ? r[2] : null); if (r.length > 2) r[2] = null; }))));
  const head = dataSrc.slice(0, dataSrc.indexOf('window.BAM_DATA'));
  fs.writeFileSync(path.join(W, 'bam/data.js'), head + 'window.BAM_DATA = ' + JSON.stringify(D) + ';\n');
  fs.writeFileSync(path.join(W, 'bam/clients.js'), (strip ? '/* the customer list comes from the cloud server after sign-in */' : '/* the customer list is locked in auth/sealed.js */') + '\nwindow.BAM_CLIENTS = null;\n');
  fs.writeFileSync(path.join(W, 'acct/balances.js'), (strip ? '/* the balances come from the cloud server after sign-in */' : '/* the balances are locked in auth/sealed.js */') + '\nwindow.ACCT = {};\n');
  if (strip) {
    fs.writeFileSync(path.join(W, 'auth/sealed.js'), '/* nothing private in the app: it comes from the cloud server after sign-in (web/cloud.js) */\nwindow.FT_SEALED = null;\n');
    console.log('left out of the app (cloud): ' + Object.keys(acct).length + ' shops of balances, ' + (clients && clients.l ? clients.l.length : 0) + ' customers, ' + prices.filter(p => p != null).length + ' prices');
    process.exit(0);
  }
  const box = lock(key, JSON.stringify({ acct, clients, prices, n: prices.length }));
  box.id = crypto.createHash('sha256').update(box.c).digest('hex').slice(0, 16);
  fs.writeFileSync(path.join(W, 'auth/sealed.js'), '/* balances, customers and prices, locked: web/stock.js opens them after an owner or salesman PIN */\nwindow.FT_SEALED = ' + JSON.stringify(box) + ';\n');
  console.log('locked: ' + Object.keys(acct).length + ' shops of balances, ' + (clients && clients.l ? clients.l.length : 0) + ' customers, ' + prices.filter(p => p != null).length + ' prices');
} else {
  console.error('usage: seal.cjs people <out> <key> | data <www> <key>'); process.exit(1);
}
