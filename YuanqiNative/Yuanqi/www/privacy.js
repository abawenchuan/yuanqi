/* ============ 隐私政策：内容 + 渲染（APP 内浮层 / 独立网页共用） ============
   原则：只有一份文案，APP 内 showPrivacy() 与 privacy.html 都调用 renderPrivacy()，
   改内容只改这里，不会出现两处说法不一致。
   文案口径必须和实际行为对上：不注册时不收集任何个人信息；注册只存邮箱 + 密码哈希。 */

const PRIVACY_UPDATED = '2026-12-08';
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
        { p: '一句话概括：<b>本软件免注册、下载即用，你不注册也能完整试用；账号注册完全自愿，只有你主动注册时才会保存邮箱和一个无法还原的密码哈希。</b>' }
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
      { h: '三、注册账号时我们保存什么', blocks: [
        { p: '注册与登录完全自愿。只有你主动填写并提交时，才会产生下列数据：' },
        { table: {
          head: ['信息', '是否保存', '用途', '保存位置与形式'],
          rows: [
            ['邮箱地址', '是', '作为账号名，用于登录与找回账号', '我们的服务器（中国境内）'],
            ['密码', '仅哈希', '校验登录身份', '服务端只保存 PBKDF2 加盐哈希，不保存明文，任何人（包括我们）都无法还原'],
            ['注册时间 / 最近登录时间', '是', '账号安全与客服核查', '我们的服务器'],
            ['登录凭证 token', '是', '保持登录状态（30 天有效，退出即失效）', '你的设备本地 + 服务器会话表'],
            ['界面语言偏好', '是', '记住你选的语言', '仅保存在你的设备本地，不上传']
          ]
        }},
        { p: '未注册时，软件的全部功能（元素周期表、原子 / 分子 3D 模型、太阳系）均可正常使用，不产生任何账号数据。' }
      ]},
      { h: '四、试用与付费', blocks: [
        { p: '本软件免注册、下载即用，提供 3 天全功能免费试用（iOS 版 3 天 / 安卓版 24 小时）。试用结束后，可一次性买断永久使用，无需注册账号。' },
        { p: 'iOS 版通过 App Store 内购完成一次性买断（非消耗型项目，不是订阅、不会自动续费）。购买资格以你的 Apple ID 购买记录为准，换设备后用同一 Apple ID 点「恢复购买」即可找回。我们服务端仅做购买凭证的真实性校验与交易台账记录，不因买断而收集你的个人信息。' },
        { p: '如你自愿注册账号，我们只保存账号的会员状态（试用开始时间、开通方式与有效期），不记录你的浏览内容；未注册用户的试用计时仅保存在本设备。' }
      ]},
      { h: '五、信息如何使用', blocks: [
        { p: '上述信息仅用于：① 完成注册、登录与身份校验；② 在你忘记密码或账号异常时提供客服支持；③ 满足法律法规对账号实名与日志留存的要求。' },
        { p: '我们<b>不会</b>将这些信息用于广告投放、用户画像、算法推荐，也不会出售、出租或以任何形式提供给第三方。' }
      ]},
      { h: '六、权限说明', blocks: [
        { p: '本软件仅申请两项系统权限，均与"联网"有关，不涉及隐私数据：' },
        { table: {
          head: ['权限', '用途', '是否可拒绝'],
          rows: [
            ['INTERNET（访问网络）', '注册 / 登录、打开隐私政策与官网页面', '可拒绝，拒绝后仅影响账号相关功能，离线科普内容照常可用'],
            ['ACCESS_NETWORK_STATE（网络状态）', '判断当前是否联网，避免无网时反复重试', '可拒绝，仅影响网络状态提示']
          ]
        }}
      ]},
      { h: '七、存储与安全', blocks: [
        { p: '账号数据存放在我们自建的服务器（位于中国境内），不存放在任何第三方云平台。传输过程使用 HTTPS 加密（正式环境）；密码使用 PBKDF2 加盐哈希；登录 token 为随机生成的 32 字节串，30 天过期，退出登录即刻作废。' },
        { p: '尽管我们采取了上述措施，互联网上没有绝对安全的环境。请勿使用与其他网站相同的密码。' }
      ]},
      { h: '八、你的权利', blocks: [
        { p: '你可以随时：' },
        { ul: [
          '查询 / 更正：在账号面板查看当前登录邮箱，或来信更正',
          '退出登录：APP 内一键退出，立即清除本机登录凭证',
          '删除数据 / 注销账号：发送邮件至 ' + PRIVACY_MAIL + '，注明注册邮箱，我们将在 7 个工作日内删除你的账号及全部关联数据（邮箱、密码哈希、会话记录）',
          '撤回同意：不再登录并申请注销即可'
        ]}
      ]},
      { h: '九、数据保留期限', blocks: [
        { p: '账号数据在你账号存续期间保留。注销后 30 天内从生产库与备份中删除。未注册用户不产生任何需要保留的数据。' }
      ]},
      { h: '十、未成年人保护', blocks: [
        { p: '本软件是面向大众的科学教育工具，内容适合全年龄使用。我们不会主动收集未成年人的个人信息；未满 14 周岁的用户请在监护人同意并指导下注册账号。若监护人发现未成年人未经同意注册，可来信要求删除。' }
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
      { h: '3. What we store if you register', blocks: [
        { p: 'Registration is entirely optional. The following data exists only if you type it in and submit it:' },
        { table: {
          head: ['Data', 'Stored?', 'Purpose', 'Where / how'],
          rows: [
            ['Email address', 'Yes', 'Account name for sign-in and recovery', 'Our own server (in China)'],
            ['Password', 'Hash only', 'Verify your identity at sign-in', 'PBKDF2 salted hash only — never plaintext; not reversible by anyone, including us'],
            ['Sign-up / last sign-in time', 'Yes', 'Account security and support', 'Our own server'],
            ['Session token', 'Yes', 'Keep you signed in (valid 30 days; revoked on sign-out)', 'Your device + our session table'],
            ['Language preference', 'Yes', 'Remember your chosen language', 'Stored only on your device, never uploaded']
          ]
        }},
        { p: 'Without an account, every feature (periodic table, atom / molecule 3D models, solar system) works normally and no account data is created.' }
      ]},
      { h: '4. Trial and payment', blocks: [
        { p: 'The app needs no sign-up — download and use it. It includes a 3-day full-feature free trial on iOS (24 hours on Android). After the trial, you can buy a lifetime unlock with no account required.' },
        { p: 'On iOS the lifetime unlock is a one-time in-app purchase (non-consumable — not a subscription, no automatic renewal). Your entitlement is tied to your Apple ID; on another device, use the same Apple ID and tap Restore Purchases. Our server only verifies the purchase credential and keeps a transaction ledger — buying does not collect any personal information about you.' },
        { p: 'If you voluntarily create an account, we store only your entitlement status (trial start, activation method, expiry) — never what you browse. For guests the trial timer lives on your device only.' }
      ]},
      { h: '5. How we use it', blocks: [
        { p: 'Only to: (a) register you, sign you in and verify identity; (b) support you when you forget your password or notice unusual activity; (c) meet legal record-keeping requirements.' },
        { p: 'We <b>never</b> use this data for advertising, profiling or algorithmic recommendations, and we never sell, rent or share it with third parties.' }
      ]},
      { h: '6. Permissions', blocks: [
        { p: 'The app requests two permissions, both network-related. Neither touches personal data:' },
        { table: {
          head: ['Permission', 'Purpose', 'Optional?'],
          rows: [
            ['INTERNET', 'Register / sign in, open policy and website pages', 'Yes — if denied, only account features are affected; offline science content still works'],
            ['ACCESS_NETWORK_STATE', 'Detect connectivity to avoid pointless retries', 'Yes — only affects the connection notice']
          ]
        }}
      ]},
      { h: '7. Storage and security', blocks: [
        { p: 'Account data is stored on our own server located in China — not on any third-party cloud. Traffic uses HTTPS in production; passwords are PBKDF2 salted hashes; session tokens are random 32-byte strings that expire after 30 days and are revoked immediately on sign-out.' },
        { p: 'No system is perfectly secure. Please do not reuse a password from another service.' }
      ]},
      { h: '8. Your rights', blocks: [
        { p: 'At any time you may:' },
        { ul: [
          'Access / correct: view the signed-in email in the account panel, or email us to correct it',
          'Sign out: one tap in the app wipes the local token immediately',
          'Delete / close your account: email ' + PRIVACY_MAIL + ' from your registered address; we delete the account and all associated data (email, password hash, sessions) within 7 business days',
          'Withdraw consent: simply stop signing in and request deletion'
        ]}
      ]},
      { h: '9. Retention', blocks: [
        { p: 'Account data is kept while your account exists, and is removed from production and backups within 30 days of deletion. Users without an account generate no retained data.' }
      ]},
      { h: '10. Children', blocks: [
        { p: 'This is a general-audience science education app suitable for all ages. We do not knowingly collect personal data from children. Users under 14 should register only with a parent or guardian\'s consent and guidance; guardians may email us to have such an account deleted.' }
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
