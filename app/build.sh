#!/usr/bin/env bash
# Builds the sales catalogue APK (Fakhri Tools, Bait Al Maqdis, Mabrook, Modern Electric) from the website's product list
# (Fakhri Tools and Mabrook), the Bait Al Maqdis catalogue in app/bam/ (app/tools/import-bam.sh)
# and the Modern Electric catalogue in app/me/ (app/tools/me_import.py). Both folders are private: see README.
#   needs (Ubuntu): apt-get install android-sdk-build-tools android-sdk-platform-23 dalvik-exchange apksigner zipalign imagemagick
#   usage: app/build.sh <keystore> <store-password>     -> app/build/fakhri-catalogue.apk
#          app/build.sh --www                           -> only the app's pages in app/build/apk/assets/www (open them in a browser)
#   DEBUG=1 app/build.sh ...  makes a test build the automated phone test can drive
set -euo pipefail
cd "$(dirname "$0")"
APP=$PWD; SITE=$(cd .. && pwd); OUT=$APP/build
# packet, box and carton sizes per product, checked by the owner in the office dashboard ({key: {packet: 10}});
# dozen (12) needs none. Both apps get them: the sales app offers them, the tablet starts from them.
write_packs() {
  local PACKS=${BAM_PACKS:-/mnt/project-files/fakhri/app/bam-packs/packs.json}
  node -e 'const fs = require("fs"), f = process.argv[1], U = ["pair", "packet", "box", "carton", "bag", "bundle"]; let m = {};
    if (fs.existsSync(f)) { const j = JSON.parse(fs.readFileSync(f, "utf8")); Object.keys(j).forEach(k => { const o = {}; U.forEach(u => { const n = j[k][u]; if (Number.isInteger(n) && n > 1 && n <= 9999) o[u] = n; }); if (Object.keys(o).length && /^bam:/.test(k)) m[k] = o; }); }
    fs.writeFileSync(process.argv[2], "window.BAM_PACKS = " + JSON.stringify(m) + ";\n"); console.log("packet sizes: " + Object.keys(m).length + " products");' "$PACKS" "$1" || { echo "could not read the packet sizes file $PACKS" >&2; exit 1; }

}
# SHOP=mabrook app/build.sh ...  makes the Mabrook-only app instead: its own name, icon and package, so it installs
# next to the main app; only the Mabrook shop (the Fakhri Tools list), no Bait Al Maqdis or Modern Electric data.
SHOP=${SHOP:-}
case "$SHOP" in
  # 2.36: the main app's package is com.baitalmaqdis.app (Google Play locks it at the first upload); the code stays in
  # com.fakhritools.catalogue. It installs as a new app: phones with the old package keep theirs until it is removed
  '') STAGE=$OUT; APK=$OUT/fakhri-catalogue.apk; PKG=com.baitalmaqdis.app ;;
  mabrook) STAGE=$OUT/mabrook; APK=$OUT/mabrook-catalogue.apk; PKG=com.mabrookhardware.catalogue ;;
  # SHOP=count: "BAM Stock Count", the storekeeper's tablet app (web/count/): Building Materials only, no prices, no PIN,
  # no sales; its own package, name, icon and version (count-version.txt), so it installs next to the main app
  count) STAGE=$OUT/count; APK=$OUT/bam-stock-count.apk; PKG=com.baitalmaqdis.stockcount ;;
  *) echo "SHOP can only be mabrook or count" >&2; exit 1 ;;
esac
SDK=/usr/lib/android-sdk; JAR=$SDK/platforms/android-23/android.jar
WWW_ONLY=; [ "${1:-}" = --www ] && WWW_ONLY=1
[ -n "$WWW_ONLY" ] || { KS=${1:?keystore}; PASS=${2:?password}; }
[ -n "$SHOP" ] || [ -f bam/data.js ] || { echo "app/bam/ is missing: run app/tools/import-bam.sh <BaitAlMaqdis.apk> first" >&2; exit 1; }
[ -n "$SHOP" ] || [ -f me/data.js ] || { echo "app/me/ is missing: copy it from the project files (fakhri/app/me-catalogue)" >&2; exit 1; }
[ -n "$SHOP" ] || [ -f auth/key.hex ] || { echo "app/auth/key.hex is missing (the key that locks balances, customers and prices): run app/tools/make_pins.py again" >&2; exit 1; }
[ -n "$SHOP" ] || [ -f auth/people.js ] || { echo "app/auth/people.js is missing (the app's PINs): python3 -I app/tools/make_pins.py <PINS.txt> (project files: fakhri/app/auth/)" >&2; exit 1; }
VF=version.txt; [ "$SHOP" = count ] && VF=count-version.txt
VERSION_CODE=$(sed -n 's/.*versionCode=\([0-9]*\).*/\1/p' $VF); VERSION_NAME=$(sed -n 's/.*versionName=\([^ ]*\).*/\1/p' $VF)
PACK=${WH_PACK:-/mnt/project-files/fakhri/app/warehouse-3d/app-pack}
if [ "$SHOP" = count ]; then
  [ -f bam/data.js ] || { echo "app/bam/ is missing: copy it from the project files (fakhri/app/bam-catalogue)" >&2; exit 1; }
  [ -f "$PACK/places.js" ] || [ -n "${COUNT_NO_PACK:-}" ] || { echo "the 3D pack is missing ($PACK): the count app needs its racks and shelves" >&2; exit 1; }
fi

rm -rf "$STAGE/apk" "$STAGE/classes" "$STAGE/gen" "$STAGE/res.zip"; mkdir -p "$STAGE/apk/assets/www" "$STAGE/classes" "$STAGE/gen" "$OUT/photos"
W=$STAGE/apk/assets/www

if [ "$SHOP" = count ]; then
  cp web/count/index.html web/count/count.js web/count/count.css "$W/"
  mkdir -p "$W/bam" "$W/warehouse"
  cp -r bam/fonts "$W/bam/fonts"; cp bam/logo-navy.png bam/logo.png "$W/bam/"
  # the product list without prices (the tablet never shows them), and only the photos it uses
  node -e '
    global.window = {}; require(process.argv[1]); const fs = require("fs"), out = process.argv[2], D = window.BAM_DATA, used = [];
    const cats = D.cats.map(c => { if (c.cover) used.push(c.cover); return { id: c.id, name: c.name, cover: c.cover || "", secs: c.secs.map(s => ({ n: s.n, items: s.items.map(i => { if (i.img) used.push(i.img); return { n: i.n, img: i.img || "", r: (i.r || []).map(r => [r[0] || null, r[1] || null]) }; }) })) }; });
    fs.writeFileSync(out + "/bam/data.js", "/* Bait Al Maqdis Building Materials for the stock count: names, codes, sizes. No prices. */\nwindow.BAM_DATA = " + JSON.stringify({ cats }) + ";\n");
    fs.writeFileSync(out + "/photos.txt", [...new Set(used)].join("\n"));' "$APP/bam/data.js" "$W"
  grep -q '"r":\[\["[^"]*","[^"]*",[0-9]' "$W/bam/data.js" && { echo "prices left in the count app's list" >&2; exit 1; }
  while read -r p; do [ -f "bam/$p" ] && { mkdir -p "$W/bam/$(dirname "$p")"; cp "bam/$p" "$W/bam/$p"; }; done < "$W/photos.txt"
  rm -f "$W/photos.txt"
  write_packs "$W/bam/packs.js"
  if [ -f "$PACK/places.js" ]; then
    cp "$PACK/places.js" "$W/warehouse/places.js"
    if [ -f "$PACK/wh/index.html" ]; then cp -r "$PACK/wh" "$W/wh"; echo 'window.FT_WH3D = true;' >> "$W/warehouse/places.js"; fi
  else
    echo 'window.BAM_PLACES = null;' > "$W/warehouse/places.js"
  fi
  [ -z "$WWW_ONLY" ] || { echo "$W"; exit 0; }
else
# 1. the app's pages, the product list and the shop details
cp web/index.html web/app.css web/app.js web/orderform.js web/scan.js web/voice.js web/jspdf.umd.min.js web/stock.js web/cloud.js web/lang-stock.js "$W/"
cp "$SITE/js/data.js" "$W/data.js"
cp "$SITE/js/config.js" "$W/config.js"
cp "$SITE/js/choices.js" "$W/choices.js"
mkdir -p "$W/fonts" "$W/brands" "$W/img"
for f in barlow-400-latin barlow-500-latin barlow-600-latin barlow-700-latin barlow-condensed-600-latin barlow-condensed-700-latin barlow-condensed-800-latin barlow-semi-condensed-500-latin barlow-semi-condensed-600-latin; do cp "$SITE/fonts/$f.woff2" "$W/fonts/"; done
cp "$SITE"/assets/brands/*.png "$W/brands/"
cp "$SITE/assets/logo-lockup.png" "$SITE/assets/logo-stacked.png" "$SITE/assets/emblem.png" "$SITE/assets/icon-512.png" "$W/img/"
cp web/img/*.png "$W/img/"   # logo-lockup-dark.png: the logo with a light grey line for the dark look
cp -r web/shops "$W/shops"   # the Mabrook and Modern Electric logos and the plug sign
if [ -z "$SHOP" ]; then
  cp -r bam "$W/bam"; rm -rf "$W/bam/tiles"   # their category pictures on black: the app shows them on white (bam/covers, tools/bam_covers.py)
  # the PDF catalogues: one per group (tools/bam_pdfs.cjs) in place of the three printed ones. A list changed after its
  # catalogues were made is refused, so a salesman never sends an old catalogue.
  if [ -f bam/pdfs.js ]; then
    if [ bam/data.js -nt bam/pdfs.js ]; then echo "app/bam/data.js changed after the catalogues were made: run node app/tools/bam_pdfs.cjs" >&2; exit 1; fi
    rm -rf "$W/bam/pdf"
  else
    echo 'window.BAM_PDFS = null;' > "$W/bam/pdfs.js"
  fi
  cp -r me "$W/me"
  write_packs "$W/bam/packs.js"
else
  # one shop: fixed in the page, and the other shops' lists left out
  sed -i -e '/<script src="bam\//d' -e '/<script src="me\//d' -e "0,/<script>/s//<script>window.FT_SHOP = \"$SHOP\";<\/script>\n<script>/" "$W/index.html"
  grep -q 'FT_SHOP = "'"$SHOP"'"' "$W/index.html" && ! grep -q -e 'bam/' -e '"me/' "$W/index.html" || { echo "could not make the $SHOP page" >&2; exit 1; }
  rm -f "$W"/shops/me-*
  if [ -d bam/fonts ]; then mkdir -p "$W/bam"; cp -r bam/fonts "$W/bam/fonts"; fi   # the Poppins font the other shops' pages use (app.css), no list
fi

# who may open the app: the PINs packed in it (app/auth/people.js, private; tools/make_pins.py) and the office stock sheet's
# link once there is one. The Mabrook-only app has no PIN. The 3D warehouse plan (rack places, the map) when its files are there.
mkdir -p "$W/auth" "$W/warehouse"
if [ -z "$SHOP" ] && [ -f auth/people.js ]; then cp auth/people.js "$W/auth/people.js"; else echo 'window.FT_AUTH = null;' > "$W/auth/people.js"; fi
if [ -z "$SHOP" ] && [ -f "$PACK/places.js" ]; then
  cp "$PACK/places.js" "$W/warehouse/places.js"
  if [ -f "$PACK/wh/index.html" ]; then cp -r "$PACK/wh" "$W/wh"; echo 'window.FT_WH3D = true;' >> "$W/warehouse/places.js"; fi
else
  echo 'window.BAM_PLACES = null;' > "$W/warehouse/places.js"
fi

# customer balances from the office's Tally list (app/acct/balances.js, private, tools/acct_import.py): a one-shop app
# gets only its own shop's balances, and an app without the file shows "No balances yet"
mkdir -p "$W/acct"
if [ -f acct/balances.js ]; then
  python3 -I tools/acct_pick.py acct/balances.js "${SHOP:-}" > "$W/acct/balances.js" || { echo "could not read app/acct/balances.js" >&2; exit 1; }
else
  echo 'window.ACCT = {};' > "$W/acct/balances.js"
fi
# balances, the customer list and the prices never sit readable in the app file: locked with the key that only
# an owner's or a salesman's PIN opens (tools/seal.cjs; web/stock.js opens them)
if [ -z "$SHOP" ]; then
  if grep -q '"cloud":"https://' "$W/auth/people.js"; then
    # the app signs in on the cloud server: balances, customers and prices are not in the app at all
    node tools/seal.cjs data "$W" - || { echo "could not take the private data out" >&2; exit 1; }
    grep -q 'FT_SEALED = null' "$W/auth/sealed.js" || { echo "private data left in the cloud app" >&2; exit 1; }
  else
    node tools/seal.cjs data "$W" auth/key.hex || { echo "could not lock the private data" >&2; exit 1; }
  fi
  grep -q '"r":\[\["[^"]*","[^"]*",[0-9]' "$W/bam/data.js" && { echo "prices left readable in the app" >&2; exit 1; }
  grep -q 'window.ACCT = {};' "$W/acct/balances.js" && grep -q 'window.BAM_CLIENTS = null;' "$W/bam/clients.js" || { echo "balances or customers left readable in the app" >&2; exit 1; }
  grep -q '"k":' "$W/auth/people.js" && { echo "a key left readable in people.js" >&2; exit 1; }
else
  echo 'window.FT_SEALED = null;' > "$W/auth/sealed.js"
fi

# 2. every photo the list uses, made lighter for phones (cached between builds)
node -e '
  global.window = {}; require(process.argv[1]);
  const s = new Set(); window.FT_CATS.forEach(c => { if (c.cover) s.add(c.cover); c.items.forEach(i => i[3] && s.add(i[3])); });
  console.log([...s].join("\n"));' "$SITE/js/data.js" > "$W/photos.txt"
while read -r p; do
  src="$SITE/assets/products/$p"; dst="$OUT/photos/$p"
  [ -f "$src" ] || { echo "missing photo: $p" >&2; continue; }
  if [ ! -f "$dst" ] || [ "$src" -nt "$dst" ]; then
    mkdir -p "$(dirname "$dst")"
    case "$p" in *.png) convert "$src" -resize '640x640>' -strip "$dst" ;; *) convert "$src" -resize '640x640>' -strip -quality 80 -sampling-factor 4:2:0 -interlace JPEG "$dst" ;; esac
  fi
  mkdir -p "$W/p/$(dirname "$p")"; cp "$dst" "$W/p/$p"
done < "$W/photos.txt"
[ -z "$WWW_ONLY" ] || { echo "$W"; exit 0; }
fi

# 3. resources, code, package, sign
MANIFEST=android/AndroidManifest.xml
if [ -z "$SHOP" ]; then
  # the main app: its own package and photo provider; the classes keep their full names; the home-screen entries
  # (".BrandBam" and the old ones) are named in the new package, as CatalogueActivity.switchIcon() asks for them;
  # a fresh install starts with the Bait Al Maqdis name and icon
  MANIFEST=$STAGE/AndroidManifest.xml
  python3 - "$PKG" "$MANIFEST" <<'PY'
import re, sys
pkg, out = sys.argv[1:]
m = open('android/AndroidManifest.xml', encoding='utf-8').read()
m = m.replace('package="com.fakhritools.catalogue"', 'package="%s"' % pkg)
for c in ('CatalogueActivity', 'PhotoProvider'):
    m = m.replace('android:name=".%s"' % c, 'android:name="com.fakhritools.catalogue.%s"' % c)
m = m.replace('android:targetActivity=".CatalogueActivity"', 'android:targetActivity="com.fakhritools.catalogue.CatalogueActivity"')
m = m.replace('android:authorities="com.fakhritools.catalogue.photos"', 'android:authorities="%s.photos"' % pkg)
m = m.replace('android:label="@string/app_name"\n        android:icon="@mipmap/ic_launcher"', 'android:label="@string/name_bam"\n        android:icon="@mipmap/ic_bam"')
blocks = re.findall(r'\n        <activity-alias.*?</activity-alias>', m, re.S)
assert len(blocks) == 4
for b in blocks:
    on = 'android:name=".BrandBam"' in b
    m = m.replace(b, re.sub(r'android:enabled="(true|false)"', 'android:enabled="%s"' % ('true' if on else 'false'), b))
assert 'android:name=".' not in m.replace('android:name=".MainActivity"', '').replace('android:name=".BrandBam"', '').replace('android:name=".BrandMabrook"', '').replace('android:name=".BrandModern"', '')
assert 'com.fakhritools.catalogue.photos' not in m and m.count('android:enabled="true"') == 1 and '@string/name_bam"\n        android:icon="@mipmap/ic_bam"\n        android:allowBackup' in m
open(out, 'w', encoding='utf-8').write(m)
PY
fi
if [ -n "$SHOP" ]; then
  # the one-shop app: its own package and photo provider, one launcher entry (its name and icon), and the shop named
  # for CatalogueActivity.fixedShop(); the code stays in com.fakhritools.catalogue, so every class name is written out
  MANIFEST=$STAGE/AndroidManifest.xml
  python3 - "$SHOP" "$PKG" "$MANIFEST" <<'PY'
import re, sys
shop, pkg, out = sys.argv[1:]
alias = {'mabrook': '.BrandMabrook', 'count': '.BrandBam'}[shop]
meta = {'count': 'bam'}.get(shop, shop)   # the count app looks like Bait Al Maqdis inside
m = open('android/AndroidManifest.xml', encoding='utf-8').read()
m = re.sub(r'\n    <!-- location while the app is open[^\n]*\n    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />\n    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />', '', m)   # one-shop apps never use location
assert 'LOCATION' not in m
m = m.replace('package="com.fakhritools.catalogue"', 'package="%s"' % pkg)
m = re.sub(r'android:(name|targetActivity)="\.', r'android:\1="com.fakhritools.catalogue.', m)
m = m.replace('android:authorities="com.fakhritools.catalogue.photos"', 'android:authorities="%s.photos"' % pkg)
blocks = re.findall(r'\n        <activity-alias.*?</activity-alias>', m, re.S)
assert len(blocks) == 4
for b in blocks:
    if 'com.fakhritools.catalogue' + alias + '"' in b:
        nb = b.replace('android:enabled="false"', 'android:enabled="true"')
        if shop == 'count': nb = nb.replace('@string/name_bam', '@string/name_count').replace('@mipmap/ic_bam', '@mipmap/ic_count')
        m = m.replace(b, nb)
    else: m = m.replace(b, '')
m = m.replace('android:label="@string/app_name"\n        android:icon="@mipmap/ic_launcher"', 'android:label="@string/name_%s"\n        android:icon="@mipmap/ic_%s"' % (shop, shop))
m = m.replace('        <provider', '        <meta-data android:name="shop" android:value="%s" />\n\n        <provider' % meta)
assert m.count('<activity-alias') == 1 and 'android:value="%s"' % meta in m and '@mipmap/ic_%s"\n        android:allowBackup' % shop in m and 'com.fakhritools.catalogue.photos' not in m
open(out, 'w', encoding='utf-8').write(m)
PY
fi
aapt2 compile --dir android/res -o "$STAGE/res.zip"
aapt2 link -I "$JAR" --manifest "$MANIFEST" --custom-package com.fakhritools.catalogue -o "$STAGE/base.apk" "$STAGE/res.zip" \
  -A "$STAGE/apk/assets" --java "$STAGE/gen" --min-sdk-version 21 --target-sdk-version 36 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" -0 jpg -0 png -0 woff2 -0 pdf ${DEBUG:+--debug-mode}
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d "$STAGE/classes" $(find android/src "$STAGE/gen" -name '*.java') 2>&1 | grep -v -e 'bootstrap classpath' -e '^warning' -e '^1 warning' -e 'JAVA_TOOL_OPTIONS' || true
dalvik-exchange --dex --min-sdk-version=21 --output="$STAGE/classes.dex" "$STAGE/classes"
(cd "$STAGE" && cp base.apk unsigned.apk && zip -q -j unsigned.apk classes.dex)
zipalign -f -p 4 "$STAGE/unsigned.apk" "$STAGE/aligned.apk"
apksigner sign --ks "$KS" --ks-pass "pass:$PASS" --ks-key-alias fakhri --out "$APK" "$STAGE/aligned.apk"
apksigner verify --print-certs "$APK" | head -2
ls -la "$APK"

# Google Play wants an app bundle (.aab) next to the .apk: the same app, laid out for Play, signed with the same key.
# Needs Google's bundletool jar: BUNDLETOOL=/path/to/bundletool-all.jar (a copy is in the project files, fakhri/app/tools/).
BT=${BUNDLETOOL:-/mnt/project-files/fakhri/app/tools/bundletool-all-1.18.1.jar}
if [ -z "${DEBUG:-}" ] && [ "$SHOP" != count ] && [ -f "$BT" ]; then
  AAB=${APK%.apk}.aab; M="$STAGE/module"; rm -rf "$M" "$STAGE/proto.apk" "$STAGE/base.zip" "$AAB"
  aapt2 link --proto-format -I "$JAR" --manifest "$MANIFEST" --custom-package com.fakhritools.catalogue -o "$STAGE/proto.apk" "$STAGE/res.zip" \
    -A "$STAGE/apk/assets" --min-sdk-version 21 --target-sdk-version 36 \
    --version-code "$VERSION_CODE" --version-name "$VERSION_NAME"
  mkdir -p "$M/manifest" "$M/dex" && (cd "$M" && unzip -q ../proto.apk && mv AndroidManifest.xml manifest/ && cp ../classes.dex dex/)
  (cd "$M" && zip -q -r -D ../base.zip .)
  printf '{"compression":{"uncompressedGlob":["**/*.jpg","**/*.png","**/*.woff2","**/*.pdf"]}}' > "$STAGE/bundle.json"
  java -jar "$BT" build-bundle --modules="$STAGE/base.zip" --config="$STAGE/bundle.json" --output="$AAB" 2>&1 | grep -v JAVA_OPTIONS | grep -v '^Picked up' || true
  jarsigner -sigalg SHA256withRSA -digestalg SHA-256 -keystore "$KS" -storepass "$PASS" "$AAB" fakhri > /dev/null
  jarsigner -verify "$AAB" 2>&1 | grep -q 'jar verified' && ls -la "$AAB" || { echo "the app bundle did not verify" >&2; exit 1; }
fi
