# BE Barcode Scanner

A one-page live barcode scanner for Beyond Exercise's Supply Request page.
Added December 11, 2026. Dave's words: "id prefer a live autocapture of the
barcode itself", and he chose a public GitHub page to host it.

Address: https://david-montgomery-full.github.io/be-barcode-scanner/

## Why it is separate

The Supply Request page is the Supplies tab of the cleaning checklist, an
Apps Script web app (`general-operations-projects/cleaning-checklist`, in
the private repository). Google shows every Apps Script page inside its own
frame, and that frame does not allow the camera: "camera" is not in its
allow list (checked on the live page on December 8 and December 11, 2026).
So the supply page can only read a barcode from a photo. This page runs
outside Google's frame, where the browser allows the live camera.

GitHub Pages serves only public repositories on the organization's free
plan, so this repository is public. It holds no company data, no addresses
of staff pages and no keys.

## How it works

1. On the supply page, a person taps **Scan a barcode**. The page opens this
   one in a new tab, with its own address after `#return=`. The part after
   `#` is never sent to GitHub.
2. This page starts the rear camera and reads the barcode by itself. It
   takes a code only when it reads the same code twice in a row, within
   two seconds, so that a misread is not sent.
3. It sends the code back to the supply page with
   `postMessage({ type: 'be-barcode', code })` and closes its tab. The supply
   page accepts that message only from `https://david-montgomery-full.github.io`.
4. If the supply page's tab is gone, it opens the `#return=` address with
   `?tab=supplies&code=` added. It follows only a
   `https://script.google.com/macros/s/.../exec` address, so the page cannot
   be used to send people to another site.
5. If there is neither, it shows the code to type into the supply page's
   search box.

The supply page then does what it always did with a barcode: a known
barcode adds one of its item, and a new barcode asks once which item it is.

The camera library is html5-qrcode 2.3.8 from jsDelivr (unpkg as a
fallback), pinned with the same integrity hash the supply page uses. The
page's Content-Security-Policy allows scripts only from this site and those
two hosts, and no network requests of its own. Nothing is stored.

## Files

| File | What it is |
|---|---|
| `index.html` | The page and its Content-Security-Policy |
| `scanner.js` | Camera, reading, and sending the code back |
| `test.js` | Checks; run `node test.js` |

## Changing it

1. Edit, then run `node test.js`.
2. Commit and `git push origin main`. GitHub Pages publishes `main` within
   a minute or two.
3. If the address changes, change `SCANNER_URL` and `SCANNER_ORIGIN` in
   `cleaning-checklist/src/Index.html` (general-operations-projects) and
   deploy the cleaning checklist.
