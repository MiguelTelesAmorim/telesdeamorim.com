/* Opens the encrypted page on this device. The access code never leaves the browser.
   data.bin: "TDA1" | PBKDF2 iterations (uint32, big endian) | salt (16) | IV (12) | AES-256-GCM ciphertext */
(function () {
  'use strict';
  var STORE = 'page-key';
  var form = document.getElementById('unlock');
  var input = document.getElementById('code');
  var button = document.getElementById('open');
  var keep = document.getElementById('keep');
  var message = document.getElementById('message');
  var saved = document.getElementById('saved');
  var proceed = document.getElementById('continue');
  var file;

  function say(text) { message.textContent = text; }
  function stored() { try { return localStorage.getItem(STORE); } catch (e) { return null; } }
  function store(value) {
    try { if (value) localStorage.setItem(STORE, value); else localStorage.removeItem(STORE); } catch (e) { /* storage is off */ }
  }
  function toBase64(buffer) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buffer))); }
  function fromBase64(text) { return Uint8Array.from(atob(text), function (c) { return c.charCodeAt(0); }); }

  /* Capitals, spaces, hyphens and other punctuation do not matter. */
  function normalise(text) { return text.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  function load() {
    if (!file) {
      file = fetch(form.dataset.src).then(function (response) {
        if (!response.ok) throw new Error('load');
        return response.arrayBuffer();
      }).then(function (buffer) {
        return {
          iterations: new DataView(buffer).getUint32(4),
          salt: new Uint8Array(buffer, 8, 16),
          iv: new Uint8Array(buffer, 24, 12),
          body: new Uint8Array(buffer, 36)
        };
      });
      file.catch(function () { file = null; });
    }
    return file;
  }

  function derive(code, data) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits'])
      .then(function (base) {
        return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: data.salt, iterations: data.iterations }, base, 256);
      });
  }

  function decrypt(bits, data) {
    return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['decrypt']).then(function (key) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.iv }, key, data.body);
    });
  }

  function show(plain) {
    var html = new TextDecoder().decode(plain);
    document.open();
    document.write(html);
    document.close();
  }

  function busy(on) {
    button.disabled = on;
    button.textContent = on ? 'Opening…' : 'Open';
    proceed.disabled = on;
    proceed.textContent = on ? 'Opening…' : 'Continue';
  }

  function showForm() {
    saved.hidden = true;
    form.hidden = false;
  }

  /* getBits: data -> key bits. wrong: what to do when the key does not fit. */
  function open(getBits, remember, wrong) {
    var data, bits;
    say('');
    busy(true);
    load().then(function (d) { data = d; return getBits(d); }).then(function (b) {
      bits = b;
      return decrypt(b, data);
    }).then(function (plain) {
      if (remember) store(toBase64(bits));
      show(plain);
    }).catch(function (error) {
      busy(false);
      if (file && !(error instanceof TypeError)) wrong();
      else say('The page could not be loaded. Check your connection and try again.');
    });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (button.disabled) return;
    var code = normalise(input.value);
    if (!code) { say('Enter the access code.'); input.focus(); return; }
    open(function (data) { return derive(code, data); }, keep.checked, function () {
      say('That code is not right. Check each word and try again.');
      input.focus();
      input.select();
    });
  });
  input.addEventListener('input', function () { say(''); });

  proceed.addEventListener('click', function () {
    open(function () { return fromBase64(stored() || ''); }, false, function () {
      store(null);
      showForm();
      say('The access code has changed. Enter the new one.');
    });
  });
  document.getElementById('forget').addEventListener('click', function () {
    store(null);
    showForm();
    say('This device no longer remembers the code.');
  });

  if (!window.crypto || !crypto.subtle) {
    say('This browser cannot open the page. Update it, or try another one.');
    form.hidden = false;
    button.disabled = true;
  } else if (stored()) {
    saved.hidden = false;
  } else {
    form.hidden = false;
  }
})();
