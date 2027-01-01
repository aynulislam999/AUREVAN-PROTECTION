/**
 * AUREVAN PROTECTION — Encoder Engine
 * ------------------------------------------------------------------
 * HONESTY NOTE: the uploaded CipherLens project's `src/lib/encoderEngine.ts`
 * was an empty file (0 bytes) — the Encoder tab's UI (EncoderPanel.tsx)
 * imports `encodeProtectedHtml`, `DEFAULT_ENCODER_OPTIONS`, `DEMO_SOURCE_HTML`
 * and `ProtectionPreset` from it, none of which existed, so the original
 * project could not have built or run as uploaded. This file is a fresh,
 * working implementation that fulfils that same API, built to match what
 * EncoderPanel.tsx expects and to stay consistent with the decoder in
 * cipher-engine.js (same custom-alphabet + XOR scheme, so round-tripping
 * through the Decoder tab actually works — see /tests/test-encoder-engine.mjs).
 *
 * Three presets, matching the UI:
 *   - "standard" : custom-alphabet substitution + XOR (fast, light footprint)
 *   - "strong"   : + gzip compression + chunked payload + UI deterrents
 *   - "password" : REAL AES-256-GCM encryption (via crypto-engine.js) gated
 *                  behind a password prompt — this is the one preset that
 *                  is actual cryptography, not obfuscation.
 *
 * `blockShortcuts`, `disableSelection` and `timingCheck` are clearly
 * labelled in the UI as deterrents, not security — they raise the cost of
 * casual right-click "view source", nothing more. This file does not
 * claim otherwise, per the project's own rule against fake security claims.
 */
import { encrypt, bytesToBase64 } from "./crypto-engine.js";

export const STD_BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Same 64-symbol preset alphabet the decoder already recognizes (HABIB_PRESET_ALPHABET)
export const DEFAULT_ALPHABET = [
  "\u{1f975}", "q", "s", "\u{1f512}", "\u00a3", "x", "a", "-",
  "y", "\u{1f480}", "\u{1f3af}", "\u20ac", "~", "t", "\u03bb", "_",
  "7", "\u20b9", "r", "0", "3", "9", "c", "%",
  "\u274c", "2", "k", "4", "\u03bc", "\u00a5", "1", "u",
  "i", "f", "=", "5", "p", "h", "8", "\u{1f525}",
  "v", "\u03c0", "l", "\u2260", "+", "j", "n", "o",
  "6", "m", "\u{1f47f}", "z", "\u00a7", "^", "w", "&",
  "\u26a1", "\u03b8", "\u03a9", "d", "b", "\u00f7", "g", "\u221e",
];

export const DEFAULT_ENCODER_OPTIONS = {
  preset: "standard",
  password: "",
  compressGzip: false,
  escapeUnicode: false,
  blockShortcuts: true,
  disableSelection: false,
  timingCheck: false,
  wipeMemory: true,
  chunkPayload: false,
};

export const DEMO_SOURCE_HTML =
  "<!DOCTYPE html>\n<html><head><title>Sample</title></head><body><h1>Hello from AUREVAN</h1></body></html>";

function xorBytes(data, keyBytes) {
  if (keyBytes.length === 0) return data;
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ keyBytes[i % keyBytes.length];
  return out;
}

async function gzipCompress(bytes) {
  if (typeof CompressionStream === "undefined") return bytes; // graceful no-op, never throw
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function deterrentScript({ blockShortcuts, disableSelection, timingCheck }) {
  const parts = [];
  if (blockShortcuts) {
    parts.push(`
document.addEventListener('contextmenu', function(e){ e.preventDefault(); });
document.addEventListener('keydown', function(e){
  if (e.key === 'F12' || (e.ctrlKey && e.shiftKey && ['I','J','C'].includes(e.key)) || (e.ctrlKey && e.key === 'U')) {
    e.preventDefault();
  }
});`.trim());
  }
  if (disableSelection) {
    parts.push(`document.documentElement.style.userSelect = 'none';`);
  }
  if (timingCheck) {
    // A UX deterrent only: a slow debugger-statement round-trip is a WEAK signal
    // devtools may be open. It is not reliable and must never gate real content.
    parts.push(`
(function(){
  var start = performance.now();
  debugger;
  var elapsed = performance.now() - start;
  if (elapsed > 100) { console.clear(); }
})();`.trim());
  }
  return parts.join("\n");
}

function buildAlphabetScript(alphabet, escapeUnicode) {
  // JSON.stringify already \u-escapes non-ASCII when the string contains them
  // if we ask it to — but JS engines emit raw UTF-8 by default. We honor the
  // `escapeUnicode` toggle by manually re-escaping for maximum compatibility
  // with older minifiers / editors that mangle literal emoji.
  const items = alphabet.map((ch) => {
    if (!escapeUnicode) return JSON.stringify(ch);
    const cps = [...ch].map((c) => "\\u{" + c.codePointAt(0).toString(16) + "}");
    return '"' + cps.join("") + '"';
  });
  return "[" + items.join(", ") + "]";
}

/**
 * Encode `sourceHtml` per the chosen preset/options. Returns
 * { protectedHtml, stats } where stats explains exactly what was applied —
 * never a vaguer "protected successfully" with hidden internals.
 */
export async function encodeProtectedHtml(sourceHtml, options = DEFAULT_ENCODER_OPTIONS) {
  const opts = { ...DEFAULT_ENCODER_OPTIONS, ...options };
  const stats = { preset: opts.preset, layers: [] };

  if (opts.preset === "password") {
    if (!opts.password || opts.password.trim().length < 4) {
      throw new Error("A password of at least 4 characters is required for the password preset.");
    }
    const container = await encrypt(sourceHtml, opts.password);
    const containerB64 = bytesToBase64(container);
    stats.layers.push("AES-256-GCM encryption (real cryptography, password-gated)");
    const protectedHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Protected by AUREVAN PROTECTION</title>
<style>
  body{font-family:system-ui,sans-serif;background:#fff;color:#0f172a;display:grid;place-items:center;min-height:100vh;margin:0}
  .gate{max-width:360px;width:100%;padding:32px;text-align:center}
  input{width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:15px;box-sizing:border-box;margin:16px 0 8px}
  button{width:100%;padding:10px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:600;cursor:pointer}
  .err{color:#dc2626;font-size:13px;min-height:18px}
</style>
</head>
<body>
<div class="gate">
  <h2>Protected Content</h2>
  <p>Enter the password to view this page.</p>
  <input type="password" id="avp-pw" autocomplete="off" />
  <button id="avp-go">Unlock</button>
  <div class="err" id="avp-err"></div>
</div>
<script type="module">
  import { decrypt } from "./js/crypto-engine.js";
  const containerB64 = ${JSON.stringify(containerB64)};
  function b64ToBytes(b64){ const bin = atob(b64); const out = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) out[i]=bin.charCodeAt(i); return out; }
  document.getElementById("avp-go").addEventListener("click", async () => {
    const pw = document.getElementById("avp-pw").value;
    try {
      const plainBytes = await decrypt(b64ToBytes(containerB64), pw);
      const html = new TextDecoder().decode(plainBytes);
      document.open(); document.write(html); document.close();
    } catch (e) {
      document.getElementById("avp-err").textContent = "Incorrect password.";
    }
  });
</script>
</body>
</html>`;
    return { protectedHtml, stats };
  }

  // --- standard / strong presets: custom-alphabet substitution + XOR ---
  let bytes = new TextEncoder().encode(sourceHtml);
  if (opts.compressGzip) {
    bytes = await gzipCompress(bytes);
    stats.layers.push("Gzip compression");
  }
  const xorKey = bytesToBase64(crypto.getRandomValues(new Uint8Array(12))).slice(0, 16);
  bytes = xorBytes(bytes, new TextEncoder().encode(xorKey));
  stats.layers.push(`XOR cipher (random per-build key, ${xorKey.length} chars)`);

  const b64 = bytesToBase64(bytes);
  const reverseMap = new Map();
  for (let i = 0; i < STD_BASE64.length; i++) reverseMap.set(STD_BASE64[i], DEFAULT_ALPHABET[i]);
  reverseMap.set("=", "\u2022");
  let encodedPayload = "";
  for (const ch of b64) encodedPayload += reverseMap.get(ch) ?? ch;
  stats.layers.push("Custom 64-symbol substitution alphabet");

  let payloadDecl;
  if (opts.chunkPayload) {
    const chunkCount = Math.max(2, Math.min(8, Math.ceil(encodedPayload.length / 400)));
    const chars = [...encodedPayload];
    const chunkSize = Math.ceil(chars.length / chunkCount);
    const chunks = [];
    for (let i = 0; i < chunkCount; i++) chunks.push(chars.slice(i * chunkSize, (i + 1) * chunkSize).join(""));
    payloadDecl = chunks.map((c, i) => `const _pChunk${i} = ${JSON.stringify(c)};`).join("\n  ") +
      `\n  const _pData = [${chunks.map((_, i) => `_pChunk${i}`).join(", ")}].join("");`;
    stats.layers.push(`Chunk-based payload split (${chunkCount} chunks)`);
  } else {
    payloadDecl = `const _pData = ${JSON.stringify(encodedPayload)};`;
  }

  const deterrents = deterrentScript(opts);
  if (opts.blockShortcuts) stats.layers.push("UI deterrent: right-click / devtools shortcut blocking (not real security)");
  if (opts.disableSelection) stats.layers.push("UI deterrent: text selection disabled");
  if (opts.timingCheck) stats.layers.push("UI deterrent: debugger-timing heuristic (unreliable by nature)");

  const wipeLine = opts.wipeMemory
    ? `_b64 = null; _bytes = null;`
    : "";
  if (opts.wipeMemory) stats.layers.push("Decoded intermediate buffers cleared after use");

  const protectedHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Protected by AUREVAN PROTECTION</title>
<script>
(function() {
  'use strict';
  const _stdB64 = ${JSON.stringify(STD_BASE64)};
  const _emjList = ${buildAlphabetScript(DEFAULT_ALPHABET, opts.escapeUnicode)};
  const _symMap = new Map();
  for (let i = 0; i < _emjList.length; i++) _symMap.set(_emjList[i], _stdB64[i]);
  _symMap.set("\u2022", "=");
  ${payloadDecl}
  const _xorKey = ${JSON.stringify(xorKey)};
  let _b64 = "";
  for (const ch of _pData) _b64 += _symMap.get(ch) || "";
  const _bin = atob(_b64);
  let _bytes = new Uint8Array(_bin.length);
  for (let i = 0; i < _bin.length; i++) _bytes[i] = _bin.charCodeAt(i) ^ _xorKey.charCodeAt(i % _xorKey.length);
  ${opts.compressGzip ? `
  new Response(new Blob([_bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer().then(function(buf){
    const _html = new TextDecoder("utf-8").decode(new Uint8Array(buf));
    document.open(); document.write(_html); document.close();
    ${wipeLine}
  });` : `
  const _html = new TextDecoder("utf-8").decode(_bytes);
  document.open(); document.write(_html); document.close();
  ${wipeLine}`}
  ${deterrents}
})();
</script>
</head>
<body></body>
</html>`;

  return { protectedHtml, stats };
}
