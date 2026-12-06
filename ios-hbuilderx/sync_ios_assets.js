/* ============================================================
   源起 · 安卓 assets → iOS 壳 资产同步脚本
   用法：在 ios-hbuilderx 目录里执行  node sync_ios_assets.js
   ------------------------------------------------------------
   安卓的 app/src/main/assets/ 是唯一数据源。改了 H5 后跑一次本脚本，
   iOS 壳的 hybrid/html 就跟上；index.html 的桥接 <script> 会自动补回。
   ============================================================ */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'app', 'src', 'main', 'assets');
const DST = path.join(__dirname, 'hybrid', 'html');

if (!fs.existsSync(SRC)) {
  console.error('找不到安卓 assets 目录：' + SRC);
  process.exit(1);
}

/* iOS 侧打过补丁的文件：同步时**不覆盖**，改了 H5 逻辑时需手动 diff 合并 */
const SKIP = new Set([
  'bridge-ios.js',      // iOS 桥（安卓没有）
  'uni.webview.js',     // uni-app 通信库（安卓没有）
  'membership.js',      // iOS：3 天试用 + 一次性买断付费墙（无订阅）
  'account.js',         // iOS：请求带 X-Platform: ios
]);
let copied = 0, skipped = 0;

for (const name of fs.readdirSync(SRC)) {
  if (SKIP.has(name)) { skipped++; continue; }
  const from = path.join(SRC, name);
  if (!fs.statSync(from).isFile()) continue;
  fs.copyFileSync(from, path.join(DST, name));
  copied++;
}

// index.html：安卓版没有 iOS 桥，复制完要把两行 <script> 补回去
const idxPath = path.join(DST, 'index.html');
let html = fs.readFileSync(idxPath, 'utf-8');
if (html.indexOf('uni.webview.js') < 0) {
  html = html.replace(
    '  <script src="config.js"></script>',
    '  <!-- uni-app web-view 通信库：提供 window.uni.postMessage -->\n' +
    '  <script src="uni.webview.js"></script>\n' +
    '  <!-- iOS 桥接层（必须排在其它脚本之前） -->\n' +
    '  <script src="bridge-ios.js"></script>\n' +
    '  <script src="config.js"></script>');
  fs.writeFileSync(idxPath, html);
  console.log('index.html 已补回 iOS 桥接 <script>。');
} else {
  console.log('index.html 桥接 <script> 已存在。');
}

console.log(`同步完成：复制 ${copied} 个文件，跳过 ${skipped} 个（iOS 专属不覆盖）。`);
