// uaena Spotify 歌词翻译
// 拦截 Spotify 歌词接口，双语/三语对照显示，不改变行数和时间轴。
// 英文歌词：英文原文 + 中文译文。其他语言：原文 + 英文译文 + 中文译文（先译英再译中）。
// 中文歌词不翻。翻译失败逐行容错：保留原文，不乱码、不丢行。
// 翻译走 Google 公开翻译接口，发送的只有歌词文本，不带账号令牌和请求头。
(function () {
  var done = function (body) { $done(body ? { body: body } : {}); };
  var raw;
  try { raw = $response.body; } catch (e) { return done(); }
  if (!raw) return done();
  var data;
  try { data = JSON.parse(raw); } catch (e) { return done(); }
  var lyrics = data && data.lyrics;
  var lines = lyrics && lyrics.lines;
  if (!lines || !lines.length) return done();

  var lang = (lyrics.language || "").toLowerCase();
  if (lang.indexOf("zh") === 0) return done();
  var sample = lines.slice(0, 10).map(function (l) { return l.words || ""; }).join("");
  var cjk = (sample.match(/[\u4e00-\u9fff]/g) || []).length;
  if (sample.length && cjk / sample.length > 0.5) return done();
  var isEnglish = lang.indexOf("en") === 0;

  var texts = lines.map(function (l) { return (l.words || "").trim(); });
  var enLines = new Array(texts.length).fill(null);
  var zhLines = new Array(texts.length).fill(null);

  var batches = [], cur = [], curLen = 0;
  texts.forEach(function (t, i) {
    if (!t) return;
    if (curLen + t.length > 1000 && cur.length) { batches.push(cur); cur = []; curLen = 0; }
    cur.push(i); curLen += t.length + 1;
  });
  if (cur.length) batches.push(cur);
  if (!batches.length) return done();

  var pending = batches.length;
  var finish = function () {
    var changed = false;
    lines.forEach(function (l, i) {
      if (!texts[i]) return;
      var parts = [texts[i]];
      if (!isEnglish && enLines[i] && enLines[i] !== texts[i]) parts.push(enLines[i]);
      if (zhLines[i] && zhLines[i] !== texts[i]) parts.push(zhLines[i]);
      if (parts.length > 1) { l.words = parts.join("\n"); changed = true; }
    });
    if (!changed) return done();
    try { done(JSON.stringify(data)); } catch (e) { done(); }
  };
  var batchDone = function () { if (--pending === 0) finish(); };

  var translate = function (text, sl, tl, cb) {
    var url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=" + sl +
      "&tl=" + tl + "&dt=t&q=" + encodeURIComponent(text);
    try {
      $httpClient.get({ url: url, timeout: 8000 }, function (err, resp, body) {
        try {
          if (!err && body) {
            var parsed = JSON.parse(body);
            var segs = parsed && parsed[0];
            if (segs) {
              var joined = segs.map(function (s) { return s && s[0] ? s[0] : ""; }).join("");
              if (joined.trim()) return cb(joined, (parsed[2] || "").toLowerCase());
            }
          }
        } catch (e) {}
        cb(null, "");
      });
    } catch (e) { cb(null, ""); }
  };

  // 逐行翻译（批量行数对不上或批量失败时兜底），逐行容错
  var perLine = function (idxs, doneCb) {
    var left = idxs.length;
    if (!left) return doneCb();
    idxs.forEach(function (i) {
      var one = function () { if (--left === 0) doneCb(); };
      if (isEnglish) {
        translate(texts[i], "en", "zh-CN", function (zh) {
          if (zh) zhLines[i] = zh.trim();
          one();
        });
      } else {
        translate(texts[i], "auto", "en", function (en, detected) {
          if (!en || detected.indexOf("zh") === 0) return one();
          enLines[i] = en.trim();
          translate(enLines[i], "en", "zh-CN", function (zh) {
            if (zh) zhLines[i] = zh.trim();
            one();
          });
        });
      }
    });
  };

  batches.forEach(function (idxs) {
    var q = idxs.map(function (i) { return texts[i]; }).join("\n");
    var splitOk = function (joined) {
      if (!joined) return null;
      var parts = joined.split("\n").map(function (s) { return s.trim(); });
      return parts.length === idxs.length ? parts : null;
    };
    if (isEnglish) {
      translate(q, "en", "zh-CN", function (zh) {
        var parts = splitOk(zh);
        if (!parts) return perLine(idxs, batchDone);
        idxs.forEach(function (li, k) { zhLines[li] = parts[k]; });
        batchDone();
      });
    } else {
      translate(q, "auto", "en", function (en, detected) {
        var enParts = splitOk(en);
        if (!enParts || detected.indexOf("zh") === 0) return perLine(idxs, batchDone);
        idxs.forEach(function (li, k) { enLines[li] = enParts[k]; });
        translate(enParts.join("\n"), "en", "zh-CN", function (zh) {
          var zhParts = splitOk(zh);
          if (!zhParts) {
            // 中文段批量对不上：逐行补中文，英文已保留
            var left = idxs.length;
            idxs.forEach(function (li) {
              translate(enLines[li], "en", "zh-CN", function (z) {
                if (z) zhLines[li] = z.trim();
                if (--left === 0) batchDone();
              });
            });
            return;
          }
          idxs.forEach(function (li, k) { zhLines[li] = zhParts[k]; });
          batchDone();
        });
      });
    }
  });
})();
