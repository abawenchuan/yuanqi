# 源起 · iOS 打包（HBuilderX 云打包路线 · 一次性买断版）

不需要 Mac、不需要装 Xcode。HBuilderX → 云打包 → 出 .ipa。

**这一版不做订阅**：App Store 里只建一个「非消耗型项目」`yuanqi.lifetime`，
用户付一次钱永久使用，没有自动续费、没有订阅群组、没有续期文案。

```
ios-hbuilderx/
  manifest.json          ★ uni-app 工程配置（竖屏 / 苹果内购 / 图标 / Bundle ID）
  pages.json  App.vue  main.js
  pages/index/index.vue  ★ 壳页面：web-view + 竖屏锁 + 安全区注入 + 苹果内购桥
  hybrid/html/           ★ 源起 H5 全量（与安卓 APK 同源）+ bridge-ios.js（iOS 桥）
  static/icons/          App 图标（由备案 1024 图标生成，全套尺寸）
  sync_ios_assets.js     安卓 assets 改动后同步到本工程：node sync_ios_assets.js
  README-iOS打包.md      本文件
```

改动都是 **iOS 工程内的拷贝**，`app/src/main/assets/`（安卓）一行没动。

---

## 一、这条 iOS 版做了什么（与安卓版的差异）

| 项 | 安卓（现状） | iOS（本工程） |
|---|---|---|
| 屏幕方向 | 可旋转 | **锁定竖屏**（manifest + 运行时双保险） |
| 注册 / 登录 | 邮箱注册（account.js → 99hpwo.com/yuanqi/api） | **免注册即可用**；账号选填，不强制 |
| 免费试用 | 24 小时 | **3 天（72 小时）**——客户端 + 服务端按 `X-Platform: ios` 双重生效 |
| 付费方式 | 激活码 / 线下开通 | **App Store 一次性买断**（非消耗型 `yuanqi.lifetime`），**不是订阅** |
| 收据校验 | /billing/ack（占位） | **POST /billing/apple** → App Store Server API 拉权威交易状态严格验真 → 永久解锁 |
| 买断权威 | 服务端账号 | **StoreKit `currentEntitlements`**（同一 Apple ID 跨设备通用，退款自动失效）；服务端只做严格风控台账 |
| 兼容页 | App 内跳系统浏览器 | 相同（隐私政策 / 用户协议 → Safari 打开） |

付费墙（试用到期后）只有一张卡片：**「永久解锁」**，价格**实时取 App Store 本地化价格**（不写死），
下方一行说明「一次性付费，不是订阅：不会自动扣款、无需续费」，再下面是「恢复购买」和协议 / 隐私入口。

几点刻意的设计：

- **没有续期/取消说明**——因为根本不是订阅，写那套反而误导用户，也容易让审核误判。
- **非消耗型必须能恢复**：`msRestore()` 走 `restoreComplateRequest`，换设备 / 重装后用同一 Apple ID 点一下就回来。
  「恢复购买」按钮有两处：付费墙底部 + 「关于」页，随时可点，不必等到试用到期。
- **本机购买记录落盘**：买断成功后原生把凭证（transactionId / token / 时间）写入 UserDefaults，
  并镜像到 H5 localStorage，供换机 / 重装对账与客服排查；**解锁权威仍是 StoreKit + 服务端收据校验**，
  本地记录不单独作为解锁依据（防篡改）。同一 Apple ID 在同一平台跨设备通用。
- **iOS 付费墙不放激活码输入**：苹果 3.1.1 要求解锁数字内容走 IAP，界面上再摆一个「填码开通」容易被拒。

iOS 新增文件（都在本工程内）：
- `pages/index/index.vue` —— 壳（竖屏 / 状态栏 / 内购 / 外链）
- `hybrid/html/bridge-ios.js` —— 补齐安卓桥：`window.Android.openUrl / setImmersive`、
  `--status-h / --nav-h` 安全区、`window.AndroidBilling` 内购桥、localStorage 原生镜像（登录 token 防丢）

---

## 二、上架前必须做的 4 件事

### 1. HBuilderX 里获取 appid
manifest.json 里 `appid` 目前是占位 `__UNI__0000000`。
HBuilderX 打开工程 → 打开 manifest.json → 「基础配置」→ **重新获取 appid**（需登录 DCloud 账号并实名认证）。

### 2. App Store Connect 建商品（一次性买断，不是订阅）
- 建 App：Bundle ID **`com.jianwu.yuanqi`**（manifest 里已按此填写；要在开发者后台先注册这个 App ID，证书 / 描述文件也随之创建——寰宇同辰的 `huanyu.mobileprovision` 是绑死它自己 bundle 的，不能混用）
- 左栏「App 内购买项目」→ **「＋」→ 非消耗型项目**（Non-Consumable）
  - 产品 ID：**`yuanqi.lifetime`**（必须一字不差，客户端、服务端、ASC 三处一致）
  - 价格：自定（例如 ¥68 档），上架后可随时改价，**已购买用户不受影响**
  - 本地化名称/描述：如「源起永久解锁 / 一次购买，永久使用全部内容」
  - 提交时附一张购买页截图供审核
- ⚠️ **不要建订阅群组、不要建自动续期订阅**——建了也不会被调用，反而在审核时多一项要解释
- ⚠️ 不要在 ASC 里再配「免费试用」——客户端已经有 3 天试用，两边都配会变成 6 天
- App 信息 → **App 专用共享密钥**：非消耗型验单用不上，可不配；配了也不影响（建议配一份留档）

### 3. 服务端更新（99hpwo.com 那台）★ 严格验单必需
`server/yuanqi_api.py` 已改为**严格验单**：调 Apple 官方 App Store Server API 拉权威交易状态，
不再用老式 verifyReceipt。必须部署两个文件 + 配 ASC 密钥，否则内购无法验单（会明确报错，不会误开通）。

```bash
# 覆盖这两个文件到 /srv/yuanqi_api/：
#   yuanqi_api.py   apple_iap.py      ← apple_iap.py 是新增的，一定要一起传
systemctl restart yuanqi-api
```

**必配环境变量**（与 TestFlight 上传用的是同一套 App Store Connect API 密钥，已存在 GitHub Secrets 里）：

```
ASC_KEY_ID=UB8827KZD5
ASC_ISSUER_ID=0048e477-ece3-42c6-a972-9f1977d8b277
ASC_KEY_P8_B64=<p8 私钥的 base64 一行字符串，即 GitHub Secrets 的 ASC_KEY_P8_B64>
```

**TestFlight 阶段额外必配**（沙盒买断走沙盒环境，不配会拒绝）：

```
YUANQI_APPLE_ALLOW_SANDBOX=1
```

**正式上架前改为**（生产只认真实交易、强校验 App Apple ID）：

```
YUANQI_APPLE_ALLOW_SANDBOX=0
YUANQI_APP_APP_APPLE_ID=<ASC App 信息页的 Apple ID 数字>
```

其它可选（默认值即可）：

```
YUANQI_APPLE_IDS=yuanqi.lifetime
YUANQI_APPLE_LIFETIME_IDS=yuanqi.lifetime
YUANQI_APPLE_BUNDLE=com.jianwu.yuanqi
```

> 依赖：只需系统 `openssl`（服务器必备），**不需要** pip 装 cryptography / pyjwt。

**退款自动撤销**：在 ASC → App 信息 → App Store Server Notifications，
把生产/沙盒通知 URL 填 `https://99hpwo.com/yuanqi/api/billing/apple/notify`，
用户退款后服务端会自动撤销会员（REFUND / REVOKE 通知）。

自检：
- `curl -s https://99hpwo.com/yuanqi/api/health` → `ok:true`
- `curl -s https://99hpwo.com/yuanqi/privacy.html` → 返回网页（含"王建武"、新备案号，无公司名）
- 沙盒买一笔：服务端日志无 `apple iap verify failed`，客户端显示「购买成功，已永久解锁」
- 换设备 / 重装后点「恢复购买」→ 同一 Apple ID 自动找回买断状态
- 免注册验单：`/billing/apple` 不带 X-Token 也能验过（匿名买断），服务端台账 uid 留空

### 4. 证书
云打包要选「自有证书」：iOS 发布证书 .p12 + 对应 bundle 的发布描述文件 .mobileprovision
（参考寰宇同辰 `苹果打包-iOS/证书/云打包填写卡.md` 的填法，但证书要给源起新做一套）。

### 5. App Store Connect 填写信息（隐私政策 / 技术支持网址）★ 审核必填

在 ASC → App 信息 → **App 信息** 里填：

| 字段 | 填写内容 | 状态 |
|---|---|---|
| **隐私政策网址**（Privacy Policy URL） | `https://99hpwo.com/yuanqi/privacy.html` | ✅ 已部署、匿名可访问（HTTP 200） |
| **技术支持网址**（Support URL） | `https://99hpwo.com/yuanqi/index.html`（产品官网，含客服邮箱） | ✅ 已部署、匿名可访问（HTTP 200） |
| 隐私政策（供审核） | 提审备注里可再附 `https://99hpwo.com/yuanqi/privacy.html` | 同上 |

这两个网址必须是**公网 HTTPS、无需登录即可打开**（苹果审核会真的点开）。已实测均返回 200。

合规网页已全部更新为最新版（2026-12-08）：**无"文化传媒公司"字样**，开发者统一为**个人开发者王建武**，
备案号 `蜀ICP备2026054247号-4A`，试用 3 天 + 一次买断说明。中英文版均已部署：
`index / privacy / agreement / permissions` 及对应 `-en` 版、`en.html`，旧版备份在服务器 `/srv/yuanqi/.bak-20261208/`。

> App 内「隐私政策 / 用户协议 / 权限清单」打开的也是这套网页（YQ_ABOUT.base），内容一致。

---

## 三、云打包步骤

1. HBuilderX → 文件 → 导入 → 从本地目录导入 → 选 `ios-hbuilderx/`
2. 登录 DCloud 账号，manifest 重新获取 appid（见上）
3. 发行 → 原生App-云打包 → iOS：
   - 包名：`com.jianwu.yuanqi`
   - 证书：自有证书（.p12 + 密码 + .mobileprovision）
   - 渠道/模块：确认 Payment（appleiap）已勾选（manifest 已配）
4. 打包完成后下载 .ipa → Transporter / Appuploader 上传 App Store Connect

## 四、改了 H5 之后

```bash
cd ios-hbuilderx
node sync_ios_assets.js     # 安卓 assets → hybrid/html，自动补回桥接脚本
```
只改 iOS 侧的 H5 就直接编辑 `hybrid/html/`。

## 五、常见问题

| 症状 | 原因 / 处理 |
|---|---|
| 买断卡片一直「价格获取中…」/「暂不可用」 | ASC 没建非消耗型项目 / 商品 ID 不是 `yuanqi.lifetime` / 没签付费协议（ASC「协议、税务和银行业务」）/ 商品还在「准备提交」状态（需与版本一起提交审核） |
| 报 appleiap channel missing | 云打包没勾 Payment 模块（manifest `modules.Payment` 已配，重新打包） |
| 付了钱没解锁 | 服务端没部署新版；先看 `/billing/apple` 返回（`no_matching_purchase` = 商品 ID 对不上；`wrong_bundle` = Bundle ID 对不上），再让用户点「恢复购买」 |
| 点恢复购买提示「没有找到」 | 该 Apple ID 确实没买过；或沙盒账号登录的不是同一个。正式环境用真实 Apple ID |
| 试用期显示不对 | 确认服务端已更新（/access 返回 trial_hours 按 X-Platform 分 72/24） |
| 外链打不开 | bridge-ios.js 没加载：检查 index.html 里 `uni.webview.js`、`bridge-ios.js` 两行在最前 |

## 六、审核注意（踩过的坑都写在这）

- **3.1.1**：数字内容解锁必须走 IAP。所以 iOS 付费墙只放「立即购买」，激活码入口在 iOS 端隐藏。
- **3.1.2 不适用**：我们不是订阅，界面上不出现「自动续期」「取消订阅」字样，避免审核按订阅标准来要求。
- **恢复购买**：非消耗型项目必须提供，按钮已在付费墙底部，别删。
- 深色底 + 白字状态栏已在壳里运行时强制（云打包生成的 Info.plist 不受本地控制）
- 隐私政策 / 用户协议一律 Safari 打开（有返回、审核认），链接会带上来源参数
- 「登录 / 注册」是邮箱制，不强制手机号；账号内含注销与删号入口（合规需要）
- 测试账号：`9496352@qq.com`（服务端 is_admin，永远解锁）——提审时填在审核备注里
- 提审备注建议写明：本 App 无需登录即可体验 3 天全部内容；如需长期测试请用上面的测试账号
