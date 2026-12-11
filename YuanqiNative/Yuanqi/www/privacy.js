/* ============ 隐私政策：内容 + 渲染（APP 内浮层 / 独立网页共用） ============
   原则：只有一份文案，APP 内 showPrivacy() 与 privacy.html 都调用 renderPrivacy()，
   改内容只改这里，不会出现两处说法不一致。
   文案口径必须和实际行为对上：本软件不设账号，不收集邮箱 / 手机号 / 密码，也不上传任何个人信息。
   iOS 的买断权益只存在于 Apple 的 StoreKit，本地只存试用开始时间与语言偏好。 */

const PRIVACY_UPDATED = '2026-12-12';
const PRIVACY_ORG = '王建武';   // 开发者（个人开发者，无公司主体）
const PRIVACY_CREATOR = 'Wang Jianwu';   // 英文版开发者名
const PRIVACY_APP = '源起（Origin）';
const PRIVACY_MAIL = '9496352@qq.com';
const PRIVACY_ICP = '蜀ICP备2026054247号-4A';

const PRIVACY = {
  zh: {
    title: '隐私政策',
    meta: `适用于 ${PRIVACY_APP} 客户端与网页版 · 更新日期 ${PRIVACY_UPDATED} · 生效日期 ${PRIVACY_UPDATED}`,
    sections: [
      { h: '一、我们是谁', blocks: [
        { p: `${PRIVACY_APP} 由个人开发者${PRIVACY_ORG}（以下简称"我们"）开发和运营。本政策说明我们如何对待你在使用本软件时涉及的信息。` },
        { p: '一句话概括：<b>本软件不需要注册，我们也不建立任何账号。你不用填邮箱、不用设密码；免费试用结束后，用你的 Apple ID 在 App Store 内购一次买断即可永久使用。</b>' }
      ]},
      { h: '二、我们不收集什么', blocks: [
        { p: '本软件没有广告 SDK、没有统计 SDK、没有第三方登录，下列信息我们从不读取、不上传：' },
        { ul: [
          '设备标识符（IMEI / OAID / IDFA / Android ID / MAC 地址）',
          '精确或粗略地理位置',
          '通讯录、短信、通话记录',
          '相册、摄像头、麦克风',
          '剪贴板内容、已安装应用列表',
          '你的浏览记录、使用时长画像'
        ]}
      ]},
      { h: '三、我们不建立账号，也不保存你的身份信息', blocks: [
        { p: '本软件没有注册 / 登录功能，因此<b>不存在账号，也就不存在邮箱、手机号、密码、会话凭据</b>。下列信息只留在你自己的设备上，不会上传到我们的服务器：' },
        { table: {
          head: ['信息', '是否上传', '用途', '保存位置'],
          rows: [
            ['首次打开时间', '否', '计算 3 天免费试用是否到期', '仅本机（App 内部存储）'],
            ['界面语言偏好', '否', '记住你选的语言', '仅本机'],
            ['内购权益', '由 Apple 保存', '判定是否已买断', 'Apple 的 StoreKit，我们不接收、不存储']
          ]
        }},
        { p: '换句话说：即使你把我们的服务器全部关掉，已买断的用户照样能解锁全部内容——因为解锁凭据在你自己的 Apple ID 里。' }
      ]},
      { h: '四、试用与付费', blocks: [
        { p: '下载即用，首次打开起提供 3 天全功能免费试用。试用结束后，可一次性买断永久使用。' },
        { p: 'iOS 版通过 App Store 内购完成一次性买断（非消耗型项目，不是订阅、不会自动续费）。购买与权益完全由 Apple 处理：资格以你的 Apple ID 购买记录为准，换设备后用同一 Apple ID 点「恢复购买」即可找回。' },
        { p: '我们<b>不接收也不存储</b>你的收据、订单号或支付信息；App 只在你的设备上向 StoreKit 查询「这个 Apple ID 是否已买断」，查询结果不离开设备。' }
      ]},
      { h: '五、信息如何使用', blocks: [
        { p: '本机保存的两项信息（试用开始时间、语言偏好）只用于本机判断试用是否到期、界面显示什么语言，不上传、不共享。' },
        { p: '我们<b>不会</b>收集或使用你的信息用于广告投放、用户画像、算法推荐，也不会出售、出租或以任何形式提供给第三方。' }
      ]},
      { h: '六、权限说明', blocks: [
        { p: '本软件只使用一项与网络相关的能力，不申请相机、麦克风、相册、定位、通讯录等任何隐私权限：' },
        { table: {
          head: ['能力', '用途', '是否可拒绝'],
          rows: [
            ['访问网络', '打开用户协议 / 隐私政策 / 官网页面、加载天文图片素材', '可拒绝，拒绝后离线科普内容照常可用'],
            ['本机存储（App 沙盒内）', '保存试用开始时间与语言偏好', '随 App 一起删除']
          ]
        }}
      ]},
      { h: '七、存储与安全', blocks: [
        { p: '本软件不设服务器账号库，因此我们这边没有任何可供泄露的账号数据。设备上的两项本地信息位于 App 沙盒内，随 App 一起删除。' },
        { p: '打开外链时使用 HTTPS 加密传输。内购交易全程由 Apple 处理，我们不接触支付信息。' }
      ]},
      { h: '八、你的权利', blocks: [
        { p: '你可以随时：' },
        { ul: [
          '查看：本机只存了试用开始时间与语言偏好，没有可查询的个人资料',
          '清除：删除 App 即清除全部本地数据（试用计时随之重置）',
          '管理购买：购买记录在 Apple 侧，可在 App Store 的「账户 → 购买记录」查看，退款按 Apple 的流程申请',
          '联系我们：对隐私有任何疑问，发邮件到 ' + PRIVACY_MAIL
        ]}
      ]},
      { h: '九、数据保留期限', blocks: [
        { p: '我们不保留任何账号数据，因为从来不建立账号。设备上的本地信息在你删除 App 时一并消失。购买记录由 Apple 依据其政策保存。' }
      ]},
      { h: '十、未成年人保护', blocks: [
        { p: '本软件是面向大众的科学教育工具，内容适合全年龄使用，且不收集任何个人信息，因此未成年人可以放心使用。若家长对内容有疑问，欢迎来信沟通。' }
      ]},
      { h: '十一、政策更新', blocks: [
        { p: '本政策如有实质性变更，我们会在 APP 内"关于"页与官网同步更新并标注更新日期。继续使用即视为接受更新后的政策。' }
      ]},
      { h: '十二、联系我们', blocks: [
        { p: `开发者：${PRIVACY_ORG}<br>客服邮箱：${PRIVACY_MAIL}<br>APP 备案号：${PRIVACY_ICP}` },
        { p: '我们通常在 3 个工作日内回复。' }
      ]}
    ],
    foot: '本政策同时提供英文版本，如有歧义以中文版本为准。'
  },

  en: {
    title: 'Privacy Policy',
    meta: `For the ${PRIVACY_APP} app and web version · Last updated ${PRIVACY_UPDATED} · Effective ${PRIVACY_UPDATED}`,
    sections: [
      { h: '1. Who we are', blocks: [
        { p: `${PRIVACY_APP} is created and maintained by individual developer ${PRIVACY_CREATOR} ("we"). This policy explains how we handle information when you use the app.` },
        { p: 'In one sentence: <b>the app needs no sign-up — download and use it; an account is entirely optional, and only if you choose to register do we store your email and a password hash that cannot be reversed.</b>' }
      ]},
      { h: '2. What we never collect', blocks: [
        { p: 'The app contains no advertising SDK, no analytics SDK and no third-party login. We never read or upload:' },
        { ul: [
          'Device identifiers (IMEI / OAID / IDFA / Android ID / MAC address)',
          'Precise or coarse location',
          'Contacts, SMS or call logs',
          'Photos, camera or microphone',
          'Clipboard contents or the list of installed apps',
          'Browsing history or usage profiles'
        ]}
      ]},
      { h: '3. There is no account, and we store no identity data', blocks: [
        { p: 'The app has no sign-up or sign-in, so <b>there is no account — and therefore no email, phone number, password or session token</b>. The only information involved stays on your own device and is never uploaded:' },
        { table: {
          head: ['Data', 'Uploaded?', 'Purpose', 'Where it lives'],
          rows: [
            ['First-launch time', 'No', 'Work out whether the 3-day trial has ended', 'On device only (app storage)'],
            ['Language preference', 'No', 'Remember the language you picked', 'On device only'],
            ['Purchase entitlement', 'Held by Apple', 'Decide whether the app is unlocked', "Apple's StoreKit — we never receive or store it"]
          ]
        }},
        { p: 'In practice: our servers could be shut down entirely and a paying user would still be unlocked, because the entitlement lives in their own Apple ID.' }
      ]},
      { h: '4. Trial and payment', blocks: [
        { p: 'Download and use it: the first launch starts a 3-day full-feature trial. After that, a one-time purchase unlocks everything for good.' },
        { p: 'On iOS the unlock is a one-time in-app purchase (non-consumable — not a subscription, no automatic renewal). Apple handles the entire transaction: your entitlement follows your Apple ID, and on another device you tap Restore Purchases.' },
        { p: 'We <b>never receive or store</b> your receipt, order ID or payment details. The app only asks StoreKit, on your device, whether this Apple ID already owns the unlock; the answer never leaves the device.' }
      ]},
      { h: '5. How we use it', blocks: [
        { p: 'The two pieces of local data (trial start, language) are used only on your device to decide whether the trial is over and which language to show. They are never uploaded or shared.' },
        { p: 'We <b>never</b> use any data for advertising, profiling or recommendations, and we never sell, rent or share it with third parties.' }
      ]},
      { h: '6. Permissions', blocks: [
        { p: 'The app uses one network capability and requests no camera, microphone, photo library, location or contacts access:' },
        { table: {
          head: ['Capability', 'Purpose', 'Optional?'],
          rows: [
            ['Network access', 'Open the terms / privacy / website pages and load astronomy imagery', 'Yes — offline science content still works'],
            ['Local app storage (sandbox)', 'Keep the trial start time and language preference', 'Removed together with the app']
          ]
        }}
      ]},
      { h: '7. Storage and security', blocks: [
        { p: 'Because there is no account database, there is no account data on our side that could leak. The two local values live inside the app sandbox and disappear with the app.' },
        { p: 'External pages are opened over HTTPS. The purchase is handled entirely by Apple; we never touch payment details.' }
      ]},
      { h: '8. Your rights', blocks: [
        { p: 'At any time you may:' },
        { ul: [
          'Inspect: the device holds only a trial timestamp and a language code — there is no profile to look up',
          'Erase: deleting the app removes all local data (the trial timer resets with it)',
          'Manage purchases: records sit with Apple under App Store → Account → Purchase History; refunds follow Apple\'s process',
          'Contact us: email ' + PRIVACY_MAIL + ' with any privacy question'
        ]}
      ]},
      { h: '9. Retention', blocks: [
        { p: 'We retain nothing, because we never create an account. Local values disappear when you delete the app. Purchase records are kept by Apple under its own policies.' }
      ]},
      { h: '10. Children', blocks: [
        { p: 'This is a general-audience science education app suitable for all ages. It collects no personal information at all, so it is safe for younger users. Parents with content questions are welcome to write to us.' }
      ]},
      { h: '11. Changes', blocks: [
        { p: 'If this policy changes materially we will update it here, in the in-app About page, and on the website, with a new effective date. Continued use means you accept the updated policy.' }
      ]},
      { h: '12. Contact', blocks: [
        { p: `Creator: ${PRIVACY_CREATOR}<br>Support email: ${PRIVACY_MAIL}<br>App filing no.: ${PRIVACY_ICP}` },
        { p: 'We usually reply within 3 business days.' }
      ]}
    ],
    foot: 'A Chinese version of this policy is also provided. If there is any discrepancy, the Chinese version prevails.'
  }
};

/* 渲染到任意容器（APP 内浮层 / 独立网页共用） */
function renderPrivacy(container, lang, opts) {
  if (!container) return;
  opts = opts || {};
  const L = (lang === 'zh') ? 'zh' : 'en';
  const d = PRIVACY[L];
  const blocks = d.sections.map(s => {
    const inner = s.blocks.map(b => {
      if (b.p) return `<p>${b.p}</p>`;
      if (b.ul) return `<ul>${b.ul.map(x => `<li>${x}</li>`).join('')}</ul>`;
      if (b.table) {
        const head = `<tr>${b.table.head.map(h => `<th>${h}</th>`).join('')}</tr>`;
        const rows = b.table.rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
        return `<table>${head}${rows}</table>`;
      }
      return '';
    }).join('');
    return `<h4>${s.h}</h4>${inner}`;
  }).join('');
  const head = (opts.noTitle) ? '' : `<h2>${d.title}</h2>`;
  container.innerHTML = `
    ${head}
    <div class="pv-meta">${d.meta}</div>
    ${blocks}
    <div class="pv-foot">${d.foot}</div>
  `;
}

/* ============ APP 内隐私页浮层 ============ */
let privacyLang = null;

function showPrivacy(lang) {
  let m = document.getElementById('privacy-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'privacy-modal';
    m.innerHTML = `
      <div class="pv-head">
        <div class="pv-back" onclick="hidePrivacy()">‹</div>
        <div class="pv-title" id="pv-title"></div>
        <div class="pv-lang" id="pv-lang" onclick="togglePrivacyLang()"></div>
      </div>
      <div class="pv-body" id="pv-body"></div>`;
    document.body.appendChild(m);
  }
  privacyLang = lang || (typeof LANG !== 'undefined' ? LANG : 'en');
  paintPrivacy();
  m.classList.add('show');
  const body = document.getElementById('pv-body');
  if (body) body.scrollTop = 0;
}

function hidePrivacy() {
  const m = document.getElementById('privacy-modal');
  if (m) m.classList.remove('show');
}

function togglePrivacyLang() {
  privacyLang = (privacyLang === 'zh') ? 'en' : 'zh';
  paintPrivacy();
}

function paintPrivacy() {
  const zh = privacyLang === 'zh';
  const tEl = document.getElementById('pv-title');
  if (tEl) tEl.textContent = zh ? '隐私政策' : 'Privacy Policy';
  const bEl = document.getElementById('pv-lang');
  if (bEl) bEl.textContent = zh ? 'EN' : '中文';
  renderPrivacy(document.getElementById('pv-body'), privacyLang, { noTitle: true });
}
