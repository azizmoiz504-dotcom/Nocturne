# Connect your WhatsApp bot to the stock list

Give this file to Claude Code on the computer that runs your bot. The bot sends each supplier LPO
(your order to a supplier) to the stock sheet. The items then show in the app as **on the way**.
Stock goes **up** only when the warehouse taps what actually arrived (part deliveries are fine).

## What the bot needs
- **The web app link**: from "Stock app > Set up" (looks like `https://script.google.com/macros/s/.../exec`).
- **The bot key**: from "Stock app > Show the bot key". Keep it in the bot's own settings (an env file),
  never in code you share, never in a WhatsApp message.

## The one call
Send an HTTP **POST** to the web app link. Body is JSON, sent as `Content-Type: text/plain`.
Follow redirects (Google answers with a redirect first; most tools do this with one setting,
for example `curl -L`, Python `requests` does it by itself).

```json
{
  "op": "lpo",
  "key": "<the bot key>",
  "lpo": {
    "no": "LPO-1234",
    "supplier": "Supplier name",
    "section": "bam",
    "lines": [
      { "text": "Kapusi bar 10 inch", "qty": 200 },
      { "text": "Clips and wedge set 1.0 mm", "qty": 50, "key": "bam:SGS6311" }
    ]
  }
}
```

- `no`: the LPO number. The same number sent twice is saved once.
- `section`: `bam` (Bait Al Maqdis), `me` (Electrical Items) or `mabrook` (Oil Field Items).
- `lines`: up to 300. `text` is the item as written on the LPO, `qty` a whole number above 0.
- `key` is optional. Leave it out if unsure: the warehouse matches the line to the right product
  in the app the first time it arrives.

## Answers
- `{"ok": true, "lines": 2}`: saved.
- `{"ok": true, "already": true}`: that LPO number was already saved. Nothing changed.
- `{"ok": false, "error": "key"}`: wrong bot key.
- `{"ok": false, "error": "..."}`: something else is missing; the text says what.

## Test it
```
curl -L -H 'Content-Type: text/plain' --data '{"op":"lpo","key":"KEY","lpo":{"no":"TEST-1","supplier":"Test","section":"bam","lines":[{"text":"Test item","qty":1}]}}' 'LINK'
```
Then open the app with the warehouse PIN: **Stock > Goods arrived** shows TEST-1.
