// uaena 蛋蛋不语
// 改写 profiles 接口返回的会员字段，仅本地处理，不外连。
(function () {
  var raw = "";
  try { raw = $response.body || ""; } catch (e) { raw = ""; }
  if (!raw) { $done({}); return; }
  var data;
  try { data = JSON.parse(raw); } catch (e) { $done({ body: raw }); return; }
  function apply(item) {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      item.vip_status = true;
      item.vip_level = 3;
      item.vip_expire_at = "2099-09-19T22:21:06.147807+00:00";
      item.username = "uaena";
      item.avatar_url = "https://i.zxcvbnm123.kdns.fr/uaena-dandan/iu-avatar.jpg";
    }
    return item;
  }
  if (Array.isArray(data)) data = data.map(apply); else data = apply(data);
  $done({ body: JSON.stringify(data) });
})();
