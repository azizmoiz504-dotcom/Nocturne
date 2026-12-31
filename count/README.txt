Al Quoz Stock app v3 (thread "Count the Al Quoz shop stock", 01-01). Publish this whole folder byte-for-byte as /count/ on ftoolsuae.com (replace everything in /count/).
- index.html + app.css + app.js = the app (staff count by voice/tap per rack and shelf; Shop map; Find; In/Out; Boss). boss.html only redirects to ./?mode=boss.
- Uses the site's ../js/data.js, ../js/choices.js, ../assets/products/.
- shop.enc.js = shop item names only (no prices/qty), AES-GCM, 128-bit key that exists only in the staff link (#k=...).
- No prices, no stock numbers on the server. Boss opens ../private/al-quoz-bought-and-prices.json on his phone.
- noindex, NOT linked from any page, NOT in sitemap.xml. NEVER publish ../private/ or ../tools/.
