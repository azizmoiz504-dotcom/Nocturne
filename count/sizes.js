/* Al Quoz stock count: turns a product's size range from data.js into the sizes a counter can tap.
   Returns [] when the range can't be turned into a simple list (reducers, mm ranges, blanks): then the counter types the size. */
(function (root) {
  var LADDER = ['⅛"', '¼"', '⅜"', '½"', '¾"', '1"', '1¼"', '1½"', '2"', '2½"', '3"', '4"', '5"', '6"', '8"', '10"', '12"', '14"', '16"', '18"', '20"', '24"'];
  function norm(s) { return s.replace(/\s+/g, '').replace(/″/g, '"'); }
  function idx(s) { s = norm(s); for (var i = 0; i < LADDER.length; i++) if (LADDER[i] === s) return i; return -1; }
  function sizesFor(range) {
    var r = String(range || '').split('·')[0].trim();
    var m = r.match(/\(([^()]*)\)\s*$/); if (m && /"/.test(m[1])) r = m[1].trim();   // 6 mm – 50 mm (¼" – 2")
    if (!r || /×|\//.test(r.replace(/5\/16"/, ''))) return [];
    r = r.replace(/any size/i, '24"');
    var d = r.split(/\s*–\s*/);
    if (d.length === 2 && d[0].indexOf(',') < 0) {
      var a = idx(d[0]), b = idx(d[1]);
      if (a >= 0 && b > a) return LADDER.slice(a, b + 1);
      return [];
    }
    if (d.length === 1) return r.split(/\s*,\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
    return [];
  }
  // reducers "¾" × ½" – 24" × 22"": the big sides a counter can pick (from the first big side to the last)
  function bigsFor(range) {
    var r = String(range || '').split('·')[0], m = r.match(/^\s*([^×–]+?)\s*×[^–]*–\s*([^×]+?)\s*×/);
    var a = m ? idx(m[1]) : -1, b = m ? idx(m[2]) : -1;
    return a >= 0 && b >= a ? LADDER.slice(a, b + 1) : LADDER.slice(4);
  }
  root.AQ_SIZES = { LADDER: LADDER, sizesFor: sizesFor, bigsFor: bigsFor };
  if (typeof module !== 'undefined') module.exports = root.AQ_SIZES;
})(typeof window !== 'undefined' ? window : globalThis);
