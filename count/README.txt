Al Quoz stock count pages (built 2026-12-31 by the "Count the Al Quoz shop stock" thread).
Publish this whole folder as /count/ on the Fakhri site (ftoolsuae.com/count/), byte-for-byte.
- index.html = staff counting page (phone). boss.html = owner page that combines the files staff send.
- Needs the site's own ../js/data.js, ../js/choices.js, ../assets/products/ and ../assets/icon-*.png (already on the site).
- noindex, NOT linked from any page, NOT in sitemap.xml. No stock numbers or prices are on the server: counts stay on each phone and travel only as files on WhatsApp.
- sw.js makes it work offline after the first visit (scope /count/ only).
