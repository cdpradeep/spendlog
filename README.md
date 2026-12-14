# Spendlog

A private expense log for your iPhone. You tap an amount, tap a category, and it is saved.
There are no accounts, no logins and no servers. Everything is stored on the phone.

Categories, in your order: Bills, Entertainment, Fees, Food and drinks, Groceries, Health,
Investment, Loan, Online, Shopping, Sports, Travel/Fuel.

## What it does

- **Add in two taps.** Type the amount on the built-in keypad, then tap a category. It saves
  straight away, with an Undo.
- **Paste SMS.** Paste a bank or UPI text and Spendlog reads the amount and the shop, then
  suggests a category. It skips one-time codes, money received, and balance or limit figures.
  It learns: if you file "Amazon" under Online once, it suggests Online next time.
- **Home, History, Insights.** Month total, daily average, budget meter, search, category
  filters, a category breakdown and a daily chart.
- **Backups.** Export a spreadsheet (CSV), back up everything (JSON), restore on a new phone.
- Works offline. Light and dark mode. Indian rupees by default, with a few other currencies.

## Install on your iPhone

iPhone only installs web apps that come from an https address, so the app files have to sit
on a web host once. The host only ever holds the app itself. Your expenses never leave the phone.

### Free way: GitHub Pages (about 10 minutes, all from the phone)

1. Save `Spendlog.zip` to the Files app, then tap it to unzip it. You get a folder called `Spendlog`.
2. In Safari, sign in at github.com (a free account is fine). Tap **+**, then **New repository**.
   Name it `spendlog`, choose **Public** (free accounts need this for Pages), tap **Create repository**.
   The repository will hold only the app's code, never your data.
3. Tap **uploading an existing file** (or **Add file**, then **Upload files**). Choose every file
   inside the `Spendlog` folder, not the folder itself, so `index.html` sits at the top.
   Tap **Commit changes**.
4. Go to **Settings**, then **Pages**. Under Build and deployment choose **Deploy from a branch**,
   branch **main**, folder **/ (root)**, then **Save**. Wait a minute or two.
5. In Safari, open `https://YOUR-USERNAME.github.io/spendlog/`.
6. Tap **Share**, then **Add to Home Screen**. On iOS 26, leave **Open as Web App** switched on.
   Tap **Add**.
7. From now on, always open Spendlog from its Home Screen icon.

Any static host works the same way (Cloudflare Pages, Netlify, your own server). Upload the
files as they are. There is no build step. Every path is relative, so a sub-folder is fine.

**Keep the address the same.** The app's data belongs to its exact web address. If you rename
the repository or move to another host, the app on your phone becomes a new, empty app. Make
a backup first (Settings, Back up everything), then restore it in the new one.

**Open it from the icon, not from Safari.** The Home Screen app and Safari keep separate
storage, so an expense added in a Safari tab will not show up in the app.

## Log from text messages

iOS does not let any app read your messages. The only thing that can react to an incoming text
is a Shortcuts automation. So the setup is: an automation notices the text and copies it, you
open Spendlog and tap **Paste SMS**, and Spendlog does the reading.

The Shortcuts Message trigger accepts one phrase, so make **one automation per word**. The six
words are `sent`, `debit`, `deduct`, `payment`, `spent`, `purchase`. In Spendlog, open
Settings to find the same steps, a Copy button for the link, and the words as tap-to-copy chips.

For each word:

1. Open **Shortcuts**, go to **Automation**, tap **New Automation**, then choose **Message**.
2. Next to **Message Contains**, type the word. Leave Sender empty.
3. Choose **Run Immediately** (or turn off **Ask Before Running**). If your iOS does not offer
   that for Messages, it shows a banner that you tap each time a text matches.
4. Add the action **Copy to Clipboard** and set its input to **Shortcut Input**.
5. Add the action **Open URLs** and paste `webapp://YOUR-USERNAME.github.io/spendlog/`
   (Settings in Spendlog shows your exact link with a Copy button).
6. Save. Repeat for the next word.

When a matching text arrives, Spendlog opens, usually on the Add screen. Tap **Paste SMS**, then
tap the small **Paste** button that iOS shows. iOS asks for that tap every time, by design. The
amount is filled in, a category is suggested (dashed outline), and one tap on a category saves it.

**Good to know**

- The `webapp://` link is a community trick, not an official Apple feature. People report that it
  fails on iOS 26 with a "Safari cannot open the page" error, and I could not test it on a real
  iPhone. If it fails for you, delete the **Open URLs** action. The text is still copied, so open
  Spendlog from its icon and tap **Paste SMS**.
- Do not use a normal `https://` link in Open URLs. It opens in Safari, which has separate
  storage from the Home Screen app.
- Each matching text replaces whatever was on your clipboard.
- Words like "payment" and "sent" also appear in offers and one-time codes. Spendlog tells you
  when a text looks like a code or money received, and you can just close the sheet.
- Read the amount before you save. The reader is tested on 32 sample messages written in the
  style of Indian bank and UPI alerts, but real messages vary.
- Optional tidy-up: build the two actions once as a normal shortcut named "Log to Spendlog", then
  give each automation a single **Run Shortcut** action with the input set to **Shortcut Input**.
  Changing the link later means editing one place. If pasted text comes out empty, go back to
  putting the two actions inside each automation.

**Launch links for power users.** Spendlog also reads these from its address, then clears them:
`?add=1` opens the Add screen, `?amount=250`, `?note=Lunch`, `?cat=food` prefill it, and
`?sms=` takes URL-encoded message text. Category ids are `bills`, `entertainment`, `fees`,
`food`, `groceries`, `health`, `investment`, `loan`, `online`, `shopping`, `sports`, `travel`.
iOS may drop the part after the address when it starts the app from closed, so the clipboard
route above is the one to rely on.

## Your data

- Stored in the app's own database on the phone (IndexedDB). Amounts are kept as whole paise,
  so totals never drift.
- Deleting the Spendlog icon, or clearing website data, deletes the log. Back up now and then.
  Once you have 20 or more entries, Spendlog reminds you if you have never backed up or your last
  backup is over a month old. "Remind me later" snoozes it for a week.
- **Export as spreadsheet (CSV)** opens in Numbers or Excel. Columns: Date, Time, Amount,
  Currency, Category, Note.
- **Back up everything (JSON)** saves entries, learned merchants and settings to one file.
  Save it to Files or iCloud Drive yourself if you want a copy off the phone.
  **Restore from a backup** merges it in, and importing the same file twice does not duplicate.
- **Erase everything** asks you to confirm, then clears the log, learned merchants and settings.

## Privacy

- No network requests after the first load. The code contains no network calls and no links to
  other sites, and the page's security policy stops scripts from opening outgoing connections
  (`connect-src 'none'`).
- No analytics, no ads, no third-party fonts or scripts. The fonts are bundled.
- The only thing your web host can see is that the app's files were downloaded.

## Updating the app

Change the files on your host, and in `sw.js` change `VERSION` (for example to
`spendlog-v1.0.1`). Then open Spendlog twice on the phone: the first open fetches the new
version, the second one runs it. Without a new `VERSION` the phone keeps serving the old files.

## Limits

- Twelve fixed categories. To rename or add one, edit `CATEGORIES` in `data.js`.
- One currency at a time. Changing it only changes the symbol; amounts are not converted.
- No background logging. A web app cannot read texts or run on its own. A native iPhone app
  (SwiftUI with App Intents) could take the text straight from the automation, with no clipboard
  step, but it needs a Mac with Xcode to build.
- The first install needs internet and an https address. After that it works offline.

## How it was tested

Automated checks in desktop Chrome at iPhone size (390 by 844, plus 375 by 667 and tablet
width): adding, editing, deleting and undo, search and filters, the reader on 32 messages,
paste and launch links, CSV and JSON export, restore and de-duplication, offline start,
dark mode, tap-target sizes, and that no request leaves the page. I could not run it on a
real iPhone, so Add to Home Screen, the Paste button, the share sheet and the `webapp://`
link are untested.

## Files

`index.html`, `styles.css`, `app.js` (screens), `data.js` (categories, money and date helpers),
`db.js` (storage), `sms.js` (message reader), `sw.js` (offline cache), `manifest.webmanifest`,
four PNG icons, `slab-500.woff2`, `slab-700.woff2`, `FONT-LICENSE.txt`.

Numerals and headings use Zilla Slab, licensed under the SIL Open Font License 1.1.
