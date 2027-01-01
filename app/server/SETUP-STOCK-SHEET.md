# Set up the shared stock list (one time, about 5 minutes)

The stock list lives in a Google Sheet in your own Google account. The app talks to it.
Until it is set up, the app still opens with the PINs and works on each phone alone.

1. On a computer, open **sheets.new** (a new Google Sheet). Name it "BAM Stock".
2. Menu **Extensions > Apps Script**. Delete what is in the box.
3. Open the file **fakhri/app/auth/stock-sheet-code.gs** (private: it already knows your three PINs),
   copy everything in it, paste it into the box, and press the save icon.
4. Press **Deploy > New deployment**. Click the gear next to "Select type" and pick **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
   Press **Deploy**. Google asks you to allow it: choose your account, then **Advanced > Go to (unsafe) > Allow**.
   (Google says "unsafe" for every script you write yourself. It only touches this one sheet.)
5. Go back to the sheet and reload the page. A new menu **Stock app** appears at the top.
6. Press **Stock app > Set up**. It makes the pages (Stock, Log, Incoming, Orders, People) and shows a link.
7. Send that link to Claude in the app thread. Claude puts it inside the app and sends a new APK.
   (Or paste it yourself: log in with the owner PIN, **Stock > Stock list link**, then **Test**.)

That's all. To add or remove a person later: owner PIN, **Stock > People and PINs**.

For the WhatsApp bot: **Stock app > Show the bot key** shows a secret key. Give it only to your bot
(see BOT-GUIDE.md). Never send it in a group. If it leaks, press **Stock app > New bot key**.
