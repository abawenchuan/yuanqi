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
| 注册 / 登录 | 邮箱注册（account.js → 99hpwo.com/yuanqi/api） | **完全相同**，同一套账号、同一台服务器 |
| 免费试用 | 24 小时 | **3 天（72 小时）**——客户端 + 服务端按 `X-Platform: ios` 双重生效 |
| 付费方式 | 激活码 / 线下开通 | **App Store 一次性买断**（非消耗型 `yuanqi.lifetime`），**不是订阅** |
| 收据校验 | /billing/ack（占位） | **POST /billing/apple** → verifyReceipt 验真 → `plan=pro` + `paid_until=NULL`（永久） |
| 兼容页 | App 内跳系统浏览器 | 相同（隐私政策 / 用户协议 → Safari 打开） |

付费墙（试用到期后）只有一张卡片：**「永久解锁」**，价格**实时取 App Store 本地化价格**（不写死），
下方一行说明「一次性付费，不是订阅：不会自动扣款、无需续费」，再下面是「恢复购买」和协议 / 隐私入口。

几点刻意的设计：

- **没有续期/取消说明**——因为根本不是订阅，写那套反而误导用户，也容易让审核误判。
- **非消耗型必须能恢复**：`msRestore()` 走 `restoreComplateRequest`，换设备 / 重装后用同一 Apple ID 点一下就回来。
- **iOS 付费墙不放激活码输入**：苹果 3.1.1 要求解锁数字内容走 IAP，界面上再摆一个「填码开通」容易被拒。
  已经在线下买过码的用户，直接点「登录已开通账号」——账号权限在服务端，跨平台通用。
- 买断同样**要求先登录**，购买绑邮箱，方便换机对账与客服处理。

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

### 3. 服务端更新（99hpwo.com 那台）
`server/yuanqi_api.py` 已改好（非消耗型永久开通 + CORS 放行 `X-Platform`），把新文件部署上去：

```bash
# 覆盖 /srv/yuanqi_api/yuanqi_api.py 后
systemctl restart yuanqi-api
```

可选环境变量（不配就是默认值，通常不用动）：

```
YUANQI_APPLE_IDS=yuanqi.lifetime
YUANQI_APPLE_LIFETIME_IDS=yuanqi.lifetime
YUANQI_APPLE_BUNDLE=com.jianwu.yuanqi
# YUANQI_APPLE_SECRET=<ASC 的 App 专用共享密钥>   # 非消耗型可不填
```

自检：`curl -s https://99hpwo.com/yuanqi/api/health` 返回 `ok:true` 即可。
`/billing/apple` 不带 token 时应返回 401 `need_token`，说明路由通了。

### 4. 证书
云打包要选「自有证书」：iOS 发布证书 .p12 + 对应 bundle 的发布描述文件 .mobileprovision
（参考寰宇同辰 `苹果打包-iOS/证书/云打包填写卡.md` 的填法，但证书要给源起新做一套）。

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
