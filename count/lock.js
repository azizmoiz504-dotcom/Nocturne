/* Opens the locked shop item list (shop.enc.js) with the 128-bit key from the staff link (#k=...). The key never goes to the server. */
(function (root) {
  function b64(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  // key = base64url text from the link; resolves to the list, rejects if the key is wrong
  function openKey(enc, key) {
    var raw = b64(key);
    if (raw.length !== 16) return Promise.reject(new Error('bad key'));
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']).then(function (k) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(enc.iv) }, k, b64(enc.data));
    }).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
  }
  // finds the key in a link or text the person pastes: "...#k=XXXX" or the key alone
  function keyFrom(text) { var m = String(text || '').match(/[#&?]k=([A-Za-z0-9_-]{22})/) || String(text || '').trim().match(/^([A-Za-z0-9_-]{22})$/); return m ? m[1] : ''; }
  root.AQ_LOCK = { openKey: openKey, keyFrom: keyFrom };
})(window);
