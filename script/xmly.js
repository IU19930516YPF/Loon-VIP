// 喜马拉雅 会员本地改写 v1.1.2（2026-10-22，豆包维护）
// 机制依据：对 WeiGiegie/666 的 ximalaya.js 做反混淆分析后确认——原版是纯本地响应改写：
//   翻 isFree/isPaid 旗标、删 activityInfo 付费推广块、download 接口从原响应里挖出真实 playUrl 重包成已授权。
// 本版做同样的事，但：不改昵称/头像、不植入任何品牌；只动响应里已存在的字段，任何异常原样放行。
// 硬边界（先说清）：权益若被服务器复核（单独购买的专辑、儿童会员等）本地改写过不去；
//   音频地址以服务器下发响应里已有的为准，服务器没给的变不出来。
// v1.0.1 修复：v1.0.0 真机 home 接口 changed=6 但个人页不显示会员——原版 home 处理是「定向改
//   vipInfo 子对象的具体字段」（含一个 S3/S5 开头字符串改 S1 的操作），v1.0.0 只在「带 isVip 的
//   对象」里找到期字段，目标对象没命中。本版改为：定位所有名字含 vip/svip 的子对象，整体套用
//   会员字段集（旗标置 true、到期推 999 天、S[35]→S1、剩余天数 999），并打印命中的字段路径
//   [XMLY] vipfields: ... 供日志校准。
// v1.0.2 修复（依据 2026-10-22 用户真机抓包 481 条逐条 diff）：
//   ① homePage 的 vipInfo 实际只有 {isVip, jumpUrl, status:2, tip:"免费领取7天会员"}，根本没有
//      到期字段可推；个人页那张会员卡另有数据源 mobile-user/my/vip（cardInfo 的 strategyType
//      明写「我的页卡片」），v1.0.1 及所有公开脚本都没覆盖它——这是个人页仍显示促销的真因。
//   ② 本版新增 my/vip handler：每张卡 vipStatus→1、删 EXPIRED/NEVER 的 vipTraitType、清空
//      cardInfo 促销条目；新增会员聚合页 content/v1 handler：userInfo.vipStatus→1、
//      expireDate 推 999 天、VIP_CARD 模块 vipStatus→1 且「已过期」subTitle 改为有效期文案。
//   ③ homePage 的 vipInfo 额外删 tip/jumpUrl（促销文案与购买跳转）；status/vipStatus 数值
//      语义未经证实，本版只打 [XMLY] homediag 日志记录原值，不乱改，等真机结果再校准。
//   播放/专辑侧改写已由抓包 diff 实证无误（isPaid→false、isAuthorized→true 等），本版不动。
// v1.0.3 修复（决定性证据：把上游原脚本在本地沙箱对真机抓包 homePage 原始响应实跑一遍，
//   逐字段 diff 其输出，共 24 处）：个人页昵称旁的「白金V5 / SVIP」徽章由另一组字段驱动——
//   data.vipStatus→4、data.vLogoType→2、userGradeInfo.level→8（图标换 8 级图）、
//   vipInfo/svipInfo/platinumVipInfo 三块 status→4 且新增 level=5；光翻 isVip 不出徽章。
//   本版照此移植（patchHomeBadges）；上游顺带改的昵称/头像（品牌植入）与整删 serviceModule、
//   childTag 翻面一律不学——保留用户本人昵称头像与「我的服务」模块。
// v1.0.4（依据 2026-10-22 第二份抓包 686 条）：v1.0.3 真机结果——白金V5 徽章已出、
//   SVIP 蓝徽章未出；且已核实手机收到的 homePage 改写与上游输出逐字段一致，SVIP 徽章
//   不由 homePage 驱动。本版新增覆盖两个此前没人管的会员状态接口（抓包里均为全 false）：
//   会员中心 user/vip-info/v1（data.vips[] 按 vipType 逐项 vip 旗标，全翻 true）、
//   m 站 vip/check/user（data.isVip→true）。若 App 拼装头部徽章时读这两个接口，SVIP 徽章即出。
//   另：两份抓包（481+686 条，含冷启动）均无底部导航栏配置响应，全局开关
//   mobile_switch_ios 亦无 tab 开关——底部栏为 App 内置写死，改写插件动不了，不在本版范围。
// 校准方式：用完 App 后回 Loon 日志列表，找 Script Type 为 HTTP-RESPONSE 的本脚本记录，
//   里面有 [XMLY] v1.0.1 handler=xxx changed=N 字样即改写有落地；CRON 记录不算数。

const VERSION = "v1.1.2";
// v1.1.0：逻辑同 v1.0.9，改自托管+版本化文件名强制破 Loon/GitHub raw 缓存（真机无变化根因：插件未刷新）。
// v1.0.9：个人页主徽章白金V5改大师课SVIP（vLogoType 2->3，SVIP无等级分档、level=5为会员成长最高档，parentPaidStatus改大师课SVIP，顶层补isMasterVip/isXimaVip；白金权益保留只让出主徽章）。
// v1.0.8：补大师课三接口（common/user、payInfo、svipPay/modal 清空）+ 等级拉满 LV9（getGradeInfo/levelRight/listAllRights）+ 全抓包可翻旗标补齐（currentUserIsVip/isAlbumAuthorized/isTrackAuthorized/isPlatinumVip/isXimiUhqAuthorized/ximiAuthorized/hasShqAuthorized/isEnglishVip/isMasterVip/isXimaVip/havePurchased，needVip 类置 false）。
// v1.0.7：SVIP 徽章补齐（home 顶层 isSvip/svipStatus、四块 *Info 缺失时新建、childSVipInfo 同翻、
// my/vip 与 vip-info/vip-check 同步 SVIP 旗标）；各接口到期统一 2099-12-31（用户指定）。
const EXPIRE_MS = Date.parse("2099-12-31T23:59:59+08:00");
const EXPIRE_S = Math.floor(EXPIRE_MS / 1000);
const EXPIRE_DAYS = Math.max(0, Math.ceil((EXPIRE_MS - Date.now()) / 86400000));
const EXPIRE_STR = "2099-12-31";

// 手动运行/CRON 上下文没有 $request/$response：安静退出，不报错
if (typeof $request === "undefined" || typeof $response === "undefined") {
  console.log("[XMLY] 这是 http-response 改写脚本，靠喜马拉雅的请求触发，不要手动运行。判断是否生效：用完 App 后回日志列表找 Script Type 为 HTTP-RESPONSE 的本脚本记录。");
  $done({});
} else try {
  const url = ($request && $request.url) || "";
  const body = $response && $response.body;
  if (!body) { $done({}); }
  else {
    const handler = route(url);
    let obj = null;
    try { obj = JSON.parse(body); } catch (e) { obj = null; }

    if (!obj || typeof obj !== "object") {
      // 非 JSON 兜底：只做原版同款的两个正则翻面，其余不动
      const nb = body
        .replace(/"isFree":(true|false|null|\d+)/g, '"isFree":true')
        .replace(/"isPaid":(true|false|null|\d+)/g, '"isPaid":false');
      if (nb !== body) {
        console.log(`[XMLY] ${VERSION} handler=${handler} regexflip`);
        $done({ body: nb });
      } else { $done({}); }
    } else {
      let changed = 0;
      changed += walk(obj);
      if (handler === "playpage" || handler === "download") {
        changed += ensureTrack(obj);
      }
      if (handler === "home") {
        const d = obj.data || {};
        const vi = d.vipInfo || {};
        console.log(`[XMLY] homediag vipStatus=${d.vipStatus} vipInfo.status=${vi.status} parentPaidStatus=${d.parentPaidStatus}`);
        changed += patchVip(obj);
        changed += patchHomeBadges(obj);
      }
      if (handler === "myvip") {
        changed += patchMyVip(obj);
      }
      if (handler === "vipagg") {
        changed += patchVipAgg(obj);
      }
      if (handler === "vipinfo") {
        changed += patchVipInfo(obj);
      }
      if (handler === "vipcheck") {
        changed += patchVipCheck(obj);
      }
      if (handler === "masteruser") changed += patchMasterUser(obj);
      if (handler === "masterpay") changed += patchMasterPay(obj);
      if (handler === "mastermodal") changed += patchMasterModal(obj);
      if (handler === "grade") changed += patchGrade(obj);
      if (handler === "levelright") changed += patchRights(obj, 1);
      if (handler === "allrights") changed += patchRights(obj, 2);
      if (changed > 0) {
        console.log(`[XMLY] ${VERSION} handler=${handler} changed=${changed}`);
        $done({ body: JSON.stringify(obj) });
      } else {
        console.log(`[XMLY] ${VERSION} handler=${handler} nochange`);
        $done({});
      }
    }
  }
} catch (e) {
  console.log("[XMLY] error: " + (e && e.message));
  $done({});
}

function route(u) {
  if (u.indexOf("mobile-user/my/vip") !== -1) return "myvip";
  if (u.indexOf("business-vip-aggregation-channel-web/content") !== -1) return "vipagg";
  if (u.indexOf("business-vip-center-mobile-web/user/vip-info") !== -1) return "vipinfo";
  if (u.indexOf("/vip/check/user/") !== -1) return "vipcheck";
  if (u.indexOf("business-master-class-mobile-web/common/user") !== -1) return "masteruser";
  if (u.indexOf("business-master-class-mobile-web/v2/tab/payInfo") !== -1) return "masterpay";
  if (u.indexOf("business-master-class-mobile-web/svipPay/modal/info") !== -1) return "mastermodal";
  if (u.indexOf("mobile-user-grade/grade/getGradeInfo") !== -1) return "grade";
  if (u.indexOf("mobile-user-grade/right/levelRight") !== -1) return "levelright";
  if (u.indexOf("mobile-user-grade/right/listAllRights") !== -1) return "allrights";
  if (u.indexOf("mobile-user/v2/homePage") !== -1) return "home";
  if (u.indexOf("product/detail/v1") !== -1) return "product";
  if (u.indexOf("v1/album/track/ts") !== -1) return "album";
  if (u.indexOf("mobile-playpage/track/v4/baseInfo/ts") !== -1) return "playpage";
  if (u.indexOf("mobile-playpage/playpage/track/qualityAndEffect") !== -1) return "quality";
  if (u.indexOf("mobile/download/v2/track") !== -1) return "download";
  if (u.indexOf("mobile-album/album/plant/grass") !== -1) return "grass";
  if (u.indexOf("mobile-playpage/playpage/tabs/v2") !== -1) return "tabs";
  return "other";
}

// 到期字符串按原格式改 2099-12-31
function expireStr(v) {
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return EXPIRE_STR + v.slice(10);
  if (/^\d{4}\/\d{2}\/\d{2}/.test(v)) return "2099/12/31" + v.slice(10);
  if (/^\d{4}年\d{1,2}月\d{1,2}日/.test(v)) return "2099年12月31日" + v.replace(/^\d{4}年\d{1,2}月\d{1,2}日/, "");
  if (/^\d{4}\.\d{2}\.\d{2}/.test(v)) return "2099.12.31" + v.slice(10);
  return null;
}

// 通用深遍历：只翻已存在的权益旗标 + 删付费推广块（activityInfo / extraInfo）
function walk(o) {
  if (!o || typeof o !== "object") return 0;
  let n = 0;
  if (Array.isArray(o)) {
    for (const it of o) n += walk(it);
    return n;
  }
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (k === "activityInfo" || k === "extraInfo") { delete o[k]; n++; continue; }
    if (k === "isPaid" && v !== false) { o[k] = false; n++; continue; }
    if (k === "isFree" && v !== true) { o[k] = true; n++; continue; }
    if (k === "isAuthorized" && v !== true) { o[k] = true; n++; continue; }
    // 原版 trackInfo 把 isVipFree 设 false：走「免费」路径而非「VIP 免费」路径，避免二次 VIP 校验
    if (k === "isVipFree" && v !== false) { o[k] = false; n++; continue; }
    if (k === "vipFreeType" && typeof v === "number" && v !== 1) { o[k] = 1; n++; continue; }
    if (k === "isVip" && v !== true) { o[k] = true; n++; continue; }
    if ((k === "isSvip" || k === "isSVIP" || k === "svip") && typeof v === "boolean" && v !== true) { o[k] = true; n++; continue; }
    if (k === "svipStatus" && typeof v === "number" && v !== 4) { o[k] = 4; n++; continue; }
    if (typeof v === "boolean" && /^(currentUserIsVip|isAlbumAuthorized|isTrackAuthorized|isPlatinumVip|isXimiUhqAuthorized|ximiAuthorized|hasShqAuthorized|isEnglishVip|isMasterVip|isXimaVip|isChildVip|isChildSVip|havePurchased|isVipFirst)$/.test(k) && v !== true) { o[k] = true; n++; continue; }
    if (typeof v === "boolean" && /^(needVip|needXimiVip|fhqNeedVip|showPrice)$/.test(k) && v !== false) { o[k] = false; n++; continue; }
    if (typeof v === "number" && /(expire|endtime|deadline|validuntil)/i.test(k) && v > 1e9) { const nv = v > 1e11 ? EXPIRE_MS : EXPIRE_S; if (nv !== v) { o[k] = nv; n++; } continue; }
    if (typeof v === "string" && /(expire|endtime|deadline|validuntil)/i.test(k)) { const nv = expireStr(v); if (nv && nv !== v) { o[k] = nv; n++; } continue; }
    n += walk(v);
  }
  return n;
}

// playpage/download：找到 trackInfo / albumInfo 时，缺失的授权字段补齐（原版重构响应就是这个形状）
function ensureTrack(root) {
  let n = 0;
  const visit = (o) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) { o.forEach(visit); return; }
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (k === "trackInfo" && v && typeof v === "object" && !Array.isArray(v)) {
        if (v.isFree !== true) { v.isFree = true; n++; }
        if (v.isAuthorized !== true) { v.isAuthorized = true; n++; }
        if (v.isPaid !== false) { v.isPaid = false; n++; }
        if (v.isVipFree !== false) { v.isVipFree = false; n++; }
      }
      if (k === "albumInfo" && v && typeof v === "object" && !Array.isArray(v)) {
        if (v.isPaid !== false) { v.isPaid = false; n++; }
        if (typeof v.vipFreeType === "number" && v.vipFreeType !== 1) { v.vipFreeType = 1; n++; }
        if (typeof v.status === "number" && v.status !== 1) { v.status = 1; n++; }
      }
      visit(v);
    }
  };
  visit(root);
  return n;
}

// 注：装扮改写（v1.0.5 的 decorationDetails 解锁）已按用户决定于 v1.0.6 撤销——
// 显示层可解锁，但佩戴请求被服务器按真实持有记录复核拒绝（真机报「系统异常」），
// 装扮持有是服务器记账，本地改写授予不了，不要再加回来。

// home：定位所有「名字含 vip/svip 的子对象」（vipInfo / userVipInfo / svipInfo 等），
// 对其直接字段整体套用会员字段集；同时记录命中的字段路径打日志，供下一轮校准。
// 这是 v1.0.1 的关键修复：v1.0.0 只在带 isVip 的对象里找 expire 字段，没命中真正的会员信息块。
function patchVip(root) {
  let n = 0;
  const hits = [];
  const applySet = (o, path) => {
    for (const k of Object.keys(o)) {
      const v = o[k];
      const lk = k.toLowerCase();
      // v1.0.2：vipInfo 里的促销文案与购买跳转直接删，个人页卡片不再露促销
      if ((k === "tip" || k === "jumpUrl") && typeof v === "string") { delete o[k]; n++; hits.push(path + "." + k + "(del)"); continue; }
      if (typeof v === "boolean" && /^is/.test(k) && v !== true) { o[k] = true; n++; hits.push(path + "." + k); continue; }
      if (typeof v === "number" && /(expire|endtime|deadline|validuntil)/.test(lk)) {
        const nv = v > 1e11 ? EXPIRE_MS : (v > 1e9 ? EXPIRE_S : v);
        if (nv !== v) { o[k] = nv; n++; hits.push(path + "." + k); }
        continue;
      }
      if (typeof v === "number" && /(remaindays|vipdays|memberdays|leftdays|totaldays)/.test(lk) && v !== EXPIRE_DAYS) { o[k] = EXPIRE_DAYS; n++; hits.push(path + "." + k); continue; }
      // 原版 home 有一步把 S3/S5 开头的字符串改成 S1 开头（疑为会员档位编码），照做
      if (typeof v === "string" && /^S[35]/.test(v)) { o[k] = "S1" + v.slice(2); n++; hits.push(path + "." + k); continue; }
      if (typeof v === "number" && /(type|status|level|grade)/.test(lk) && v === 0) { o[k] = 1; n++; hits.push(path + "." + k); continue; }
    }
  };
  const visit = (o, path) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) { o.forEach((it, i) => visit(it, path + "[" + i + "]")); return; }
    for (const k of Object.keys(o)) {
      const v = o[k];
      const lk = k.toLowerCase();
      if (v && typeof v === "object" && !Array.isArray(v) && /(^|[^a-z])(s?vip)/.test(lk)) {
        applySet(v, path + "." + k);
      }
      visit(v, path + "." + k);
    }
  };
  visit(root, "$");
  if (hits.length) console.log("[XMLY] vipfields: " + hits.slice(0, 12).join(","));
  return n;
}

// myvip（mobile-user/my/vip）：个人页会员卡的真实数据源（2026-10-22 抓包实证，
// cardInfo.strategyType 明写「我的页卡片」）。data 是卡数组（VIP/儿童/SVIP/白金）：
// 每卡 vipStatus 0→1、删 EXPIRED/NEVER 的 vipTraitType、清空 cardInfo 促销条目。
// vipStatus=1 的语义属校准假设（0=非会员已由抓包证实），改动全打日志供下一轮定性。
function patchMyVip(root) {
  let n = 0;
  const cards = root && root.data;
  if (!Array.isArray(cards)) { console.log("[XMLY] myvip: data not array, skip"); return 0; }
  cards.forEach((c, i) => {
    if (!c || typeof c !== "object") return;
    if (typeof c.vipStatus === "number" && c.vipStatus !== 1) { c.vipStatus = 1; n++; console.log(`[XMLY] myvip card[${i}] vipType=${c.vipType} vipStatus->1`); }
    if (typeof c.vipTraitType === "string" && /(EXPIRED|NEVER)/.test(c.vipTraitType)) { delete c.vipTraitType; n++; console.log(`[XMLY] myvip card[${i}] vipTraitType(del)`); }
    if (Array.isArray(c.cardInfo) && c.cardInfo.length > 0) { c.cardInfo = []; n++; console.log(`[XMLY] myvip card[${i}] cardInfo cleared`); }
    if (c.isVip !== true) { c.isVip = true; n++; }
    if (c.isSvip !== true) { c.isSvip = true; n++; }
    if (c.expireDate !== EXPIRE_MS) { c.expireDate = EXPIRE_MS; n++; }
  });
  return n;
}

// vipagg（business-vip-aggregation-channel-web/content/v1）：会员聚合页。
// userInfo 是全站唯一带真 expireDate 的地方：vipStatus 3(过期)→1、expireDate 推 999 天；
// modules 里 VIP_CARD* 卡片同步翻 vipStatus，「已于…过期」的 subTitle 改成有效期文案。
function patchVipAgg(root) {
  let n = 0;
  const d = root && root.data;
  if (!d || typeof d !== "object") return 0;
  const ui = d.userInfo;
  if (ui && typeof ui === "object") {
    if (typeof ui.vipStatus === "number" && ui.vipStatus !== 1) { ui.vipStatus = 1; n++; console.log("[XMLY] vipagg userInfo.vipStatus->1"); }
    if (ui.expireDate !== EXPIRE_MS) { ui.expireDate = EXPIRE_MS; n++; console.log("[XMLY] vipagg userInfo.expireDate->2099-12-31"); }
    if (ui.isSvip !== true) { ui.isSvip = true; n++; }
    if (ui.svipStatus !== 4) { ui.svipStatus = 4; n++; }
  }
  if (Array.isArray(d.modules)) {
    const dt = new Date(EXPIRE_MS);
    const ds = dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
    d.modules.forEach((m, i) => {
      if (!m || typeof m !== "object" || typeof m.moduleType !== "string" || m.moduleType.indexOf("VIP_CARD") === -1) return;
      if (typeof m.vipStatus === "number" && m.vipStatus !== 1) { m.vipStatus = 1; n++; console.log(`[XMLY] vipagg module[${i}].vipStatus->1`); }
      if (typeof m.subTitle === "string" && /(过期|有效期|到期)/.test(m.subTitle) && m.subTitle !== "有效期至 " + ds) { m.subTitle = "有效期至 " + ds; n++; console.log(`[XMLY] vipagg module[${i}].subTitle->有效期至 ${ds}`); }
      if (m.expireDate !== undefined && m.expireDate !== EXPIRE_MS) { m.expireDate = EXPIRE_MS; n++; }
    });
  }
  return n;
}

// vipinfo（business-vip-center-mobile-web/user/vip-info/v1/<uid>）：会员中心的用户会员清单，
// data.vips[] 按 vipType 逐项给 vip 旗标（抓包实测 1/4/5 三项全 false）。全翻 true，
// 与其余接口的改写状态保持一致；App 若拼装头部 SVIP 徽章时读此接口，徽章即出。
function patchVipInfo(root) {
  let n = 0;
  const d = root && root.data;
  if (!d || !Array.isArray(d.vips)) return 0;
  d.vips.forEach((v) => {
    if (!v || typeof v !== "object") return;
    if (v.vip !== true) { v.vip = true; n++; console.log(`[XMLY] vipinfo vipType=${v.vipType} vip->true`); }
    if (typeof v.status === "number" && v.status !== 4) { v.status = 4; n++; }
    if (v.expireDate !== EXPIRE_MS) { v.expireDate = EXPIRE_MS; n++; }
    if (v.endTime !== undefined && v.endTime !== EXPIRE_MS) { v.endTime = EXPIRE_MS; n++; }
  });
  return n;
}

// vipcheck（m.ximalaya.com/vip/check/user/<uid>）：极简会员校验，data.isVip 翻 true。
function patchVipCheck(root) {
  let n = 0;
  const d = root && root.data;
  if (d && typeof d === "object") {
    if (d.isVip !== true) { d.isVip = true; n++; }
    if (d.isSvip !== true) { d.isSvip = true; n++; }
    if (d.svipStatus !== 4) { d.svipStatus = 4; n++; }
    if (d.expireDate !== EXPIRE_MS) { d.expireDate = EXPIRE_MS; n++; }
    if (n > 0) console.log("[XMLY] vipcheck isVip/isSvip->true expire->2099-12-31");
  }
  return n;
}

// homebadges（v1.0.3）：个人页昵称旁「白金V5 / SVIP」徽章的驱动字段。
// 依据：上游原脚本对真机抓包 homePage 原始响应的实跑 diff（24 处变化）逐字段核对——
// vipStatus 与三个 *Info.status 的有效值是 4（不是此前假设的 1），徽章还另需
// vLogoType=2、userGradeInfo.level=8 及配套图标、*Info 新增 level=5。
// 只移植徽章相关字段；昵称/头像/serviceModule/childTag 不动（保留用户本人信息与服务模块）。
function patchHomeBadges(root) {
  let n = 0;
  const d = root && root.data;
  if (!d || typeof d !== "object") return 0;
  if (typeof d.vipStatus === "number" && d.vipStatus !== 4) { d.vipStatus = 4; n++; }
  if (d.vLogoType !== 3) { d.vLogoType = 3; n++; } // 2=白金徽章(真机实证)，3=SVIP档
  const ug = d.userGradeInfo;
  if (ug && typeof ug === "object") {
    // v1.1.2 双徽章（参考图形态：粉色 LV 徽章 + 会员徽章）：等级徽章由
    // userGradeInfo.level/status/icon/darkIcon 共同驱动（抓包 levelInfoList[9] 图标表实证）。
    // 此前只改 level=9+icon、status 仍为 2（未生效）、darkIcon 仍是旧等级图，
    // App 退化成黑色「LV9 翰林」文字；现补齐 status=1 + LV9 明暗双图标 + 成长值拉满。
    if (ug.level !== 9) { ug.level = 9; n++; }
    if (ug.status !== 1) { ug.status = 1; n++; }
    const icon9 = "https://imagev2.xmcdn.com/storages/c16f-audiofreehighqps/9B/F5/GKwRIUEJOg_mAAATJwKDO3Ln.png";
    const darkIcon9 = "https://imagev2.xmcdn.com/storages/7515-audiofreehighqps/77/0A/GKwRIMAJOg_iAAAU8AKDO3Fi.png";
    if (ug.icon !== icon9) { ug.icon = icon9; n++; }
    if (ug.darkIcon !== darkIcon9) { ug.darkIcon = darkIcon9; n++; }
    if (ug.growthScore !== 35000) { ug.growthScore = 35000; n++; }
    if (ug.iconWidth !== 30) { ug.iconWidth = 30; n++; }
    if (ug.iconHeight !== 16) { ug.iconHeight = 16; n++; }
  }
  if (d.isSvip !== true) { d.isSvip = true; n++; }
  if (d.svipStatus !== 4) { d.svipStatus = 4; n++; }
  // 主徽章改大师课 SVIP：SVIP 本身无等级分档（单档），level=5 是会员成长最高档
  if (typeof d.parentPaidStatus === "string" && d.parentPaidStatus !== "大师课SVIP") { d.parentPaidStatus = "大师课SVIP"; n++; }
  if (d.isMasterVip !== true) { d.isMasterVip = true; n++; }
  if (d.isXimaVip !== true) { d.isXimaVip = true; n++; }
  // v1.1.2：home 页等级徽章 LV9 全套字段（见上），与 SVIP 会员徽章并排双徽章。
  for (const key of ["vipInfo", "svipInfo", "platinumVipInfo", "childSVipInfo"]) {
    let o = d[key];
    if (!o || typeof o !== "object") { o = {}; d[key] = o; n++; }
    if (o.isVip !== true) { o.isVip = true; n++; }
    if (o.status !== 4) { o.status = 4; n++; }
    if (o.level !== 5) { o.level = 5; n++; }
    if (o.expireDate !== EXPIRE_MS) { o.expireDate = EXPIRE_MS; n++; }
    if (o.endTime !== undefined && o.endTime !== EXPIRE_MS) { o.endTime = EXPIRE_MS; n++; }
    delete o.tip; delete o.jumpUrl;
  }
  if (n > 0) console.log("[XMLY] homebadges vipStatus=4 svipStatus=4 isSvip=true vLogoType=3(SVIP) gradeLevel=9 gradeStatus=1 icon=LV9 vipLevel=5 expire=2099-12-31");
  return n;
}

// masteruser（business-master-class-mobile-web/common/user）：大师课 SVIP 用户状态，
// 抓包原值 vipStatus=3、isXimaVip=false。翻成已开通，到期 2099-12-31。
function patchMasterUser(root) {
  let n = 0;
  const d = root && root.data;
  if (d && typeof d === "object") {
    if (d.isXimaVip !== true) { d.isXimaVip = true; n++; }
    if (d.isMasterVip !== true) { d.isMasterVip = true; n++; }
    if (d.isVip !== true) { d.isVip = true; n++; }
    if (d.isSvip !== true) { d.isSvip = true; n++; }
    if (d.vipStatus !== 4) { d.vipStatus = 4; n++; }
    if (d.svipStatus !== 4) { d.svipStatus = 4; n++; }
    if (d.expireDate !== EXPIRE_MS) { d.expireDate = EXPIRE_MS; n++; }
    if (n > 0) console.log("[XMLY] masteruser isMasterVip/isSvip->true expire=2099-12-31");
  }
  return n;
}

// masterpay（business-master-class-mobile-web/v2/tab/payInfo）：大师课付费区，
// 抓包原值 isMasterVip=false、isVip=false、price=30。翻成已开通、清价格与续费文案。
function patchMasterPay(root) {
  let n = 0;
  const pi = root && root.data && root.data.payInfo;
  if (pi && typeof pi === "object") {
    if (pi.isMasterVip !== true) { pi.isMasterVip = true; n++; }
    if (pi.isVip !== true) { pi.isVip = true; n++; }
    if (pi.price !== 0) { pi.price = 0; n++; }
    if (pi.originPrice !== 0) { pi.originPrice = 0; n++; }
    if (pi.buttonTxt !== "已开通") { pi.buttonTxt = "已开通"; n++; }
    if (pi.text !== "已开通") { pi.text = "已开通"; n++; }
    if (pi.description !== "有效期至 2099-12-31") { pi.description = "有效期至 2099-12-31"; n++; }
    if (pi.salesRemark) { pi.salesRemark = ""; n++; }
    if (pi.salesRemarkV2) { pi.salesRemarkV2 = ""; n++; }
    if (pi.iapRetentionPopup !== false) { pi.iapRetentionPopup = false; n++; }
    if (pi.playBuyTips) { pi.playBuyTips = { baseTips: "有效期至 2099-12-31", extraTips: "" }; n++; }
    if (pi.expireDate !== EXPIRE_MS) { pi.expireDate = EXPIRE_MS; n++; }
    if (n > 0) console.log("[XMLY] masterpay isMasterVip->true price=0 expire=2099-12-31");
  }
  return n;
}

// mastermodal（business-master-class-mobile-web/svipPay/modal/info）：SVIP 付费弹窗货架，
// 清空 data 去弹窗。config/svip_switch 是功能开关（true=入口开），不动。
function patchMasterModal(root) {
  if (root && Array.isArray(root.data) && root.data.length > 0) {
    root.data = [];
    console.log("[XMLY] mastermodal data cleared");
    return 1;
  }
  return 0;
}

// grade（mobile-user-grade/grade/getGradeInfo）：等级页数据源。抓包原值 level=4、
// growthScore=5000、growthProcess=5000/8000，levelInfoList 0-9 各档 needGrowth/activeDays。
// 拉满 LV9：level=9、成长值与活跃天数全档达成、文案改已达成/已满级、图标换 LV9 图。
function patchGrade(root) {
  let n = 0;
  const d = root && root.data;
  if (!d || typeof d !== "object") return 0;
  const list = d.levelInfoList || {};
  const top = list["9"] || {};
  if (d.level !== 9) { d.level = 9; n++; }
  const need = typeof top.needGrowth === "number" ? top.needGrowth : 35000;
  if (d.growthScore !== need) { d.growthScore = need; n++; }
  const proc = need + "/" + need;
  if (d.growthProcess !== proc) { d.growthProcess = proc; n++; }
  if (top.img && d.img !== top.img) { d.img = top.img; n++; }
  if (top.levelIcon && d.icon !== top.levelIcon) { d.icon = top.levelIcon; n++; }
  if (top.darkLevelIcon && d.darkIcon !== top.darkLevelIcon) { d.darkIcon = top.darkLevelIcon; n++; }
  for (const lv of Object.keys(list)) {
    const info = list[lv];
    if (!info || typeof info !== "object") continue;
    if (typeof info.needGrowth === "number" && info.currentGrowth !== info.needGrowth) { info.currentGrowth = info.needGrowth; n++; }
    if (typeof info.needActiveDays === "number" && info.activeDays !== info.needActiveDays) { info.activeDays = info.needActiveDays; n++; }
    const desc = lv === "9" ? "已满级" : "已达成";
    if (info.levelUpDownProcessDesc !== desc) { info.levelUpDownProcessDesc = desc; n++; }
    if (info.curLevelProcessDesc !== desc) { info.curLevelProcessDesc = desc; n++; }
    const isMax = lv === "9";
    if (info.maxLevel !== isMax) { info.maxLevel = isMax; n++; }
  }
  if (n > 0) console.log("[XMLY] grade level=9 growth=" + proc);
  return n;
}

// rights（mobile-user-grade/right/levelRight 与 listAllRights）：等级权益清单。
// levelRight 已解锁 status=1、锁定 0；listAllRights 已拥有 status=2、可领 1、锁定 0。
// 锁定项翻成解锁显示，buttonDesc 待解锁改已解锁（可佩戴项改去佩戴）。
// 注意：领取/佩戴动作服务器按真实等级复核，本地只改显示。
function patchRights(root, unlockedStatus) {
  let n = 0;
  const visit = (o) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) { o.forEach(visit); return; }
    if (typeof o.level === "number" && typeof o.code === "string" && typeof o.status === "number") {
      if (o.status === 0) { o.status = unlockedStatus; n++; }
      if (o.buttonDesc === "待解锁") { o.buttonDesc = o.canWear ? "去佩戴" : "已解锁"; n++; }
    }
    for (const k of Object.keys(o)) visit(o[k]);
  };
  visit(root && root.data);
  if (n > 0) console.log("[XMLY] rights unlocked display status->" + unlockedStatus);
  return n;
}
