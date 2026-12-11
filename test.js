/*
 * Checks for BE Barcode Scanner. Run: node test.js
 * Loads scanner.js into a fake browser (no camera, no library) and checks
 * what it accepts, where it sends a code, and what the page allows.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let failed = 0, passed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('PASS  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (detail !== undefined ? '\n      ' + detail : '')); }
}

const JS = fs.readFileSync(path.join(__dirname, 'scanner.js'), 'utf8');
const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const EXEC = 'https://script.google.com/macros/s/AKfycbTESTtestTESTtestTESTtest/exec';

function browser(opts) {
  opts = opts || {};
  const posted = [], replaced = [];
  const nodes = {};
  const node = id => nodes[id] || (nodes[id] = { id, textContent: '', className: '', hidden: false, addEventListener() {} });
  const win = {
    opener: opts.opener === undefined ? null : opts.opener,
    close() { win.closed = true; },
    __Html5QrcodeLibrary__: undefined
  };
  if (win.opener) win.opener.postMessage = (data, target) => posted.push({ data, target });
  const ctx = {
    window: win,
    document: { getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } },
    location: { hash: opts.hash || '', replace: u => replaced.push(u) },
    navigator: {},
    setTimeout: fn => fn(), Date, console
  };
  vm.runInNewContext(JS, ctx, { filename: 'scanner.js' });
  ctx.document.getElementById = node;
  return { S: ctx.BEScanner, posted, replaced, nodes, win };
}

console.log('\nWHAT IT ACCEPTS\n');
{
  const { S } = browser();
  check('an EAN-13 and a UPC are barcodes', S.cleanCode('4006381333931') === '4006381333931' && S.cleanCode(' 0 12345 67890 5 ') === '012345678905');
  check('a script, a formula or two letters are not', S.cleanCode('<script>') === '' && S.cleanCode('=1+1') === '' && S.cleanCode('ab') === '');
  check('the return address must be a script.google.com /exec address',
    S.returnUrlFrom('#return=' + encodeURIComponent(EXEC)) === EXEC &&
    S.returnUrlFrom('#return=' + encodeURIComponent('https://evil.example/exec')) === '' &&
    S.returnUrlFrom('#return=' + encodeURIComponent('https://script.google.com.evil.example/macros/s/AKfycbTESTtestTESTtestTESTtest/exec')) === '' &&
    S.returnUrlFrom('#return=' + encodeURIComponent(EXEC + '?x=1')) === '' &&
    S.returnUrlFrom('#return=' + encodeURIComponent('javascript:alert(1)')) === '' &&
    S.returnUrlFrom('') === '');
}

console.log('\nWHERE A CODE GOES\n');
{
  const b = browser({ opener: { closed: false } });
  check('one read is not enough', b.S.onRead('4006381333931', 1000) === '' && b.posted.length === 0);
  check('a different code starts again', b.S.onRead('4006381333930', 1100) === '' && b.posted.length === 0);
  check('two reads too far apart do not count', b.S.onRead('4006381333930', 5000) === '' && b.posted.length === 0);
  check('the same code twice in a row goes to the tab that opened the scanner',
    b.S.onRead('4006381333930', 5500) === 'opener' && b.posted.length === 1 &&
    b.posted[0].data.type === 'be-barcode' && b.posted[0].data.code === '4006381333930', JSON.stringify(b.posted));
  check('then the scanner tab closes', b.win.closed === true);
  check('nothing more is sent after that', b.S.onRead('4006381333930', 5600) === '' && b.posted.length === 1);

  const r = browser({ hash: '#return=' + encodeURIComponent(EXEC) });
  check('with no opener, the supply page is opened with the code',
    r.S.deliver('012345678905') === 'return' && r.replaced[0] === EXEC + '?tab=supplies&code=012345678905', JSON.stringify(r.replaced));
  const gone = browser({ opener: { closed: true }, hash: '#return=' + encodeURIComponent(EXEC) });
  check('a closed opener counts as no opener', gone.S.deliver('012345678905') === 'return' && gone.posted.length === 0);

  const n = browser({ hash: '#return=' + encodeURIComponent('https://evil.example/') });
  check('with no opener and no good return address, the code is only shown',
    n.S.deliver('012345678905') === 'none' && n.replaced.length === 0 && /type it in the search box/.test(n.nodes.msg.textContent));
}

console.log('\nWHAT THE PAGE ALLOWS\n');
{
  const csp = (/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(HTML) || [])[1] || '';
  check('the page makes no network requests of its own (connect-src none)', /connect-src 'none'/.test(csp), csp);
  check('scripts come only from this site and the two library hosts', /script-src 'self' https:\/\/cdn\.jsdelivr\.net https:\/\/unpkg\.com;/.test(csp) && !/unsafe-eval/.test(csp), csp);
  check('the library is the pinned version with its integrity hash', /html5-qrcode@2\.3\.8/.test(JS) && /sha384-c9d8RFSL\+u3exBOJ4Yp3HUJXS4znl9f\+z66d1y54ig\+ea249SpqR\+w1wyvXz\/lk\+/.test(JS));
  check('search engines are asked not to list it', /name="robots" content="noindex, nofollow"/.test(HTML));
  check('nothing is stored', !/localStorage|sessionStorage|document\.cookie|indexedDB/.test(JS));
  check('no address of the supply page is in this public repository', !/AKfycb/.test(JS + HTML));
}

console.log('\n' + (failed ? failed + ' failed, ' : '') + passed + ' passed.');
process.exit(failed ? 1 : 0);
