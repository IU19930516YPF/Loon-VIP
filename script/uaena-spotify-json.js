// uaena Spotify：歌手/专辑列表按 iPad 版数据请求，列表正常展示
let url = $request.url;
url = url.replace(/com:443/, "com");
url = url.replace(/platform=iphone/, "platform=ipad");
$done({ url });
