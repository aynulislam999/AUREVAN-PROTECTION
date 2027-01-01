                                
                 
                     
                
 

                                
             
                
                 
                                       
 

                                       
                      
                       
                                 
                        
                        
                                  
                              
                             
                                
                        
                         
                              
                                 
                                 
                     
                        
                           
                         
                                  
                        
                 
 

export const STD_BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export const HABIB_PRESET_ALPHABET = [
  '\ud83e\udd75', 'q', 's', '\ud83d\udd12', '\u00a3', 'x', 'a', '-',
  'y', '\ud83d\udc80', '\ud83c\udfaf', '\u20ac', '~', 't', '\u03bb', '_',
  '7', '\u20b9', 'r', '0', '3', '9', 'c', '%',
  '\u274c', '2', 'k', '4', '\u03bc', '\u00a5', '1', 'u',
  'i', 'f', '=', '5', 'p', 'h', '8', '\ud83d\udd25',
  'v', '\u03c0', 'l', '\u2260', '+', 'j', 'n', 'o',
  '6', 'm', '\ud83d\udc7f', 'z', '\u00a7', '^', 'w', '&',
  '\u26a1', '\u03b8', '\u03a9', 'd', 'b', '\u00f7', 'g', '\u221e',
];

/**
 * Safely parse a JS string literal (handles \uXXXX, \u{...}, \xXX, escapes).
 */
export function decodeJsStringLiteral(raw        )         {
  // Replace \u{...} first, then \uXXXX, \xXX, and standard single-char escapes
  return raw.replace(
    /\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})|\\(['"\\bfnrtv0])/g,
    (_, uBrace, u4, x2, esc) => {
      if (uBrace) return String.fromCodePoint(parseInt(uBrace, 16));
      if (u4) return String.fromCharCode(parseInt(u4, 16));
      if (x2) return String.fromCharCode(parseInt(x2, 16));
      switch (esc) {
        case 'n':
          return '\n';
        case 'r':
          return '\r';
        case 't':
          return '\t';
        case 'b':
          return '\b';
        case 'f':
          return '\f';
        case 'v':
          return '\v';
        case '0':
          return '\0';
        default:
          return esc;
      }
    }
  );
}

/**
 * Join surrogate pairs cleanly when iterating decoded strings containing emojis.
 */
function parseStringArrayLiteral(arrayBody        )           {
  const items           = [];
  const regex = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g;
  let match                        ;
  while ((match = regex.exec(arrayBody)) !== null) {
    const raw = match[1] ?? match[2] ?? '';
    items.push(decodeJsStringLiteral(raw));
  }
  return items;
}

/**
 * Extract the largest inline <script> block (or return raw input if it's plain JS).
 */
export function extractScriptBlock(input        )         {
  const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let best = '';
  let match                        ;
  while ((match = scriptRegex.exec(input)) !== null) {
    const body = match[1] ?? '';
    if (body.length > best.length) {
      best = body;
    }
  }
  if (best.trim().length > 0) return best;

  // Handle truncated HTML where closing </script> might be missing
  const openIdx = input.search(/<script\b[^>]*>/i);
  if (openIdx !== -1) {
    const gtIdx = input.indexOf('>', openIdx);
    if (gtIdx !== -1) {
      return input.slice(gtIdx + 1);
    }
  }

  return input;
}

/**
 * Extract a potentially concatenated JS string assignment for a variable name.
 */
function extractStringVar(script        , varName        )                                             {
  const declRegex = new RegExp(`(?:const|let|var)\\s+${varName}\\s*=\\s*`, 'm');
  const declMatch = declRegex.exec(script);
  if (!declMatch) return null;

  let pos = declMatch.index + declMatch[0].length;
  const parts           = [];

  while (pos < script.length) {
    // Skip whitespace
    while (pos < script.length && /\s/.test(script[pos])) pos++;
    const quote = script[pos];
    if (quote !== '"' && quote !== "'" && quote !== '`') break;

    pos++;
    let buf = '';
    let closed = false;
    while (pos < script.length) {
      const ch = script[pos];
      if (ch === '\\' && pos + 1 < script.length) {
        buf += ch + script[pos + 1];
        pos += 2;
        continue;
      }
      if (ch === quote) {
        pos++;
        closed = true;
        break;
      }
      buf += ch;
      pos++;
    }
    parts.push(decodeJsStringLiteral(buf));
    if (!closed) break;

    // Check for string concatenation '+'
    let look = pos;
    while (look < script.length && /\s/.test(script[look])) look++;
    if (script[look] === '+') {
      pos = look + 1;
      continue;
    }
    break;
  }

  if (parts.length === 0) return null;
  return { value: parts.join(''), endIndex: pos };
}

/**
 * Decode standard Base64 string to Uint8Array safely without throwing on trailing chars.
 */
export function base64ToBytes(b64        )             {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const padded = clean.length % 4 === 0 ? clean : clean + '='.repeat(4 - (clean.length % 4));
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encode Uint8Array to Base64 string cleanly.
 */
export function bytesToBase64(bytes            )         {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function looksLikeReadableText(text        )          {
  if (!text || text.length < 4) return false;
  let printable = 0;
  const sampleLen = Math.min(text.length, 4000);
  for (let i = 0; i < sampleLen; i++) {
    const code = text.charCodeAt(i);
    if (
      (code >= 32 && code <= 126) ||
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 0x0980 && code <= 0x09ff) || // Bengali
      (code >= 0x00a0 && code <= 0x024f)
    ) {
      printable++;
    }
  }
  return printable / sampleLen > 0.85;
}

export function looksLikeHtml(text        )          {
  const t = text.trimStart().slice(0, 800).toLowerCase();
  return (
    t.startsWith('<!doctype html') ||
    t.startsWith('<html') ||
    t.includes('<head>') ||
    t.includes('<body') ||
    t.includes('<script') ||
    t.includes('<style') ||
    (t.includes('<div') && t.includes('</div>'))
  );
}

export function tryDecodeUtf8(bytes            )         {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return out;
  }
}

export function parseKeyToBytes(keyInput        )             {
  const trimmed = keyInput.trim();
  if (!trimmed) return new Uint8Array();
  if (/^0x[0-9a-fA-F]+$/.test(trimmed)) {
    let hex = trimmed.slice(2);
    if (hex.length % 2 === 1) hex = '0' + hex;
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }
  return new TextEncoder().encode(trimmed);
}

export function xorBytes(data            , key            )             {
  if (key.length === 0) return data;
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = data[i] ^ key[i % key.length];
  }
  return out;
}

export async function inflateBytes(
  data            ,
  format                                    
)                      {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not supported in this browser.');
  }
  const stream = new DecompressionStream(format);
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  await writer.write(copy);
  await writer.close();
  const resp = new Response(stream.readable);
  const buf = await resp.arrayBuffer();
  return new Uint8Array(buf);
}

export function formatHexDump(bytes            , maxBytes = 256)         {
  const limit = Math.min(bytes.length, maxBytes);
  const lines           = [];
  for (let offset = 0; offset < limit; offset += 16) {
    const slice = bytes.subarray(offset, Math.min(offset + 16, limit));
    const hexPart = Array.from(slice)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
    const asciiPart = Array.from(slice)
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');
    lines.push(
      `${offset.toString(16).padStart(6, '0')}  ${hexPart.padEnd(47, ' ')}  ${asciiPart}`
    );
  }
  if (bytes.length > maxBytes) {
    lines.push(`... (${(bytes.length - maxBytes).toLocaleString()} more bytes)`);
  }
  return lines.join('\n');
}

export function formatBytes(num        )         {
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Search trailing script for possible XOR keys or string literals worth surfacing.
 */
function findXorHintKeys(trailing        )           {
  const hints = new Set        ();
  const keyAssignRegex =
    /(?:const|let|var)\s+[a-zA-Z0-9_$]*(?:key|k|pass|secret|seed)[a-zA-Z0-9_$]*\s*=\s*["']([^"'\n]{2,64})["']/gi;
  let m                        ;
  while ((m = keyAssignRegex.exec(trailing)) !== null) {
    hints.add(m[1]);
  }
  const xorNumRegex = /\^\s*(0x[0-9a-fA-F]{1,4}|\d{1,3})\b/g;
  while ((m = xorNumRegex.exec(trailing)) !== null) {
    const val = m[1].startsWith('0x') ? m[1] : `0x${parseInt(m[1], 10).toString(16).padStart(2, '0')}`;
    hints.add(val);
  }
  return Array.from(hints).slice(0, 6);
}

/**
 * Core static analyzer & multi-stage decoder.
 */
export async function analyzeAndDecode(
  input        ,
  fallbackAlphabet           
)                                {
  const layers                  = [];
  const titleMatch = input.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : null;

  const bannerMatch = input.match(/UNBREAKABLE\s+ULTRA\s+CIPHER[^\n]*/i) || input.match(/CIPHER_SIGNATURE:\s*([^\n>]+)/i);
  const bannerSignature = bannerMatch ? bannerMatch[0].replace(/║/g, '').trim() : null;
  const isTruncatedHint = /<truncated\s+\d+\s+bytes>/i.test(input);

  const scriptContent = extractScriptBlock(input);

  // Detect anti-debugger / anti-devtools patterns
  if (/contextmenu|F12|_verifyIntegrity|Debugger Detained/i.test(scriptContent)) {
    layers.push({
      id: 'anti-debug',
      title: 'Anti-DevTools & timing shield',
      detail: 'Context menu, shortcut blockers, and timing traps detected (ignored safely).',
      status: 'detected',
    });
  }

  // Detect standard Base64 alphabet variable (e.g., _stdB64)
  let stdB64                = null;
  const stdB64Match = scriptContent.match(
    /(?:const|let|var)\s+(_?[a-zA-Z0-9$]+)\s*=\s*["']([A-Za-z0-9+/]{64})["']/
  );
  if (stdB64Match) {
    stdB64 = stdB64Match[2];
  } else {
    stdB64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  }

  // Detect custom emoji/symbol alphabet array (e.g., _emjList = [...])
  let customAlphabet                  = null;
  const arrayRegex = /(?:const|let|var)\s+([a-zA-Z0-9_$]+)\s*=\s*\[([\s\S]{80,2500}?)\]\s*;/g;
  let arrMatch                        ;
  while ((arrMatch = arrayRegex.exec(scriptContent)) !== null) {
    const items = parseStringArrayLiteral(arrMatch[2]);
    if (items.length === 64) {
      customAlphabet = items;
      layers.push({
        id: 'custom-b64',
        title: 'Custom 64-symbol substitution alphabet',
        detail: `Variable "${arrMatch[1]}" maps 64 custom symbols/emojis to standard Base64.`,
        status: 'done',
      });
      break;
    }
  }

  // Detect padding alias (e.g., _symMap.set("•", "="))
  let paddingAlias                = null;
  const padMatch = scriptContent.match(/\.set\(\s*["']([^"']+)["']\s*,\s*["']=["']\s*\)/);
  if (padMatch) {
    paddingAlias = decodeJsStringLiteral(padMatch[1]);
  }

  const symbolMap                  = [];
  const lookup = new Map                ();
  if (customAlphabet && stdB64) {
    for (let i = 0; i < customAlphabet.length; i++) {
      const sym = customAlphabet[i];
      const b64Char = stdB64[i];
      symbolMap.push({ symbol: sym, base64Char: b64Char, index: i });
      lookup.set(sym, b64Char);
    }
    if (paddingAlias) {
      lookup.set(paddingAlias, '=');
    }
  }

  // Locate payload variable (_pData or largest string assignment)
  let payloadVarName                = null;
  let payloadValue = '';
  let payloadEndIdx = 0;

  const explicitVar = extractStringVar(scriptContent, '_pData');
  if (explicitVar && explicitVar.value.length > 0) {
    payloadVarName = '_pData';
    payloadValue = explicitVar.value;
    payloadEndIdx = explicitVar.endIndex;
  } else {
    // Generic fallback: find largest string literal declaration
    const varScan = /(?:const|let|var)\s+([a-zA-Z0-9_$]+)\s*=\s*["'`]/g;
    let vm                        ;
    while ((vm = varScan.exec(scriptContent)) !== null) {
      const extracted = extractStringVar(scriptContent, vm[1]);
      if (extracted && extracted.value.length > payloadValue.length) {
        payloadVarName = vm[1];
        payloadValue = extracted.value;
        payloadEndIdx = extracted.endIndex;
      }
    }
  }

  const trailingScript =
    payloadEndIdx > 0
      ? scriptContent.slice(payloadEndIdx).replace(/^\s*;+\s*/, '').trim()
      : scriptContent.trim();
  const xorHintKeys = findXorHintKeys(trailingScript);

  if (customAlphabet && payloadValue.length > 0) {
    let stdOut = '';
    for (const ch of payloadValue) {
      const mapped = lookup.get(ch);
      if (mapped !== undefined) stdOut += mapped;
    }

    let bytes                    = null;
    let stageError                    ;
    try {
      bytes = base64ToBytes(stdOut);
    } catch (err) {
      stageError = err instanceof Error ? err.message : 'Base64 decode failed';
    }

    let candidateOutput                = null;
    let methodUsed = 'Custom Base64 Alphabet';
    let htmlFound = false;

    if (bytes) {
      // Attempt 1: direct UTF-8
      const directText = tryDecodeUtf8(bytes);
      if (looksLikeHtml(directText)) {
        candidateOutput = directText;
        htmlFound = true;
        methodUsed = 'Custom Base64 → UTF-8 HTML';
        layers.push({
          id: 'utf8',
          title: 'Direct UTF-8 HTML output',
          detail: 'Decoded Stage 1 bytes already contain readable HTML.',
          status: 'done',
        });
      }

      // Attempt 2: gzip / deflate / deflate-raw check
      if (!htmlFound && bytes.length >= 2) {
        const magicGzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
        const magicZlib = bytes[0] === 0x78 && (bytes[1] === 0x01 || bytes[1] === 0x9c || bytes[1] === 0xda);
        if (magicGzip || magicZlib) {
          try {
            const inf = await inflateBytes(bytes, magicGzip ? 'gzip' : 'deflate');
            const infText = tryDecodeUtf8(inf);
            if (looksLikeReadableText(infText)) {
              candidateOutput = infText;
              htmlFound = looksLikeHtml(infText);
              methodUsed = `Custom Base64 → ${magicGzip ? 'Gzip' : 'Deflate'} Inflate`;
              layers.push({
                id: 'compress',
                title: magicGzip ? 'Gzip compression' : 'Zlib/Deflate compression',
                detail: `Inflated ${bytes.length.toLocaleString()} bytes to ${inf.length.toLocaleString()} bytes.`,
                status: 'done',
              });
            }
          } catch {
            // Leave for next attempt
          }
        }
      }

      // Attempt 3: test detected XOR hint keys automatically
      if (!htmlFound && xorHintKeys.length > 0) {
        for (const hint of xorHintKeys) {
          const keyBytes = parseKeyToBytes(hint);
          if (keyBytes.length === 0) continue;
          const xored = xorBytes(bytes, keyBytes);
          const xText = tryDecodeUtf8(xored);
          if (looksLikeHtml(xText) || looksLikeReadableText(xText)) {
            candidateOutput = xText;
            htmlFound = looksLikeHtml(xText);
            methodUsed = `Custom Base64 → XOR (${hint})`;
            layers.push({
              id: 'xor',
              title: `XOR cipher (key: ${hint})`,
              detail: 'Matched key automatically from the trailing script block.',
              status: 'done',
            });
            break;
          }
          // Try XOR -> inflate
          if (xored[0] === 0x1f && xored[1] === 0x8b) {
            try {
              const inf = await inflateBytes(xored, 'gzip');
              const infText = tryDecodeUtf8(inf);
              if (looksLikeReadableText(infText)) {
                candidateOutput = infText;
                htmlFound = looksLikeHtml(infText);
                methodUsed = `Custom Base64 → XOR (${hint}) → Gzip`;
                layers.push({
                  id: 'xor-gzip',
                  title: `XOR (${hint}) + Gzip compression`,
                  detail: 'Recovered readable output after XOR and decompression.',
                  status: 'done',
                });
                break;
              }
            } catch {
              // continue
            }
          }
        }
      }

      // Attempt 4: check for secondary encrypted layer cues
      if (!htmlFound) {
        if (/xor|charCodeAt|\^|crypto|subtle|AES|RC4|reverse|DecompressionStream|pako/i.test(trailingScript)) {
          layers.push({
            id: 'secondary-layer',
            title: 'Secondary encryption / transform layer',
            detail: 'Trailing script applies an additional cipher after Stage 1. Use "Run in Safe Sandbox" or Manual Transforms.',
            status: 'detected',
          });
        }
        if (looksLikeReadableText(directText)) {
          candidateOutput = directText;
        }
      }
    }

    return {
      inputLength: input.length,
      title,
      bannerSignature,
      scriptContent,
      stdB64,
      customAlphabet,
      paddingAlias,
      symbolMap,
      payloadVarName,
      payloadLength: Array.from(payloadValue).length,
      payloadSnippet: payloadValue.slice(0, 120),
      stage1Base64: stdOut,
      stage1Bytes: bytes,
      candidateOutput,
      methodUsed,
      isLikelyHtml: htmlFound,
      isTruncatedHint,
      trailingScript,
      detectedLayers: layers,
      xorHintKeys,
      error: stageError,
    };
  }

  // Fallback for standard atob('...') wrapped HTML
  const atobMatch = scriptContent.match(/atob\(\s*["']([A-Za-z0-9+/=\s]{20,})["']\s*\)/);
  if (atobMatch) {
    try {
      const clean = atobMatch[1].replace(/\s+/g, '');
      const bytes = base64ToBytes(clean);
      let decoded = tryDecodeUtf8(bytes);
      let methodUsed = 'Standard Base64 (atob)';
      if (/%3C/i.test(decoded)) {
        try {
          decoded = decodeURIComponent(decoded);
          methodUsed = 'Base64 → URL Decode';
        } catch {
          // ignore
        }
      }
      layers.push({
        id: 'atob',
        title: 'Standard Base64 wrapper',
        detail: `Extracted ${bytes.length.toLocaleString()} bytes from atob(...) call.`,
        status: 'done',
      });
      return {
        inputLength: input.length,
        title,
        bannerSignature,
        scriptContent,
        stdB64,
        customAlphabet: null,
        paddingAlias: null,
        symbolMap: [],
        payloadVarName: 'atob(...)',
        payloadLength: clean.length,
        payloadSnippet: clean.slice(0, 120),
        stage1Base64: clean,
        stage1Bytes: bytes,
        candidateOutput: decoded,
        methodUsed,
        isLikelyHtml: looksLikeHtml(decoded),
        isTruncatedHint,
        trailingScript,
        detectedLayers: layers,
        xorHintKeys,
      };
    } catch {
      // fall through
    }
  }

  // Fallback: unescape('...') or decodeURIComponent('...')
  const uriMatch = scriptContent.match(/(?:decodeURIComponent|unescape)\(\s*["']([^"']{20,})["']\s*\)/);
  if (uriMatch) {
    try {
      const decoded = decodeURIComponent(uriMatch[1]);
      layers.push({
        id: 'uri',
        title: 'URL-encoded wrapper',
        detail: 'Decoded percent-encoded HTML content.',
        status: 'done',
      });
      return {
        inputLength: input.length,
        title,
        bannerSignature,
        scriptContent,
        stdB64: null,
        customAlphabet: null,
        paddingAlias: null,
        symbolMap: [],
        payloadVarName: 'decodeURIComponent(...)',
        payloadLength: uriMatch[1].length,
        payloadSnippet: uriMatch[1].slice(0, 120),
        stage1Base64: null,
        stage1Bytes: new TextEncoder().encode(decoded),
        candidateOutput: decoded,
        methodUsed: 'URL Decode',
        isLikelyHtml: looksLikeHtml(decoded),
        isTruncatedHint,
        trailingScript,
        detectedLayers: layers,
        xorHintKeys,
      };
    } catch {
      // fall through
    }
  }

  // Plain Base64 string check
  const trimmed = input.trim();
  if (/^[A-Za-z0-9+/=\r\n]{24,}$/.test(trimmed)) {
    try {
      const bytes = base64ToBytes(trimmed);
      const decoded = tryDecodeUtf8(bytes);
      layers.push({
        id: 'raw-b64',
        title: 'Raw Base64 string',
        detail: `Decoded ${bytes.length.toLocaleString()} bytes directly.`,
        status: 'done',
      });
      return {
        inputLength: input.length,
        title: null,
        bannerSignature: null,
        scriptContent: '',
        stdB64,
        customAlphabet: null,
        paddingAlias: null,
        symbolMap: [],
        payloadVarName: 'raw',
        payloadLength: trimmed.length,
        payloadSnippet: trimmed.slice(0, 120),
        stage1Base64: trimmed,
        stage1Bytes: bytes,
        candidateOutput: decoded,
        methodUsed: 'Raw Base64',
        isLikelyHtml: looksLikeHtml(decoded),
        isTruncatedHint,
        trailingScript: '',
        detectedLayers: layers,
        xorHintKeys: [],
      };
    } catch {
      // fall through
    }
  }

  // Raw Unicode-escaped / emoji snippet check (without surrounding HTML wrapper)
  const hasUnicodeEscapes = /\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}|\\x[0-9a-fA-F]{2}/.test(trimmed);
  const activeAlphabet =
    customAlphabet ??
    fallbackAlphabet ??
    (hasUnicodeEscapes ? HABIB_PRESET_ALPHABET : null);
  const unescapedRaw = hasUnicodeEscapes ? decodeJsStringLiteral(trimmed) : trimmed;

  if (
    activeAlphabet &&
    !trimmed.includes('<script') &&
    (hasUnicodeEscapes ||
      Array.from(unescapedRaw).filter((ch) => activeAlphabet.includes(ch)).length >=
        Math.max(8, Array.from(unescapedRaw).length * 0.75))
  ) {
    const map = new Map                ();
    const mapList                  = [];
    for (let i = 0; i < activeAlphabet.length; i++) {
      map.set(activeAlphabet[i], STD_BASE64[i]);
      mapList.push({ symbol: activeAlphabet[i], base64Char: STD_BASE64[i], index: i });
    }
    map.set('•', '=');
    let mappedB64 = '';
    for (const ch of unescapedRaw) {
      const m = map.get(ch);
      if (m !== undefined) mappedB64 += m;
    }
    let bytes                    = null;
    try {
      bytes = base64ToBytes(mappedB64);
    } catch {
      bytes = null;
    }

    const rawText = bytes ? tryDecodeUtf8(bytes) : null;
    const isHtml = rawText ? looksLikeHtml(rawText) : false;

    if (hasUnicodeEscapes) {
      layers.push({
        id: 'unicode-unescape',
        title: 'Unicode escape sequences (\\uXXXX)',
        detail: `Converted escaped string into ${Array.from(unescapedRaw).length} visible symbols.`,
        status: 'done',
      });
    }
    layers.push({
      id: 'snippet-custom-b64',
      title: fallbackAlphabet
        ? 'Custom 64-symbol map (reused from loaded HTML)'
        : 'Custom 64-symbol preset map (HABIB V2.0)',
      detail: `Mapped ${mappedB64.length} symbols to standard Base64${bytes ? ` (${bytes.length} raw bytes)` : ''}.`,
      status: 'done',
    });
    if (!isHtml) {
      layers.push({
        id: 'needs-key',
        title: 'Encrypted bytes — missing decryption formula & key',
        detail:
          'Stage 1 succeeded (unescaped + Base64 decoded). Because this snippet was pasted without the wrapper script (_sA, _sB, _sC & decryption loop), the raw bytes remain encrypted.',
        status: 'detected',
      });
    }

    const snippetReport =
      isHtml && rawText
        ? rawText
        : [
            'Unescaped Symbols:',
            unescapedRaw,
            '',
            'Mapped Base64:',
            mappedB64,
            '',
            bytes
              ? 'Hex Bytes:\n' + formatHexDump(bytes, 512)
              : 'Base64 could not be converted to bytes.',
          ].join('\n');

    return {
      inputLength: input.length,
      title: null,
      bannerSignature: null,
      scriptContent: '',
      stdB64: STD_BASE64,
      customAlphabet: activeAlphabet,
      paddingAlias: '•',
      symbolMap: mapList,
      payloadVarName: 'snippet',
      payloadLength: Array.from(unescapedRaw).length,
      payloadSnippet: unescapedRaw.slice(0, 120),
      stage1Base64: mappedB64,
      stage1Bytes: bytes,
      candidateOutput: snippetReport,
      methodUsed: hasUnicodeEscapes
        ? 'Unicode Unescape → Custom Base64'
        : 'Custom Base64 Snippet',
      isLikelyHtml: isHtml,
      isTruncatedHint: false,
      trailingScript: '',
      detectedLayers: layers,
      xorHintKeys: [],
      error: isHtml
        ? undefined
        : 'Unescaped and mapped to Base64 & hex bytes. Without the wrapper script’s decryption formula, encrypted bytes cannot be converted to readable HTML.',
    };
  }

  return {
    inputLength: input.length,
    title,
    bannerSignature,
    scriptContent,
    stdB64,
    customAlphabet,
    paddingAlias,
    symbolMap,
    payloadVarName,
    payloadLength: payloadValue.length,
    payloadSnippet: payloadValue.slice(0, 120),
    stage1Base64: null,
    stage1Bytes: null,
    candidateOutput: null,
    methodUsed: 'Unrecognized format',
    isLikelyHtml: false,
    isTruncatedHint,
    trailingScript,
    detectedLayers: layers,
    xorHintKeys,
    error: isTruncatedHint
      ? 'Input appears truncated (<truncated ... bytes>). Upload the complete .html file to decode.'
      : 'No supported Base64, emoji-substitution, or URL-encoded payload detected yet. Try "Run in Safe Sandbox" if it uses custom JavaScript.',
  };
}

/**
 * Generates an innocuous built-in demo file using the exact custom 64-symbol Base64 + XOR pattern
 * so users can verify the decoder pipeline end-to-end immediately.
 */
export function buildDemoObfuscatedHtml()         {
  const sampleMainHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Sample Decoded Landing Page</title>
  <style>
    body {
      margin: 0;
      font-family: system-ui, -apple-system, sans-serif;
      background: #f8fafc;
      color: #0f172a;
      display: grid;
      place-items: center;
      min-height: 100vh;
      padding: 24px;
    }
    .card {
      max-width: 520px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 32px;
    }
    h1 { margin: 0 0 12px; font-size: 24px; }
    p { margin: 0 0 16px; color: #475569; line-height: 1.6; }
    .meta { font-size: 13px; color: #0f766e; font-weight: 600; }
  </style>
</head>
<body>
  <main class="card">
    <p class="meta">Decoded Output Sample</p>
    <h1>Pipeline verified successfully</h1>
    <p>This synthetic example was packed with a 64-symbol emoji Base64 alphabet and a repeating XOR key, then recovered locally without executing any DOM traps.</p>
    <p>Upload your complete .html file to extract your own source code.</p>
  </main>
</body>
</html>`;

  const stdB64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const emjList = [
    '\ud83e\udd75', 'q', 's', '\ud83d\udd12', '\u00a3', 'x', 'a', '-',
    'y', '\ud83d\udc80', '\ud83c\udfaf', '\u20ac', '~', 't', '\u03bb', '_',
    '7', '\u20b9', 'r', '0', '3', '9', 'c', '%',
    '\u274c', '2', 'k', '4', '\u03bc', '\u00a5', '1', 'u',
    'i', 'f', '=', '5', 'p', 'h', '8', '\ud83d\udd25',
    'v', '\u03c0', 'l', '\u2260', '+', 'j', 'n', 'o',
    '6', 'm', '\ud83d\udc7f', 'z', '\u00a7', '^', 'w', '&',
    '\u26a1', '\u03b8', '\u03a9', 'd', 'b', '\u00f7', 'g', '\u221e',
  ];

  const xorKey = 'aurevan-demo';
  const rawBytes = new TextEncoder().encode(sampleMainHtml);
  const keyBytes = new TextEncoder().encode(xorKey);
  const encrypted = xorBytes(rawBytes, keyBytes);
  const b64 = bytesToBase64(encrypted);

  const reverseMap = new Map                ();
  for (let i = 0; i < stdB64.length; i++) reverseMap.set(stdB64[i], emjList[i]);
  reverseMap.set('=', '•');

  let encoded = '';
  for (const ch of b64) {
    encoded += reverseMap.get(ch) ?? ch;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Demo Obfuscated Wrapper</title>
<script>
(function() {
  'use strict';
  const _stdB64 = ${JSON.stringify(stdB64)};
  const _emjList = ${JSON.stringify(emjList)};
  const _symMap = new Map();
  for (let i = 0; i < _emjList.length; i++) {
    _symMap.set(_emjList[i], _stdB64[i]);
  }
  _symMap.set("•", "=");
  const _pData = ${JSON.stringify(encoded)};
  const _xorKey = ${JSON.stringify(xorKey)};
  let _b64 = "";
  for (const ch of _pData) {
    _b64 += _symMap.get(ch) || "";
  }
  const _bin = atob(_b64);
  const _bytes = new Uint8Array(_bin.length);
  for (let i = 0; i < _bin.length; i++) {
    _bytes[i] = _bin.charCodeAt(i) ^ _xorKey.charCodeAt(i % _xorKey.length);
  }
  const _html = new TextDecoder('utf-8').decode(_bytes);
  document.open();
  document.write(_html);
  document.close();
})();
</script>
</head>
<body></body>
</html>`;
}
