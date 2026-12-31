Al Quoz stock count pages (thread "Count the Al Quoz shop stock", 12-31). Publish this whole folder byte-for-byte as /count/ on ftoolsuae.com.
- index.html = staff counting page (phone). boss.html = owner page that combines the files staff send.
- Uses the site's ../js/data.js, ../js/choices.js, ../assets/products/, ../assets/icon-*.png.
- noindex, NOT linked from any page, NOT in sitemap.xml. Counts stay on each phone and travel only as WhatsApp files.
- v2: lock.js + shop.enc.js = the shop's own 4,045 item names/units/groups from the Al Quoz LPOs (no prices, no quantities), AES-GCM with a random 128-bit key that exists ONLY in the staff link (#k=..., never sent to the server; the page keeps it on the phone and removes it from the address bar).
- Bought amounts and prices are NOT on the site: the owner opens ../private/al-quoz-bought-and-prices.json on boss.html.
- Rebuild: node ../tools/build-enc.mjs <al-quoz-lpos/data.json> <count folder> <private folder> (makes a NEW key: send staff the new link).
- NEVER publish ../private/ or ../tools/.
