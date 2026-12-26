// uaena 网盘直链 v1.0.0 CORS 补头：让页面内 fetch 能跨子域调用网盘 API
(function () {
  if (typeof $request === "undefined" || !$request) { $done({}); return; }
  var reqHeaders = $request.headers || {};
  var origin = "";
  for (var k in reqHeaders) { if (k.toLowerCase() === "origin") origin = reqHeaders[k]; }
  if (!origin) { $done({}); return; }
  // 预检请求直接 mock 返回
  if (($request.method || "").toUpperCase() === "OPTIONS") {
    $done({ response: { status: 204, headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": reqHeaders["Access-Control-Request-Headers"] || reqHeaders["access-control-request-headers"] || "*",
      "Access-Control-Max-Age": "86400"
    }, body: "" } });
    return;
  }
  if (typeof $response === "undefined" || !$response) { $done({}); return; }
  var headers = $response.headers || {};
  headers["Access-Control-Allow-Origin"] = origin;
  headers["Access-Control-Allow-Credentials"] = "true";
  headers["Access-Control-Expose-Headers"] = "*";
  $done({ headers: headers, body: $response.body });
})();
