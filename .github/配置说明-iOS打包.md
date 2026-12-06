# 源起 · GitHub Actions 自动打包 iOS（操作说明）

## 一句话原理

代码推到 GitHub → 在网页点一下 Run → DCloud 官方云打包在云端生成 IPA → 下载 Artifact。
**全程不需要 Mac，绕开本机 CLI 被禁用的问题。**

---

## 一、你需要先准备的 4 样东西

| # | 材料 | 现状 | 怎么拿到 |
|---|---|---|---|
| 1 | GitHub 账号 + 私有仓库 | 待建 | github.com 注册，新建 private 仓库 |
| 2 | DCloud 账号密码 | 有：`9496352@qq.com` | 需实名认证（获取真实 appid 的前提） |
| 3 | 真实 DCloud appid | ✅ **已拿到 `__UNI__E57BBE1`**（2026-12-07 网页创建） | 已写进 `ios-hbuilderx/manifest.json`；Secret `DCLOUD_APPID` 填同一个值 |
| 4a | 发布证书 p12 | ✅ **已复用寰宇同辰账号证书**（团队 LMXVAKSC5D，有效至 2027-10-29） | 文件在 `ios-hbuilderx/证书/源起发布证书-带链.p12`（含完整证书链，云打包推荐）；密码见寰宇同辰项目 `证书/云打包填写卡.md` |
| 4b | 描述文件 mobileprovision | ❌ 需为 `com.jianwu.yuanqi` **新建一个** | Apple Developer 后台 → Profiles → + → App Store → 选 App ID `com.jianwu.yuanqi` → 选上面那张证书 → 下载 |

> **关键点**：证书是「开发者账号级」的，同一账号下所有 App 通用，所以源起能直接复用寰宇同辰的 p12，**不用重新申请证书**（省掉 CSR、买证书等步骤）。
> 但描述文件是「绑 Bundle ID」的，寰宇同辰那份绑的是 `com.jianwu.huanyu.ios`，源起用不了，必须在后台为 `com.jianwu.yuanqi` 新建一份（选同一个证书即可，几分钟搞定）。
> 第 3、4b 样是硬性要求，没有它们 workflow 会在校验步骤直接报错退出（不会白跑）。

### 申请描述文件（唯一还要你在苹果后台点的一步）

已确认 `com.jianwu.yuanqi` 和现有证书同属团队 **LMXVAKSC5D**，所以证书直接复用，只需新建一份描述文件：

| 步骤 | 操作 |
|---|---|
| 1 | 登录 developer.apple.com → **Certificates, Identifiers & Profiles** |
| 2 | 左侧 **Profiles** → 点 **+** |
| 3 | 选 **Distribution → App Store**（上架用；要装测试机就选 Ad Hoc）→ Continue |
| 4 | App ID 选 **`com.jianwu.yuanqi`** → Continue |
| 5 | 证书选 **`iPhone Distribution: jianwu Wang (LMXVAKSC5D)`**（有效期到 2027-10-29）→ Continue |
| 6 | 名字随便填，如 `yuanqi-appstore` → Generate |
| 7 | **Download** 得到 `.mobileprovision` 文件，发给我转成 Base64 |

> 注意别选成 Development 类型，也别选错 App ID，否则云打包会报「证书与 Bundle ID 不匹配」。
>
> **✅ appid 获取方式（2026-12-07）**：不用 HBuilderX，直接在 DCloud 开发者中心网页创建：
> https://dev.dcloud.net.cn/pages/app/list → 登录 `9496352@qq.com` → 右上角「创建应用」→ 类型选 **uni-app** → 填名称「源起」→ 提交，即得 `__UNI__E57BBE1`。
> （寰宇同辰的 `__UNI__5C920D3` 就在同一账号下，证明该账号有申请权限。）
>
> **⚠️ 实测踩坑（2026-12-06）**：用户在后台新建时，证书选了 11-21 新生成的
> `Apple Distribution: jianwu Wang`（有效至 2027-11-21），但本机只有 10-29 那张
> `iPhone Distribution: jianwu Wang` 的 p12 私钥（有效至 2027-10-29）。
> 两张证书不同 → 描述文件与 p12 不匹配，云打包会失败。
> **解决**：在苹果后台编辑这份描述文件，把证书勾选改成 `iPhone Distribution: jianwu Wang (LMXVAKSC5D)`（旧的），
> 重新 Generate + Download。或者反过来，在新证书所在的 Mac 上导出对应 p12 给我。
>
> ✅ **已解决（2026-12-06）**：用户重下 `yuanqi-appstore-2.mobileprovision`，
> Bundle/团队/证书指纹三项与 p12 完全一致（SHA1 `15:DF:45:C5:...`），已归位为
> `ios-hbuilderx/证书/yuanqi-appstore.mobileprovision`，Base64 在 `/tmp/yq-ios-prov.txt`。
> **苹果证书材料至此全部齐备**，只剩 DCloud appid + GitHub。

---

## 二、把证书转成 Base64（在本机终端执行）

GitHub 不能直接存二进制证书，要转成文本。**证书那份我已经转好了**，在 `/tmp/yq-ios-p12.txt`。

```bash
# 发布证书 p12（已完成，可直接用 /tmp/yq-ios-p12.txt）
base64 -i ios-hbuilderx/证书/源起发布证书-带链.p12 | tr -d '\n' > p12.txt

# 描述文件 mobileprovision（等你从苹果后台下载后执行）
base64 -i /路径/com.jianwu.yuanqi.mobileprovision | tr -d '\n' > prov.txt

# 查看结果（复制内容备用）
cat p12.txt
cat prov.txt
```

---

## 三、在 GitHub 仓库配置 Secrets

仓库页面 → **Settings → Secrets and variables → Actions → New repository secret**，逐个添加：

| # | Secret 名称 | 填什么 | 状态 |
|---|---|---|---|
| 1 | `DCLOUD_USER` | `9496352@qq.com` | ✅ 确定 |
| 2 | `DCLOUD_PWD` | 你的 DCloud 账号密码 | ⚠️ 需你填 |
| 3 | `DCLOUD_APPID` | `__UNI__E57BBE1` | ✅ 确定 |
| 4 | `IOS_P12_B64` | 见下方「一键复制页面」`/tmp/yq-ios-p12.txt`（5912 字节） | ✅ 已转好 |
| 5 | `IOS_P12_PWD` | `Abawenchuan1125.` | ✅ 确定 |
| 6 | `IOS_PROV_B64` | 见下方「一键复制页面」`/tmp/yq-ios-prov.txt`（16084 字节） | ✅ 已转好 |
| 7 | `IOS_BUNDLE_ID` | `com.jianwu.yuanqi` | ✅ 确定 |

> 只有第 2 项 `DCLOUD_PWD` 需要你自己填，其余 6 项都已确定。
> workflow 里的 `DCLOUD_APPID` 会在运行时自动改写 manifest.json 的 appid，与本地已写的值一致。
>
> **省事办法**：我生成了一个本地网页 `ios-hbuilderx/证书/Secrets一键复制.html`，
> 打开后每个 Secret 旁边有「复制」按钮，长 Base64 不用手敲，点一下就复制好，直接粘到 GitHub。
> （这个页面含证书密码和 Base64，仅本机使用，**千万别上传到 GitHub**。）

> 全部加密存储，不会出现在日志里。`p12.txt` / `prov.txt` 用完记得删掉。

---

## 四、推送代码到 GitHub

```bash
cd "/Users/wangjianwu/app/源起/源起-完整备份-20261018-备案与合规"
git init
git remote add origin https://github.com/你的账号/仓库名.git
git add .
git commit -m "源起 V3.4 · GitHub 云打包配置"
git branch -M main
git push -u origin main
```

推送前请确认 `.gitignore` 已排除证书（`.p12` / `.mobileprovision`）和大文件。

---

## 五、触发打包

1. 打开仓库 → **Actions** 标签页
2. 左侧选「**源起 · iOS 云打包**」→ 右侧 **Run workflow**
3. 填版本号（如 `3.4.0`），选包类型：
   - `ad-hoc` = 测试包，装指定设备
   - `app-store` = 上架包，传 TestFlight / App Store
4. 点绿色按钮，约 5–15 分钟跑完
5. 跑完点开这次运行 → 页面底部 **Artifacts** → 下载 IPA

---

## 六、常见失败原因

| 报错 | 原因 / 解决 |
|---|---|
| `缺少 Secret xxx` | 第三节的 Secrets 没配全 |
| `appid 无效` | `DCLOUD_APPID` 还是占位符，去 DCloud 重新获取 |
| `证书与 Bundle ID 不匹配` | `IOS_BUNDLE_ID` 和描述文件里的不一致 |
| `登录失败` | DCloud 账号未实名认证，或密码填错 |
| `找不到 IPA` | 云打包失败，展开日志看 DCloud 返回的具体错误 |

---

## 附：本机也能打包（备选）

如果你后面拿到证书，本机也能用图形界面打包（不需要 GitHub）：
打开 HBuilderX → 导入 `ios-hbuilderx/` → 发行 → 原生 App-云打包 → 选证书 → 打包。
不过本机 `/bin/ps` 被禁用，命令行方式不稳，图形界面点选不受影响。
