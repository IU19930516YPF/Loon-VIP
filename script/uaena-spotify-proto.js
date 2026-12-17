// uaena Spotify：账号属性改 Premium（部分解锁，去广告、去随机播放）
// 手写极简 protobuf wire 解析：只沿已知路径下钻、只改 accountAttributes map，其余字段原样保留
(function () {
  const status = $response.status || $response.statusCode;
  if (status !== 200 || ($request.method && $request.method !== "POST")) { $done({}); return; }

  let raw = $response.bodyBytes !== undefined ? $response.bodyBytes : $response.body;
  let buf;
  if (raw instanceof Uint8Array) buf = raw;
  else if (raw instanceof ArrayBuffer) buf = new Uint8Array(raw);
  else if (typeof raw === "string") { $done({}); return; }
  else { $done({}); return; }

  // ---- wire 基础 ----
  function readVarint(b, pos) {
    let result = 0n, shift = 0n;
    while (pos < b.length) {
      const byte = b[pos++];
      result |= BigInt(byte & 0x7f) << shift;
      if (!(byte & 0x80)) return [result, pos];
      shift += 7n;
      if (shift > 70n) throw new Error("varint too long");
    }
    throw new Error("truncated varint");
  }
  function writeVarint(v) {
    let x = BigInt(v); const out = [];
    do { let byte = Number(x & 0x7fn); x >>= 7n; if (x) byte |= 0x80; out.push(byte); } while (x);
    return out;
  }
  // 解析一层 message，返回字段数组 {num, wire, start, end, valStart, valEnd}
  function parseFields(b) {
    const fields = []; let pos = 0;
    while (pos < b.length) {
      const start = pos;
      const [tag, p1] = readVarint(b, pos); pos = p1;
      const num = Number(tag >> 3n), wire = Number(tag & 7n);
      if (num <= 0) throw new Error("bad field num");
      let valStart = pos, valEnd;
      if (wire === 0) { const [, p2] = readVarint(b, pos); valEnd = p2; }
      else if (wire === 2) { const [len, p2] = readVarint(b, pos); valStart = p2; valEnd = p2 + Number(len); }
      else if (wire === 1) valEnd = pos + 8;
      else if (wire === 5) valEnd = pos + 4;
      else throw new Error("unsupported wire " + wire);
      if (valEnd > b.length) throw new Error("truncated field");
      fields.push({ num, wire, start, end: valEnd, valStart, valEnd });
      pos = valEnd;
    }
    return fields;
  }
  function encodeLenField(num, payload) {
    const head = writeVarint(BigInt(num) << 3n | 2n).concat(writeVarint(payload.length));
    const out = new Uint8Array(head.length + payload.length);
    out.set(head, 0); out.set(payload, head.length);
    return out;
  }
  function concatBytes(parts) {
    let total = 0; for (const p of parts) total += p.length;
    const out = new Uint8Array(total); let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; }
    return out;
  }
  const enc = new TextEncoder(), dec = new TextDecoder();

  // ---- 要写入的属性 ----
  const expire = new Date(); expire.setMonth(expire.getMonth() + 1);
  const endDate = expire.toISOString().split(".")[0] + "Z";
  const ATTRS = {
    "smart-shuffle": "AVAILABLE", "is-euterpe": true, "has-audiobooks-subscription": true,
    "type": "premium", "payments-initial-campaign": "prepaid",
    "subscription-enddate": endDate, "social-session-free-tier": false,
    "can_use_superbird": true, "jam-social-session": "EXPANDED", "offline": true,
    "audio-quality": "1", "shuffle-algorithm": "RANDOM", "is-thalia": true,
    "shuffle": false, "is-pigeon": true, "nft-disabled": "1", "libspotify": true,
    "high-bitrate": true, "unrestricted": true, "catalogue": "premium",
    "your-library-tags": true, "ads": false, "on-demand": true,
    "name": "Spotify Premium", "loudness-levels": "1:-5.0,0.0,3.0:-2.0",
    "product-expiry": endDate, "social-session": true, "pick-and-shuffle": false,
    "offline-backup": "UNRESTRICTED", "lyrics-offline": true,
    "financial-product": "pr:premium,tc:0", "streaming-rules": "",
    "mixing-tools": "EDIT", "mobile": true, "player-license": "premium",
    "com.spotify.madprops.use.ucs.product.state": true,
    "com.spotify.madprops.delivered.by.ucs": true
  };

  function attrValueBytes(v) {
    // AccountAttribute: boolValue=2 varint, stringValue=4 len
    if (typeof v === "boolean") return new Uint8Array(writeVarint(2n << 3n).concat(writeVarint(v ? 1 : 0)));
    return encodeLenField(4, enc.encode(v));
  }
  function mapEntryBytes(key, v) {
    return concatBytes([encodeLenField(1, enc.encode(key)), encodeLenField(2, attrValueBytes(v))]);
  }

  // 改 AccountAttributesResponse（field1 = map entry 重复）：同名替换、缺失新增、其余保留
  function patchAttrsResponse(b) {
    const fields = parseFields(b);
    const seen = new Set(); const parts = [];
    for (const f of fields) {
      if (f.num === 1 && f.wire === 2) {
        const entry = b.subarray(f.valStart, f.valEnd);
        let key = null;
        for (const ef of parseFields(entry)) {
          if (ef.num === 1 && ef.wire === 2) key = dec.decode(entry.subarray(ef.valStart, ef.valEnd));
        }
        if (key !== null && Object.prototype.hasOwnProperty.call(ATTRS, key)) {
          if (!seen.has(key)) { parts.push(encodeLenField(1, mapEntryBytes(key, ATTRS[key]))); seen.add(key); }
          continue;
        }
      }
      parts.push(b.subarray(f.start, f.end));
    }
    for (const k of Object.keys(ATTRS)) {
      if (!seen.has(k)) parts.push(encodeLenField(1, mapEntryBytes(k, ATTRS[k])));
    }
    return concatBytes(parts);
  }

  // 沿路径 [fieldNum,...] 下钻重建；路径缺失返回 null
  function patchPath(b, path) {
    const fields = parseFields(b);
    let hit = false; const parts = [];
    for (const f of fields) {
      if (!hit && f.num === path[0] && f.wire === 2) {
        const inner = b.subarray(f.valStart, f.valEnd);
        const patched = path.length === 1 ? patchAttrsResponse(inner) : patchPath(inner, path.slice(1));
        if (patched) { parts.push(encodeLenField(f.num, patched)); hit = true; continue; }
      }
      parts.push(b.subarray(f.start, f.end));
    }
    return hit ? concatBytes(parts) : null;
  }

  try {
    const url = $request.url;
    let out = null;
    if (url.includes("bootstrap/v1/bootstrap")) out = patchPath(buf, [2, 1, 1, 1, 3]);
    else if (url.includes("user-customization-service/v1/customize")) out = patchPath(buf, [1, 3]);
    if (!out) { $done({}); return; }
    if ($response.bodyBytes !== undefined) $done({ bodyBytes: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) });
    else $done({ body: out });
  } catch (e) {
    console.log("uaena-spotify proto 解析失败，原样放行: " + e.message);
    $done({});
  }
})();
