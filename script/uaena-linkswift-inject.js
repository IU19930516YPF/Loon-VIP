// uaena 网盘直链 v1.0.1 注入脚本：往网盘网页 HTML 注入 bundle，去 CSP 头
(function () {
  if (typeof $response === "undefined" || !$response) { $done({}); return; }
  var headers = $response.headers || {};
  var ct = "";
  for (var k in headers) { if (k.toLowerCase() === "content-type") ct = String(headers[k]); }
  var body = $response.body || "";
  // 去掉 CSP，避免拦截注入脚本
  for (var k2 in headers) {
    var lk = k2.toLowerCase();
    if (lk === "content-security-policy" || lk === "content-security-policy-report-only") delete headers[k2];
  }
  if (ct.indexOf("text/html") === -1 || !body || body.indexOf("uaena-linkswift-bundle") !== -1) {
    $done({ headers: headers, body: body });
    return;
  }
  var tag = '<script src="https://raw.githubusercontent.com/IU19930516YPF/Loon-VIP/main/script/uaena-linkswift-bundle.js?v=1.0.1"></script>';
  if (body.indexOf("</body>") !== -1) body = body.replace("</body>", tag + "</body>");
  else if (body.indexOf("</head>") !== -1) body = body.replace("</head>", tag + "</head>");
  else body = body + tag;
  console.log("[uaena网盘直链] injected v1.0.1 " + ($request ? $request.url : ""));
  $done({ headers: headers, body: body });
})();
