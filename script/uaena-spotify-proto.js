// uaena Spotify：账号属性改 Premium（部分解锁，去广告、去随机播放）
// 手写极简 protobuf wire 解析：只沿已知路径下钻、只改 accountAttributes map，其余字段原样保留
(function () {
  const status = $response.status || $response.statusCode;
  if (status !== 200) { $done({}); return; }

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
    "is-euterpe": true, "has-audiobooks-subscription": true,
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
    "com.spotify.madprops.delivered.by.ucs": true,
    "ab-ad-player-targeting": "0", "allow-advertising-id-transmission": false,
    "restrict-advertising-id-transmission": true, "player-license-v2": "premium",
    "shuffle-eligible": true, "enable-crossfade-product-state": "1",
    "enable-gapless-product-state": "1", "is-eligible-premium-unboxing": true
  };
  // 必须删除的广告/试用属性：只覆盖 ads=false 不够，ad-use-adlogic 等残留会继续下发音频广告
  const DELETE_KEYS = new Set(["ad-use-adlogic","ad-catalogues","payment-state",
    "last-premium-activation-date","on-demand-trial","on-demand-trial-in-progress",
    "smart-shuffle","at-signal","feature-set-id-masked","strider-key",
    "is-eligible-for-trial","is-eligible-for-upsell","upsell-state",
    "ad-session-persistence","ad-formats-preroll-video","is-premium-eligible"]);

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
        if (key !== null && (DELETE_KEYS.has(key) || /^is-premium-eligible-v\d+$/.test(key))) continue;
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

  // assignedValues 里广告相关配置（core-ads 等 scope）改成关闭值，不删字段防默认回退
  const AD_SCOPE = /(^|[-_])ads?([-_]|$)|adlogic|upsell|freetier|reinventfree|promo/i;
  function patchAssignedValue(entry) {
    let scope = "", name = "";
    for (const f of parseFields(entry)) {
      if (f.num === 1 && f.wire === 2) {
        const pid = entry.subarray(f.valStart, f.valEnd);
        for (const pf of parseFields(pid)) {
          if (pf.wire !== 2) continue;
          const v = dec.decode(pid.subarray(pf.valStart, pf.valEnd));
          if (pf.num === 1) scope = v; else if (pf.num === 2) name = v;
        }
      }
    }
    if (!AD_SCOPE.test(scope) && !/adlogic|upsell/i.test(name)) return entry;
    const parts = [];
    for (const f of parseFields(entry)) {
      if (f.num === 3 && f.wire === 2) parts.push(encodeLenField(3, new Uint8Array(writeVarint(1n << 3n).concat(writeVarint(0)))));
      else if (f.num === 4 && f.wire === 2) parts.push(encodeLenField(4, new Uint8Array(writeVarint(1n << 3n).concat(writeVarint(0)))));
      else if (f.num === 5 && f.wire === 2) parts.push(encodeLenField(5, encodeLenField(1, enc.encode("0"))));
      else parts.push(entry.subarray(f.start, f.end));
    }
    return concatBytes(parts);
  }
  function patchConfiguration(b) {
    const parts = [];
    for (const f of parseFields(b)) {
      if (f.num === 3 && f.wire === 2) parts.push(encodeLenField(3, patchAssignedValue(b.subarray(f.valStart, f.valEnd))));
      else parts.push(b.subarray(f.start, f.end));
    }
    return concatBytes(parts);
  }
  // UcsResponse：field1 resolveSuccess->configuration，field3 accountAttributesSuccess
  function patchUcsResponse(b) {
    let hit = false; const parts = [];
    for (const f of parseFields(b)) {
      if (f.num === 3 && f.wire === 2) { parts.push(encodeLenField(3, patchAttrsResponse(b.subarray(f.valStart, f.valEnd)))); hit = true; }
      else if (f.num === 1 && f.wire === 2) {
        const inner = b.subarray(f.valStart, f.valEnd); const rp = [];
        for (const rf of parseFields(inner)) {
          if (rf.num === 1 && rf.wire === 2) rp.push(encodeLenField(1, patchConfiguration(inner.subarray(rf.valStart, rf.valEnd))));
          else rp.push(inner.subarray(rf.start, rf.end));
        }
        parts.push(encodeLenField(1, concatBytes(rp)));
      }
      else parts.push(b.subarray(f.start, f.end));
    }
    return hit ? concatBytes(parts) : null;
  }
  function patchWrapper(b) { // UcsResponseWrapper: field1 success = UcsResponse
    let hit = false; const parts = [];
    for (const f of parseFields(b)) {
      if (!hit && f.num === 1 && f.wire === 2) {
        const patched = patchUcsResponse(b.subarray(f.valStart, f.valEnd));
        if (patched) { parts.push(encodeLenField(1, patched)); hit = true; continue; }
      }
      parts.push(b.subarray(f.start, f.end));
    }
    return hit ? concatBytes(parts) : null;
  }
  function patchBootstrap(b) { // field2 ucsResponseV0, field3 trialsFacade 删除
    let hit = false; const parts = [];
    for (const f of parseFields(b)) {
      if (f.num === 3) continue;
      if (!hit && f.num === 2 && f.wire === 2) {
        const inner = b.subarray(f.valStart, f.valEnd); const wp = [];
        for (const wf of parseFields(inner)) {
          if (wf.num === 1 && wf.wire === 2) {
            const succ = inner.subarray(wf.valStart, wf.valEnd); const sp = [];
            for (const sf of parseFields(succ)) {
              if (sf.num === 1 && sf.wire === 2) {
                const patched = patchWrapper(succ.subarray(sf.valStart, sf.valEnd));
                sp.push(patched ? encodeLenField(1, patched) : succ.subarray(sf.start, sf.end));
                if (patched) hit = true;
              } else sp.push(succ.subarray(sf.start, sf.end));
            }
            wp.push(encodeLenField(1, concatBytes(sp)));
          } else wp.push(inner.subarray(wf.start, wf.end));
        }
        parts.push(encodeLenField(2, concatBytes(wp))); continue;
      }
      parts.push(b.subarray(f.start, f.end));
    }
    return hit ? concatBytes(parts) : null;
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
    if (url.includes("bootstrap/v1/bootstrap")) out = patchBootstrap(buf);
    else if (url.includes("user-customization-service/v1/customize") || url.includes("nebula/v1/configuration/attributes")) out = patchWrapper(buf);
    if (!out) { $done({}); return; }
    if ($response.bodyBytes !== undefined) $done({ bodyBytes: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) });
    else $done({ body: out });
  } catch (e) {
    console.log("uaena-spotify proto 解析失败，原样放行: " + e.message);
    $done({});
  }
})();
