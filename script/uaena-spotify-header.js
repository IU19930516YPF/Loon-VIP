// uaena Spotify：删缓存校验头，逼服务器回完整响应
let headers = $request.headers || {};
for (const k of Object.keys(headers)) {
  if (k.toLowerCase() === "if-none-match") delete headers[k];
}
$done({ headers });
