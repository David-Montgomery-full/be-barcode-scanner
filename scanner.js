/*
 * BE Barcode Scanner (added December 11, 2026).
 *
 * Reads a product barcode from the phone's live camera and hands it to the
 * Supply Request page (the Supplies tab of the cleaning checklist, an Apps
 * Script web app in general-operations-projects/cleaning-checklist). That
 * page cannot use the camera itself: Google's frame around every Apps Script
 * page leaves "camera" out of its allow list. So its Scan button opens this
 * page in a new tab.
 *
 * When a barcode has been read the same way twice in a row, it is sent back:
 *   1. to the tab that opened this one, with postMessage({ type: 'be-barcode',
 *      code }); the supply page takes it only from this page's origin. Then
 *      this tab closes.
 *   2. if that tab is gone, by opening the address after #return= with
 *      ?tab=supplies&code= added. Only a script.google.com /exec address is
 *      followed, so this page cannot be used to send people elsewhere.
 *   3. otherwise the code is shown, to type into the supply page's search box.
 *
 * Nothing is stored and nothing is sent anywhere else: the page holds no
 * company data, and its Content-Security-Policy allows no network requests.
 * The camera library is html5-qrcode 2.3.8, the same pinned file and
 * integrity hash the supply page uses for photos.
 */
var BEScanner = (function () {
  'use strict';

  var LIBS = ['https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js',
              'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'];
  var SRI = 'sha384-c9d8RFSL+u3exBOJ4Yp3HUJXS4znl9f+z66d1y54ig+ea249SpqR+w1wyvXz/lk+';
  var FORMATS = ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'CODE_128', 'CODE_39', 'CODE_93', 'ITF', 'CODABAR', 'QR_CODE'];
  var RETURN_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,120}\/exec$/;
  var CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$/;
  var SAME_READ_MS = 2000;   // a code counts when read twice within this time

  var scanner = null, running = false, done = false, last = '', lastAt = 0;

  /** The supply page's address from "#return=...", or '' if it is not a script.google.com /exec address. */
  function returnUrlFrom(hash) {
    var m = /(?:^#|&)return=([^&]*)/.exec(String(hash || ''));
    if (!m) return '';
    var url = '';
    try { url = decodeURIComponent(m[1]); } catch (e) { return ''; }
    return RETURN_RE.test(url) ? url : '';
  }

  /** A barcode as the supply page accepts it, or ''. */
  function cleanCode(raw) {
    var t = String(raw == null ? '' : raw).replace(/\s+/g, '');
    return CODE_RE.test(t) ? t : '';
  }

  function el(id) { return document.getElementById(id); }
  function say(text, kind) { var m = el('msg'); m.textContent = text; m.className = kind || ''; }
  function showAgain(on) { el('again').hidden = !on; }

  /** Sends the code back. Returns 'opener', 'return' or 'none' (for the tests). */
  function deliver(code) {
    var op = null;
    try { op = window.opener; } catch (e) { op = null; }
    if (op && !op.closed) {
      try {
        op.postMessage({ type: 'be-barcode', code: code }, '*');
        say('Read ' + code + '. It is on the supply page now.', 'ok');
        setTimeout(function () {
          try { window.close(); } catch (e) {}
          setTimeout(function () { say('Read ' + code + '. Go back to the supply page tab to see it.', 'ok'); showAgain(true); }, 600);
        }, 500);
        return 'opener';
      } catch (e) { /* fall through */ }
    }
    var back = returnUrlFrom(location.hash);
    if (back) {
      say('Read ' + code + '. Opening the supply page…', 'ok');
      location.replace(back + '?tab=supplies&code=' + encodeURIComponent(code));
      return 'return';
    }
    say('Read ' + code + '. Go back to the supply page and type it in the search box.', 'ok');
    showAgain(true);
    return 'none';
  }

  /** Every frame the library decodes. A code is taken when read the same way twice in a row. */
  function onRead(text, now) {
    if (done) return '';
    var code = cleanCode(text);
    if (!code) return '';
    now = now || Date.now();
    if (code !== last || now - lastAt > SAME_READ_MS) { last = code; lastAt = now; return ''; }
    done = true;
    try { if (navigator.vibrate) navigator.vibrate(120); } catch (e) {}
    stop();
    return deliver(code);
  }

  function stop() {
    if (scanner && running) {
      running = false;
      try { scanner.stop().catch(function () {}); } catch (e) {}
    }
  }

  function loadLib(ok, bad) {
    if (window.__Html5QrcodeLibrary__) return ok(window.__Html5QrcodeLibrary__);
    var i = 0;
    (function next() {
      if (i >= LIBS.length) return bad();
      var s = document.createElement('script');
      s.src = LIBS[i++]; s.integrity = SRI; s.crossOrigin = 'anonymous';
      s.onload = function () { if (window.__Html5QrcodeLibrary__) ok(window.__Html5QrcodeLibrary__); else next(); };
      s.onerror = next;
      document.head.appendChild(s);
    })();
  }

  function start() {
    done = false; last = ''; lastAt = 0;
    showAgain(false);
    say('Starting the camera…');
    loadLib(function (L) {
      if (!scanner) {
        var F = L.Html5QrcodeSupportedFormats;
        scanner = new L.Html5Qrcode('reader', {
          formatsToSupport: FORMATS.map(function (k) { return F[k]; }).filter(function (f) { return f !== undefined; }),
          verbose: false,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true }
        });
      }
      scanner.start({ facingMode: 'environment' },
        { fps: 10, qrbox: function (w, h) { return { width: Math.floor(w * 0.9), height: Math.max(80, Math.floor(Math.min(w, h) * 0.45)) }; } },
        function (text) { onRead(text); }, function () {})
        .then(function () { running = true; say('Point the camera at the barcode and hold still. It reads it by itself.'); })
        .catch(function () {
          running = false;
          say('The camera did not start. Allow the camera for this page in the browser, then tap Scan again. ' +
              'Or close this tab and use "Take a photo of it" on the supply page.', 'bad');
          showAgain(true);
        });
    }, function () {
      say('The scanner could not load. Check the internet connection, or type the item in the supply page\'s search box.', 'bad');
      showAgain(true);
    });
  }

  function boot() {
    el('again').addEventListener('click', start);
    el('close').addEventListener('click', function () {
      stop();
      try { window.close(); } catch (e) {}
      setTimeout(function () { say('You can close this tab now.'); showAgain(true); }, 400);
    });
    start();
  }

  return { returnUrlFrom: returnUrlFrom, cleanCode: cleanCode, onRead: onRead, deliver: deliver, boot: boot };
})();

if (typeof document !== 'undefined' && document.getElementById && document.getElementById('reader')) BEScanner.boot();
