/* ============ 天体模型：3D 太阳系（重做版）============
   结构：
   1. 总览视图：太阳 + 八大行星绕日公转，轨道有真实间距感（对数距离），俯角可调成清晰椭圆
   2. 点击任一行星/太阳 → 弹出行星特写（3D 球体，带各自卫星、光环、纹理细节），可旋转缩放
   3. 真实贴图：优先从网络加载 NASA/Solar System Scope 的真实星球纹理贴到球体；
      加载失败或离线时回退到程序绘制的近似纹理（不阻塞、不白屏）
   Canvas 2D 手写 3D 投影（无 WebGL），DPR 高分屏适配。
   ============================================================ */

/* 轨道数据全部取真实值（J2000 历元，JPL 近似根数）：
   au   = 轨道半长轴（天文单位，1 AU = 1.496 亿公里）
   ecc  = 轨道偏心率（决定椭圆有多扁）
   inc  = 轨道倾角（相对黄道，°）
   argp = 近日点幅角 ω（°）；node = 升交点经度 Ω（°）；两者之和 = 近日点经度 ϖ
   dkm  = 赤道直径（km，真实值，用于「真实大小」模式）
   M0   = J2000 时刻的平近点角（°）= 平黄经 L0 − 近日点经度 ϖ
   E    = JPL 精确根数（Standish, 1800–2050）：每世纪长期变化率
          [a,ȧ, e,ė, i,i̇, L,L̇, ϖ,ϖ̇, Ω,Ω̇]，L=平黄经，ϖ=近日点经度，Ω=升交点经度
          有了变化率，行星位置在任何年份都与真实天象一致（不再靠固定周期外推）
   太阳位于椭圆的一个焦点上 —— 所以行星轨道不是以太阳为圆心的正圆。 */
const AU_EDGE = 30.11;          // 海王星半长轴，作为全景视野半径
const PLANETS = [
  { name:'水星', en:'Mercury', au:0.3871, ecc:0.2056, inc:7.005, argp:29.12, node:48.33, size:3.0, dkm:4879, E:[0.38709927,0.00000037,0.20563593,0.00001906,7.00497902,-0.00594749,252.25032350,149472.67411175,77.45779628,0.16047689,48.33076593,-0.12534081], M0:174.79,  period:0.241,  color:'#b8a99a', dia:'4,879 km',  dist:'平均距日 5,790 万公里', fact:'离太阳最近，白天 430℃，夜里 -180℃，一年只要 88 天。', moons:0, moonName:'无卫星', moonFacts:'水星没有卫星——它离太阳太近，引力太强，卫星很难稳定存在。', style:'crater' },
  { name:'金星', en:'Venus',   au:0.7233, ecc:0.0068, inc:3.395, argp:54.88, node:76.68, size:4.6, dkm:12104, E:[0.72333566,0.00000390,0.00677672,-0.00004107,3.39467605,-0.00078890,181.97909950,58517.81538729,131.60246718,0.00268329,76.67984255,-0.27769418], M0:50.42,  period:0.615,  color:'#e8c468', dia:'12,104 km', dist:'平均距日 1.08 亿公里', fact:'最热的行星（465℃），被厚厚的二氧化碳温室气体包着，天空是橙黄色的。', moons:0, moonName:'无卫星', moonFacts:'金星和水星一样没有卫星，是太阳系里仅有的两颗没有卫星的行星。', style:'venus' },
  { name:'地球', en:'Earth',   au:1.0000, ecc:0.0167, inc:0.0, argp:114.21, node:348.74, size:4.8, dkm:12756, E:[1.00000261,0.00000562,0.01671123,-0.00004392,-0.00001531,-0.01294668,100.46457166,35999.37244981,102.93768193,0.32327364,0.00000000,0.00000000], M0:357.52,  period:1,      color:'#4dabf7', dia:'12,756 km', dist:'平均距日 1.50 亿公里', fact:'目前已知唯一有生命的星球，表面 71% 是海洋。', moons:1, moonName:'月球', moonFacts:'月球是地球唯一的天然卫星，潮汐的源头，人类唯一踏足过的地外天体（1969 阿波罗 11 号）。', style:'earth' },
  { name:'火星', en:'Mars',    au:1.5237, ecc:0.0934, inc:1.85, argp:286.5, node:49.56, size:3.8, dkm:6792, E:[1.52371034,0.00001847,0.09339410,0.00007882,1.84969142,-0.00813131,-4.55343205,19140.30268499,-23.94362959,0.44441088,49.55953891,-0.29257343], M0:19.39,  period:1.881,  color:'#ff6b6b', dia:'6,792 km',  dist:'平均距日 2.28 亿公里', fact:'红色的沙漠星球，有太阳系最高的火山：奥林帕斯山，21 公里高。', moons:2, moonName:'火卫一、火卫二', moonFacts:'两颗土豆形的小卫星。火卫一（Phobos）正以每百年约 1.8 米的速度坠向火星，未来会撞上或碎裂成环。', style:'mars' },
  { name:'木星', en:'Jupiter', au:5.2026, ecc:0.0489, inc:1.303, argp:273.87, node:100.46, size:10.0, dkm:142984, E:[5.20288700,-0.00011607,0.04838624,-0.00013253,1.30439695,-0.00183714,34.39644051,3034.74612775,14.72847983,0.21252668,100.47390909,0.20469106], M0:20.07, period:11.86,  color:'#e8a05c', dia:'142,984 km',dist:'平均距日 7.79 亿公里', fact:'行星里的老大，能装下 1300 个地球，大红斑刮了几百年。', moons:95, moonName:'95 颗卫星', moonFacts:'木星有 95 颗已确认卫星。最著名的是伽利略发现的四大卫星：木卫一（活火山）、木卫二（冰下海洋，最可能有地外生命）、木卫三（太阳系最大卫星）、木卫四。', style:'jupiter' },
  { name:'土星', en:'Saturn',  au:9.5549, ecc:0.0565, inc:2.485, argp:339.39, node:113.66, size:8.4, dkm:120536, E:[9.53667594,-0.00125060,0.05386179,-0.00050991,2.48599187,0.00193609,49.95424423,1222.49362201,92.59887831,-0.41897216,113.66242448,-0.28867794], M0:316.89,  period:29.46,  color:'#f0d08c', dia:'120,536 km',dist:'平均距日 14.3 亿公里', fact:'戴着光环——无数冰块和石头组成，平均只有几十米厚。', moons:146, moonName:'146 颗卫星', moonFacts:'土星是卫星最多的行星，已确认 146 颗（2025 年增至 274 颗）。最著名的是土卫六（泰坦）——太阳系唯一有浓密大气的卫星，表面有液态甲烷的湖泊。', style:'saturn' },
  { name:'天王星', en:'Uranus', au:19.2184, ecc:0.0457, inc:0.773, argp:96.999, node:74.02, size:6.2, dkm:51118, E:[19.18916464,-0.00196176,0.04725744,-0.00004397,0.77263783,-0.00242939,313.23810451,428.48202785,170.95427630,0.40805281,74.01692503,0.04240589], M0:140.23, period:84.01,  color:'#74c0fc', dia:'51,118 km', dist:'平均距日 28.7 亿公里', fact:'躺着转的行星，自转轴几乎躺在轨道面上。', moons:28, moonName:'28 颗卫星', moonFacts:'天王星有 28 颗已知卫星，都以莎士比亚和蒲柏作品里的人物命名：天卫三（泰坦妮亚）、天卫四（奥伯龙）、天卫五（米兰达）等。', style:'ice' },
  { name:'海王星', en:'Neptune',au:30.1104, ecc:0.0113, inc:1.77, argp:276.34, node:131.78, size:6.0, dkm:49528, E:[30.06992276,0.00026291,0.00859048,0.00005105,1.77004347,0.00035372,-55.12002969,218.45945325,44.96476227,-0.32241464,131.78422574,-0.00508664], M0:256.76, period:164.8, color:'#5c7cfa', dia:'49,528 km', dist:'平均距日 45.0 亿公里', fact:'离太阳最远，刮着太阳系最快的风：每小时 2100 公里。', moons:16, moonName:'16 颗卫星', moonFacts:'海王星有 16 颗已知卫星。最大的是海卫一（特里同）——太阳系唯一逆行的大卫星，正被海王星潮汐力慢慢拖向坠毁。', style:'neptune' }
];

/* ============ 彗星（真实轨道要素，J2000）============
   a 半长轴(AU)  e 偏心率  inc 轨道倾角  argp 近日点幅角  node 升交点经度  period 公转周期(年)
   彗星轨道比行星扁得多，而且多数是倾斜的——所以它们会和黄道面交叉。 */
const COMETS = [
  { name:'哈雷彗星', en:'1P/HALLEY', short:'HALLEY', a:17.834, e:0.9671, inc:162.26, argp:111.33, node:58.42, period:75.3, M0:66.4, color:'#a9dcff',
    fact:'最著名的周期彗星，平均 76 年回归一次。它的轨道是逆行的大椭圆（倾角 162°），远日点在海王星之外，近日点却跑进金星轨道以内。上一次回归是 1986 年，下一次要等到 2061 年。',
    factEn:'The most famous periodic comet, returning about every 76 years. Its orbit is a huge retrograde ellipse (inclination 162°): aphelion beyond Neptune, perihelion inside Venus’s orbit. Last seen in 1986, it will not be back until 2061.' },
  { name:'恩克彗星', en:'2P/ENCKE', short:'ENCKE', a:2.215, e:0.8483, inc:11.78, argp:186.54, node:334.6, period:3.3, M0:283.0, color:'#a9dcff',
    fact:'回归最快的彗星，每 3.3 年绕太阳一圈。它是金牛座流星雨的母体——每年 10 月底到 11 月初，地球穿过它留下的尘埃带，就下起流星雨。',
    factEn:'The fastest-returning comet, circling the Sun every 3.3 years. It is the parent of the Taurid meteor shower — every late October and early November, Earth crosses its dust trail and the sky lights up.' },
  { name:'67P 彗星', en:'67P/CHURYUMOV-GERASIMENKO', short:'67P', a:3.463, e:0.6410, inc:7.04, argp:12.80, node:50.15, period:6.45, M0:221.2, color:'#a9dcff',
    fact:'罗塞塔号（Rosetta）2014 年伴飞的彗星，人类第一次把探测器送上彗核、第一次在彗星上着陆（菲莱着陆器）。它的形状像一只橡皮鸭，是两块天体缓慢粘合而成。',
    factEn:'The comet ESA’s Rosetta escorted from 2014 — the first mission to orbit a comet nucleus and the first to land on one (the Philae lander). Its rubber-duck shape comes from two bodies that slowly merged.' },
  { name:'维尔特二号', en:'81P/WILD 2', short:'WILD 2', a:3.452, e:0.5374, inc:3.24, argp:41.80, node:136.11, period:6.41, M0:150.8, color:'#a9dcff',
    fact:'星尘号（Stardust）2004 年穿越它的彗发，把彗星尘埃装进气凝胶带回地球——那是人类第一次拿到彗星物质样本，里面含有氨基酸。',
    factEn:'NASA’s Stardust flew through its coma in 2004 and brought comet dust back to Earth in aerogel — the first comet samples ever returned, and they contained amino acids.' }
];

/* ============ 旅行者 1 / 2 号（离开太阳系的真实轨迹）============
   pts = 关键点三维坐标（AU），用真实行星引力弹弓的顺序串起来；
   dist = 2026 年 10 月距太阳的距离（AU）。 */
const VOYAGERS = [
  { name:'旅行者1号', en:'VOYAGER 1', dist:168, rgb:'150,225,190',
    pts: [[1.0,0,0],[3.2,0.10,1.4],[5.2,0.20,2.9],[7.4,0.35,4.4],[9.6,0.60,5.6],
          [12.7,6.2,7.5],[20.6,10.1,12.2],[35.6,17.4,21.2],[63.4,31.0,37.6],[133,65,79]] },
  { name:'旅行者2号', en:'VOYAGER 2', dist:139, rgb:'200,180,255',
    pts: [[1.0,0,0],[3.4,-0.05,-1.6],[5.2,-0.10,-3.2],[7.2,-0.20,-3.8],[9.4,-0.40,-4.2],
          [19.2,-1.2,-8.6],[30.1,-2.0,-13.6],[39,-5,-18],[56,-20,-27],[74,-42,-38],[100,-74,-60]] }
];

/* 轨道距离的两种画法：
   real    = 模拟（严格线性，1 AU 一格）。内四颗行星会紧紧挤在太阳附近——这是真实情况；
            双指放大 / 长按行星会自动变焦到合适倍率。
   compact = 紧凑视图（按 √ 压缩），内外行星都能看清，但间距比例不是严格真实的。 */
let solarScaleMode = 'real';       // 距离：real = 1 AU 一格 / compact = √ 压缩
let pendingSolarFs = false;        // 从全屏的星球详情返回总览时，恢复全屏状态
let solarCleanup    = null;        // 上一次太阳系画布的事件清理函数（反复进出不累积监听）
let solarSizeMode  = 'true';      // 球体：true = 按真实直径比例 / show = 统一放大便于观看
let solarDayRate   = 0;          // 时间流速：每秒前进多少个地球日（0 = 实时，锁到系统当前时刻）
function mapR(auR) {
  const t = auR / AU_EDGE;
  return solarScaleMode === 'real' ? t : Math.pow(t, 0.52);
}

// ============ 行星图文资料（NASA 精选图 + 详细数据，图文相配）============
// 每个行星：stats 数据速览（多字段），gallery 精选图列表（图 URL + 图题 + 图注），
// moons 卫星专题（重点行星做详）。图片来源：NASA 公开图片库（images-assets.nasa.gov，公有领域）。
const PLANET_GALLERY = {
  '水星': {
    hero: { img:'https://images-assets.nasa.gov/image/PIA11245/PIA11245~orig.jpg', title:'水星全貌', desc:'信使号拍下的水星整颗星球，满是陨石坑，像极了月球。' },
    intro: '水星是离太阳最近、也是最小、跑得最快的行星。没有大气保护，昼夜温差高达 600℃，是太阳系里环境最极端的地方之一。',
    stats: [
      ['直径', '4,879 km'], ['质量', '地球的 5.5%'], ['公转周期', '88 天'],
      ['自转周期', '58.6 天'], ['表面温度', '-180 ~ 430℃'], ['大气', '几乎没有'],
      ['重力', '地球的 38%'], ['卫星', '0 颗']
    ],
    facts: [
      '水星的一天（一昼夜）比它的一年还长——自转 58.6 天，公转才 88 天。',
      '水星虽然离太阳最近，却不是最热的行星，金星才是（温室效应太强）。',
      '水星有个巨大的内核，占体积的 60% 以上，可能是早期被撞掉了外壳。'
    ],
    gallery: [
      { img:'https://images-assets.nasa.gov/image/PIA11245/PIA11245~orig.jpg', title:'信使号首拍水星', desc:'NASA「信使号」（MESSENGER）探测器 2008 年飞掠水星时拍下的首张特写，第一次让人类看清这颗被太阳烤灼的星球表面满是陨石坑，像极了月球。' },
      { img:'https://images-assets.nasa.gov/image/PIA16853/PIA16853~orig.jpg', title:'水星彩色地貌', desc:'经过色彩增强处理的水星表面，蓝色代表较年轻的低反照率物质，橙色是火山平原，暴露出这颗小行星复杂的地质历史。' }
    ]
  },
  '金星': {
    hero: { img:'https://images-assets.nasa.gov/image/PIA00104/PIA00104~orig.jpg', title:'金星全貌', desc:'被厚厚云层包裹的金星，橙黄色的浓密大气遮住了它的真面目。' },
    intro: '金星是地球的「恶魔双胞胎」——大小、质量都相近，却被失控的温室效应变成了 465℃ 的炼狱。它是太阳系最热的行星，也是唯一「太阳从西边升起」的行星。',
    stats: [
      ['直径', '12,104 km'], ['质量', '地球的 81.5%'], ['公转周期', '225 天'],
      ['自转周期', '243 天（逆向）'], ['表面温度', '约 465℃'], ['大气', '96.5% 二氧化碳'],
      ['重力', '地球的 90%'], ['卫星', '0 颗']
    ],
    facts: [
      '金星自转方向和其他行星相反（逆向自转），所以太阳从西边升起。',
      '金星表面大气压是地球的 92 倍，相当于海底 900 米深处的压力。',
      '金星的硫酸云会下「酸雨」，但雨滴还没落地就被高温蒸发了。'
    ],
    gallery: [
      { img:'https://images-assets.nasa.gov/image/PIA00256/PIA00256~orig.jpg', title:'麦哲伦号雷达成像', desc:'金星被厚云层遮住，无法直接拍照，NASA「麦哲伦号」用雷达穿透云层，还原出这颗星球灼热的表面——到处是火山和熔岩平原。' },
      { img:'https://images-assets.nasa.gov/image/PIA00072/PIA00072~orig.jpg', title:'金星云层真容', desc:'紫外波段下的金星云层，呈现神秘的 V 字漩涡。这层硫酸云让金星成为太阳系最热的行星（比水星还热）。' }
    ]
  },
  '地球': {
    hero: { img:'https://images-assets.nasa.gov/image/PIA18033/PIA18033~orig.jpg', title:'蓝色弹珠', desc:'从太空看地球——一颗蓝色的星球，表面 71% 是海洋。' },
    intro: '我们的家园，太阳系唯一已知存在生命的星球。液态水、适宜的大气和磁场，让这颗蓝色行星在宇宙中显得格外珍贵。',
    stats: [
      ['直径', '12,756 km'], ['质量', '5.97×10²⁴ kg'], ['公转周期', '365.25 天'],
      ['自转周期', '23 小时 56 分'], ['表面温度', '平均 15℃'], ['大气', '78% 氮 + 21% 氧'],
      ['重力', '9.8 m/s²'], ['卫星', '1 颗（月球）']
    ],
    facts: [
      '地球表面 71% 被海洋覆盖，从太空看就是一颗「蓝色弹珠」。',
      '地球是太阳系密度最大的行星，因为有一个巨大的铁镍内核。',
      '地球磁场像一顶保护伞，挡住了致命的太阳风和宇宙射线，是生命存续的关键。'
    ],
    gallery: [
      { img:'https://images-assets.nasa.gov/image/PIA18033/PIA18033~orig.jpg', title:'蓝色弹珠', desc:'2012 年「苏奥米」卫星拍下的地球全景，非洲大陆和阿拉伯半岛清晰可见。这是目前最经典的一张地球照片，我们唯一已知有生命的家园。' }
    ]
  },
  '火星': {
    hero: { img:'https://images-assets.nasa.gov/image/PIA00407/PIA00407~orig.jpg', title:'火星全貌', desc:'哈勃望远镜拍下的火星，红色的地表和白色极冠清晰可见。' },
    intro: '红色的火星是地球最近的行星邻居，也是人类探测最多、最可能成为「第二家园」的星球。证据表明它曾经温暖湿润，有河流和湖泊，现在却在寻找火星生命的线索。',
    stats: [
      ['直径', '6,792 km'], ['质量', '地球的 10.7%'], ['公转周期', '687 天'],
      ['自转周期', '24 小时 37 分'], ['表面温度', '平均 -63℃'], ['大气', '95% 二氧化碳（稀薄）'],
      ['重力', '地球的 38%'], ['卫星', '2 颗（火卫一、火卫二）']
    ],
    facts: [
      '火星的红色来自表面岩石里的氧化铁——说白了就是「铁锈」，所以叫红色星球。',
      '火星有太阳系最大的尘暴，一场沙尘暴能席卷整个星球，持续数月。',
      '火星的「一天」和地球几乎一样长（24 小时 37 分），这是它适合人类定居的原因之一。'
    ],
    gallery: [
      { img:'https://images-assets.nasa.gov/image/PIA23240/PIA23240~orig.jpg', title:'好奇号自拍', desc:'NASA「好奇号」火星车在盖尔陨石坑的自拍。它从 2012 年登陆至今一直在火星上钻探、化验，寻找古代生命留下的痕迹。' },
      { img:'https://images-assets.nasa.gov/image/PIA18702/PIA18702~orig.jpg', title:'奥林帕斯火山', desc:'太阳系最高的火山——奥林帕斯山，高约 21 公里，是珠穆朗玛峰的两倍半。因为火星重力小、地壳几乎不动，火山能一直堆这么高。' },
      { img:'https://images-assets.nasa.gov/image/PIA21227/PIA21227~orig.jpg', title:'火星红色地表', desc:'火星之所以是红色，是因为表面岩石富含氧化铁（铁锈）。照片里的沙丘和岩层，记录着数十亿年前火星曾有河流与湖泊的历史。' }
    ],
    moons: {
      title:'火卫一 & 火卫二（Phobos & Deimos）',
      desc:'火星的两颗卫星都很小、呈土豆形，被认为是俘获的小行星。火卫一正以每百年约 1.8 米的速度坠向火星，未来会撞上火星或碎裂成环。',
      img:'https://images-assets.nasa.gov/image/PIA04727/PIA04727~orig.jpg',
      imgTitle:'火卫一（Phobos）',
      imgDesc:'火星侦察轨道器拍下的火卫一，直径仅约 22 公里，表面有醒目的「斯蒂克尼陨石坑」。'
    }
  },
  '木星': {
    hero: { img:'https://images-assets.nasa.gov/image/PIA00343/PIA00343~orig.jpg', title:'木星全貌', desc:'旅行者号拍下的木星整颗星球，明暗相间的彩色云带与巨大的大红斑完整可见。' },
    intro: '木星是太阳系的「巨无霸」，质量是其他所有行星总和的 2.5 倍，能装下 1300 个地球。它没有固体表面，整个是一团翻滚的气体，大红斑风暴已经刮了几百年。',
    stats: [
      ['直径', '142,984 km'], ['质量', '地球的 318 倍'], ['公转周期', '11.9 年'],
      ['自转周期', '9 小时 56 分（最快）'], ['表面温度', '云顶约 -145℃'], ['大气', '90% 氢 + 10% 氦'],
      ['重力', '地球的 2.5 倍'], ['卫星', '95 颗']
    ],
    facts: [
      '木星自转一圈只要不到 10 小时，是太阳系转得最快的行星，所以它明显「扁」了。',
      '木星是地球的「守护神」——它巨大的引力吸走了大量撞向地球的小行星和彗星。',
      '如果木星再大 80 倍，它就会点燃核聚变，变成一颗恒星（太阳系就有两个太阳了）。'
    ],
    gallery: [
      { img:'https://images-assets.nasa.gov/image/PIA21972/PIA21972~orig.jpg', title:'木星蓝色云层', desc:'朱诺号拍下的木星南极附近云层，旋转的云带和风暴像一幅油画。木星没有固体表面，整个星球都是翻滚的气体。' },
      { img:'https://images-assets.nasa.gov/image/PIA21395/PIA21395~orig.jpg', title:'大红斑', desc:'太阳系最著名的风暴——大红斑，一场刮了至少 350 年的巨型气旋，大到能装下整个地球。朱诺号近距离拍下了它的真容。' },
      { img:'https://images-assets.nasa.gov/image/PIA21772/PIA21772~orig.jpg', title:'大红斑特写', desc:'大红斑边缘的云涡细节，风速高达每小时 430 公里。图中颜色经过增强，显示出风暴内部复杂的环流结构。' }
    ],
    moons: {
      title:'伽利略四大卫星',
      desc:'木星 95 颗卫星中最著名的四颗，1610 年由伽利略首次发现，动摇了「地球是宇宙中心」的旧观念。',
      img:'https://images-assets.nasa.gov/image/PIA01478/PIA01478~orig.jpg',
      imgTitle:'木卫二（Europa）冰下海洋',
      imgDesc:'木卫二表面覆盖冰层，冰层下藏着液态海洋，水量可能是地球的两倍——被认为是太阳系最可能存在地外生命的地方。'
    }
  },
  '土星': {
    hero: { img:'https://images-assets.nasa.gov/image/PIA01364/PIA01364~orig.jpg', title:'土星全貌', desc:'旅行者 2 号拍下的土星整颗星球，淡黄色的球体被耀眼的光环环绕。' },
    intro: '土星是太阳系最美丽的行星，戴着耀眼的光环。它是卫星最多的行星，也是密度最低的行星——如果能找到足够大的水池，土星会浮起来。',
    stats: [
      ['直径', '120,536 km'], ['质量', '地球的 95 倍'], ['公转周期', '29.5 年'],
      ['自转周期', '10 小时 42 分'], ['表面温度', '云顶约 -178℃'], ['大气', '96% 氢'],
      ['重力', '地球的 1.07 倍'], ['卫星', '146 颗（最多）']
    ],
    facts: [
      '土星密度比水还小（约 0.69 g/cm³），理论上放进水池会浮起来。',
      '土星环虽然直径几十万公里，平均厚度却只有几十米，薄如一张纸。',
      '土星北极有个神秘的「六边形风暴」，边长比地球直径还大，成因至今未完全解开。'
    ],
    gallery: [
      { img:'https://images-assets.nasa.gov/image/PIA18274/PIA18274~orig.jpg', title:'土星环与极地漩涡', desc:'卡西尼号拍下的土星，光环像刀片般锐利，北极的六边形风暴清晰可见。土星环其实由无数冰块和碎石组成，平均厚度只有几十米。' },
      { img:'https://images-assets.nasa.gov/image/PIA23169/PIA23169~orig.jpg', title:'F 环的迷你喷流', desc:'土星最外侧的 F 环里，卡西尼号拍到了「迷你喷流」——小卫星在环里穿行时搅起的雪崩，显示出环是动态变化的活系统。' },
      { img:'https://images-assets.nasa.gov/image/PIA23170/PIA23170~orig.jpg', title:'土星红外光谱图', desc:'红外波段下，土星环的温度和成分一目了然。不同颜色代表环的不同区域，揭示环由近乎纯净的水冰组成。' }
    ],
    moons: {
      title:'土卫六（泰坦 Titan）',
      desc:'太阳系唯一有浓密大气的卫星，比水星还大。表面有液态甲烷的湖泊和河流，大气与早期地球相似，被科学家称为「时间胶囊」。',
      img:'https://images-assets.nasa.gov/image/PIA16177/PIA16177~orig.jpg',
      imgTitle:'土卫六与它的橙色大气',
      imgDesc:'卡西尼号拍下的土卫六，被橙色浓雾包裹。2017 年卡西尼号最后使命就是冲入土星大气，为人类留下了海量珍贵数据。'
    }
  },
  '天王星': {
    hero: { img:'https://images-assets.nasa.gov/image/PIA18182/PIA18182~orig.jpg', title:'天王星全貌', desc:'旅行者 2 号拍下的天王星，淡蓝绿色的冰巨星，几乎无特征。' },
    intro: '天王星是一颗「躺着转」的冰巨星，自转轴几乎横躺在轨道上，像个滚动前进的球。它是太阳系最冷的行星，也是第一颗用望远镜发现的行星。',
    stats: [
      ['直径', '51,118 km'], ['质量', '地球的 14.5 倍'], ['公转周期', '84 年'],
      ['自转周期', '17 小时 14 分'], ['表面温度', '约 -224℃（最冷）'], ['大气', '氢 + 氦 + 甲烷'],
      ['重力', '地球的 89%'], ['卫星', '28 颗']
    ],
    facts: [
      '天王星的自转轴倾斜了 98 度，等于「躺着打滚」，它的南北极轮流对着太阳。',
      '天王星是太阳系最冷的行星（比海王星还冷），表面低至 -224℃。',
      '天王星的卫星都以莎士比亚和蒲柏作品中的人物命名，文艺范十足。'
    ],
    gallery: [
      { img:'https://images-assets.nasa.gov/image/PIA18182/PIA18182~orig.jpg', title:'旅行者 2 号看天王星', desc:'1986 年旅行者 2 号唯一一次飞掠天王星，拍下这颗几乎无特征的冰巨星。它「躺着转」——自转轴倾斜了 98 度，像个滚动的球。' },
      { img:'https://images-assets.nasa.gov/image/PIA17306/PIA17306~orig.jpg', title:'韦伯望远镜新视角', desc:'詹姆斯·韦伯望远镜用红外光拍下的天王星，光环和极冠清晰可见。这是人类第一次如此清楚地看到天王星的环系统。' }
    ]
  },
  '海王星': {
    hero: { img:'https://images-assets.nasa.gov/image/PIA01492/PIA01492~orig.jpg', title:'海王星全貌', desc:'旅行者 2 号拍下的海王星，深邃的蓝色冰巨星。' },
    intro: '海王星是太阳系最远的行星，深蓝色的冰巨星，也是唯一靠数学计算「算出来」而非直接观测发现的行星。它刮着太阳系最快的风。',
    stats: [
      ['直径', '49,528 km'], ['质量', '地球的 17 倍'], ['公转周期', '165 年'],
      ['自转周期', '16 小时 6 分'], ['表面温度', '约 -214℃'], ['大气', '氢 + 氦 + 甲烷'],
      ['重力', '地球的 1.14 倍'], ['卫星', '16 颗']
    ],
    facts: [
      '海王星是「算出来的行星」——天文学家发现天王星轨道异常，用数学预言了它的位置，然后才用望远镜找到。',
      '海王星的风速高达每小时 2100 公里，是太阳系最快的风，比地球上最强的台风快好几倍。',
      '海王星是太阳系最冷的行星之一，但因为内部有热源，温度反而比天王星略高。'
    ],
    gallery: [
      { img:'https://images-assets.nasa.gov/image/PIA01492/PIA01492~orig.jpg', title:'旅行者 2 号看海王星', desc:'1989 年旅行者 2 号飞掠海王星，拍下这颗深蓝色的冰巨星。它刮着太阳系最快的风，时速高达 2100 公里。' },
      { img:'https://images-assets.nasa.gov/image/PIA23862/PIA23862~orig.jpg', title:'海卫一（特里同）', desc:'海王星最大的卫星，也是太阳系唯一逆行的大卫星——它绕海王星转的方向与海王星自转相反，正被潮汐力慢慢拖向坠毁。' }
    ]
  }
};

// 太阳的图文资料
const SUN_GALLERY = {
  hero: { img:'https://images-assets.nasa.gov/image/GSFC_20171208_Archive_e001245/GSFC_20171208_Archive_e001245~orig.jpg', title:'太阳全貌', desc:'太阳动力学天文台拍下的太阳，日冕环和耀斑清晰可见。' },
  intro: '太阳是一颗中年黄矮星，占太阳系总质量的 99.86%，靠核心的核聚变发光发热。它已经燃烧了 46 亿年，还能再烧约 50 亿年。',
  stats: [
    ['直径', '139 万公里'], ['质量', '地球的 33 万倍'], ['表面温度', '约 5,500℃'],
    ['核心温度', '1,500 万℃'], ['年龄', '约 46 亿年'], ['类型', '黄矮星'],
    ['占比', '太阳系质量的 99.86%']
  ],
  facts: [
    '太阳每秒把约 400 万吨物质转化为能量，相当于每秒爆炸数十亿颗氢弹。',
    '你现在看到的阳光，其实是太阳 8 分 20 秒之前发出的。',
    '太阳核心的光要花数万年才能「挤」到表面，再飞 8 分钟到达地球。'
  ],
  gallery: [
    { img:'https://images-assets.nasa.gov/image/GSFC_20171208_Archive_e001245/GSFC_20171208_Archive_e001245~orig.jpg', title:'太阳动力学天文台', desc:'NASA「太阳动力学天文台」（SDO）拍下的太阳，紫外波段下能看到日冕环和耀斑爆发。太阳每秒把 400 万吨物质转化为能量。' },
    { img:'https://images-assets.nasa.gov/image/PIA03149/PIA03149~orig.jpg', title:'太阳耀斑爆发', desc:'太阳表面剧烈的耀斑喷发，一次耀斑释放的能量相当于数十亿颗氢弹。这些爆发会形成太阳风，影响地球的通讯和电网。' }
  ]
};

const SUN = {
  name:'太阳', en:'Sun', size:14, color:'#ffc23d',
  dia:'139 万公里', dist:'太阳系的中心', moons:0,
  fact:'占太阳系质量 99.86%，靠核聚变发光发热，每秒把 400 万吨物质变成能量，已烧 46 亿年。'
};

let solarAnimId = null;
let solarMode = 'overview';  // 'overview' | 'planet'
let currentSolarBody = null; // 当前选中的天体（太阳/行星名）

function openSolarView(selectedName) {
  currentLevel = 'solar';
  currentMode = 'solar';
  if (selectedName) currentSolarBody = selectedName;
  const zv = document.getElementById('zoom-view');
  zv.classList.add('active');
  document.getElementById('welcome').style.display = 'none';
  destroyMoleculeScene();
  document.getElementById('element-bar').classList.add('solar-mode');
  const bbS = document.getElementById('btn-solar');
  if (bbS) bbS.classList.add('active');
  const bbE = document.getElementById('btn-element');
  if (bbE) bbE.classList.remove('active');
  const bbM = document.getElementById('btn-molecules');
  if (bbM) bbM.classList.remove('active');

  buildSolarList(selectedName);
  startSolarCanvas(selectedName || null);

  if (!window.__applying && typeof reportState === 'function') {
    reportState({ level: 'solar', planet: selectedName || '' });
  }
}

/* 模拟时钟 = 「此刻的真实时刻」+「快进累计的天数」。
   锚在 Date.now() 上，所以时间档 ×0（实时）时严格等于系统当前时刻，
   不会因为累加误差、切后台、卡顿而漂移。
   放在模块级：侧栏时间线（闭包外）也要读写同一套时钟。 */
const J2000_JD = 2451545.0;
const nowDay = () => Date.now() / 86400000 + 2440587.5 - J2000_JD;
let simExtra = 0;                    // 相对真实时刻多走了多少天（时间线拖出来的偏移）
let simDay = nowDay();

/* ============ 太阳系侧栏：时间线 ============
   竖直轴：顶端 = 未来 +10 年，底端 = 过去 −10 年，中间 = 现在。
   映射用平方曲线：越靠近「现在」，每一像素对应的时间越短，方便细调最近几天。 */
const TL_RANGE = 3650;             // ±10 年（天）
function tlYToDays(y) {
  const p = (0.5 - y) * 2;         // 上正下负
  const s = p < 0 ? -1 : 1;
  return s * Math.pow(Math.abs(p), 2) * TL_RANGE;
}
function tlDaysToY(d) {
  const p = Math.max(-1, Math.min(1, d / TL_RANGE));
  const s = p < 0 ? -1 : 1;
  return 0.5 - s * Math.pow(Math.abs(p), 0.5) * 0.5;
}
function tlText(d) {
  if (Math.abs(d) < 0.5) return t('现在', 'Now');
  const ad = Math.abs(d), sign = d > 0 ? '+' : '−';
  if (ad < 1) return sign + Math.round(ad * 24) + t(' 小时', ' h');
  if (ad < 60) return sign + Math.round(ad) + t(' 天', ' d');
  if (ad < 730) return sign + (ad / 30.44).toFixed(1) + t(' 个月', ' mo');
  return sign + (ad / 365.25).toFixed(2) + t(' 年', ' yr');
}
function tlSync() {
  const knob = document.getElementById('tl-knob');
  if (!knob) return;
  knob.style.top = (tlDaysToY(simExtra) * 100).toFixed(2) + '%';
  const off = document.getElementById('tl-off');
  if (off) off.textContent = tlText(simExtra);
}
function tlSetDays(d) {
  simExtra = d;
  simDay = nowDay() + simExtra;
  solarDayRate = 0;                // 拖时间线 = 退出快进，停在这个时刻
  tlSync();
  if (window.__solarRefreshChips) window.__solarRefreshChips();
}
function bindTimeline() {
  const track = document.getElementById('tl-track');
  if (!track) return;
  let dragging = false;
  const apply = (clientY) => {
    const r = track.getBoundingClientRect();
    if (r.height < 20) return;
    const y = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
    tlSetDays(tlYToDays(y));
  };
  track.addEventListener('pointerdown', e => {
    dragging = true;
    try { track.setPointerCapture(e.pointerId); } catch (_) {}
    apply(e.clientY);
    e.preventDefault();
  });
  track.addEventListener('pointermove', e => {
    if (!dragging) return;
    apply(e.clientY);
    e.preventDefault();
  });
  track.addEventListener('pointerup', () => { dragging = false; });
  track.addEventListener('pointercancel', () => { dragging = false; });
  const nb = document.getElementById('tl-now');
  if (nb) nb.addEventListener('click', () => tlSetDays(0));
  tlSync();
}

// 右侧栏：太阳系 → 时间线（替代原来的星球名列表）
function buildSolarList(selectedName) {
  const bar = document.getElementById('periodic-table');
  bar.innerHTML = `
    <div class="tl-wrap">
      <div class="tl-cap">${t('时间线', 'TIMELINE')}</div>
      <div class="tl-off" id="tl-off">${t('现在', 'Now')}</div>
      <div class="tl-track" id="tl-track">
        <div class="tl-axis"></div>
        <span class="tl-tick tl-top">+10${t('年', 'y')}</span>
        <span class="tl-tick tl-bot">−10${t('年', 'y')}</span>
        <div class="tl-knob" id="tl-knob"></div>
      </div>
      <div class="tl-now" id="tl-now">⟲ ${t('回到现在', 'Now')}</div>
    </div>`;
  bindTimeline();
}

/* ================= 真实贴图球体渲染核心（模块级，视图重建时缓存复用）================= */
let _solarTexRedraw = null;      // 由 startSolarCanvas 注入：贴图异步就绪后触发重绘
const _solarTexStore = {};       // key -> { ready, w, h, px:Uint32Array, failed }

function solarTex(key) {
  const st = _solarTexStore[key];
  if (st) return st.ready ? st : null;
  const src = (typeof SOLAR_TEXTURES !== 'undefined' && SOLAR_TEXTURES) ? SOLAR_TEXTURES[key] : null;
  if (!src) { _solarTexStore[key] = { ready: false, failed: true }; return null; }
  _solarTexStore[key] = { ready: false };
  const img = new Image();
  img.onload = function () {
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, c.width, c.height);
      _solarTexStore[key] = { ready: true, w: c.width, h: c.height, px: new Uint32Array(data.data.buffer) };
    } catch (e) {
      _solarTexStore[key] = { ready: false, failed: true };
    }
    if (_solarTexRedraw) _solarTexRedraw();
  };
  img.onerror = function () { _solarTexStore[key] = { ready: false, failed: true }; };
  img.src = src;
  return null;
}

/* 逐像素把等距圆柱贴图映射到球面，按太阳方向做朗伯光照 + 大气边缘辉光 + 夜面灯光。
   结果离屏缓存（LRU），按 半径 / 光照方向 / 轴倾角 / 自转角 分桶，避免每帧重算。 */
const _sprCache = new Map();
const _SPR_MAX = 36;
/* 交互中（拖动 / 双指缩放）临时降一半分辨率：大球的逐像素球面重算很贵，
   手停下来 180ms 后自动回到高清。 */
let _sprLowQ = false;

function sphereSprite(o) {
  const Rfull = o.R;
  const R = (_sprLowQ && Rfull >= 56) ? Math.max(14, Math.round(Rfull * 0.5)) : Rfull;
  const key = o.tex + '|' + R + '|' + ((o.lx * 28) | 0) + ',' + ((o.ly * 28) | 0) + ',' + ((o.lz * 28) | 0)
    + '|' + ((o.tilt * 14) | 0) + '|' + ((o.spin * 30) | 0) + '|' + (o.night ? 'n' : '')
    + '|' + (o.bright || 1) + '|' + (o.atmo ? o.atmo.join('_') : '-') + (o.limb ? '|L' : '');
  const hit = _sprCache.get(key);
  if (hit) { _sprCache.delete(key); _sprCache.set(key, hit); return hit; }

  const d = R * 2;
  const cv = document.createElement('canvas');
  cv.width = d; cv.height = d;
  const g = cv.getContext('2d');
  const T = solarTex(o.tex);

  if (!T) {   // 贴图还没就绪：先画一颗同色球，避免闪空白
    const gg = g.createRadialGradient(R * 0.72, R * 0.7, R * 0.06, R, R, R);
    gg.addColorStop(0, o.fallback || '#8d8d8d');
    gg.addColorStop(1, '#0a0d14');
    g.fillStyle = gg; g.beginPath(); g.arc(R, R, R, 0, 6.2831853); g.fill();
    _sprCache.set(key, cv);
    if (_sprCache.size > _SPR_MAX) _sprCache.delete(_sprCache.keys().next().value);
    return cv;
  }

  const id = g.createImageData(d, d);
  const out = new Uint32Array(id.data.buffer);
  const tw = T.w, th = T.h, tp = T.px;
  const R2 = R * R, invR = 1 / R;
  const cosT = Math.cos(o.tilt || 0), sinT = Math.sin(o.tilt || 0);
  const spin = o.spin || 0;
  const lx = o.lx, ly = o.ly, lz = o.lz;
  const bright = o.bright || 1;
  const NT = o.night ? solarTex(o.night) : null;
  const atmo = o.atmo || null;
  const bilinear = R >= 34;
  const TAU = 6.283185307179586;

  for (let py = 0; py < d; py++) {
    const y = py - R + 0.5;
    const yy = y * y;
    const row = py * d;
    for (let px = 0; px < d; px++) {
      const x = px - R + 0.5;
      const d2 = x * x + yy;
      if (d2 >= R2) continue;
      const nz = Math.sqrt(1 - d2 / R2);
      const nx = x * invR, ny = -y * invR;
      // 自转轴在屏幕平面内倾斜
      const nxt = nx * cosT - ny * sinT;
      const nyt = nx * sinT + ny * cosT;
      let s = nyt; if (s > 1) s = 1; else if (s < -1) s = -1;
      const lat = Math.asin(s);
      const lon = Math.atan2(nxt, nz);
      let u = lon / TAU + spin; u -= Math.floor(u);
      const v = 0.5 - lat / Math.PI;

      let cr, cg, cb;
      if (bilinear) {
        const fx = u * tw - 0.5, fy = v * th - 0.5;
        let x0 = Math.floor(fx), y0 = Math.floor(fy);
        const ax = fx - x0, ay = fy - y0, bx2 = 1 - ax, by2 = 1 - ay;
        let x1 = x0 + 1, y1 = y0 + 1;
        x0 = ((x0 % tw) + tw) % tw; x1 = ((x1 % tw) + tw) % tw;
        if (y0 < 0) y0 = 0; else if (y0 > th - 1) y0 = th - 1;
        if (y1 < 0) y1 = 0; else if (y1 > th - 1) y1 = th - 1;
        const c00 = tp[y0 * tw + x0], c10 = tp[y0 * tw + x1];
        const c01 = tp[y1 * tw + x0], c11 = tp[y1 * tw + x1];
        const w00 = bx2 * by2, w10 = ax * by2, w01 = bx2 * ay, w11 = ax * ay;
        cr = (c00 & 255) * w00 + (c10 & 255) * w10 + (c01 & 255) * w01 + (c11 & 255) * w11;
        cg = ((c00 >> 8) & 255) * w00 + ((c10 >> 8) & 255) * w10 + ((c01 >> 8) & 255) * w01 + ((c11 >> 8) & 255) * w11;
        cb = ((c00 >> 16) & 255) * w00 + ((c10 >> 16) & 255) * w10 + ((c01 >> 16) & 255) * w01 + ((c11 >> 16) & 255) * w11;
      } else {
        let tx = (u * tw) | 0; if (tx >= tw) tx = tw - 1; else if (tx < 0) tx = 0;
        let ty = (v * th) | 0; if (ty >= th) ty = th - 1; else if (ty < 0) ty = 0;
        const c = tp[ty * tw + tx];
        cr = c & 255; cg = (c >> 8) & 255; cb = (c >> 16) & 255;
      }

      // 光照：亮面朝太阳，夜面压到近黑（留一点地照）
      const lam = nx * lx + ny * ly + nz * lz;
      const lamq = lam > -0.07 ? (lam + 0.07) / 1.07 : 0;   // 晨昏线稍作柔化
      let sh = 0.16 + 0.85 * lamq;   // 夜面留一点「地照」，不然背面行星是个纯黑饼
      // 太阳：自发光球体的临边昏暗（越靠球缘越暗）——放大后才看得出的细节
      if (o.limb) sh *= 0.34 + 0.66 * Math.pow(nz, 0.80);

      let rr = cr * sh * bright, gg = cg * sh * bright, bb = cb * sh * bright;

      // 地球夜面城市灯光
      if (NT && lam < 0.14) {
        let k = (0.14 - lam) / 0.3; if (k > 1) k = 1;
        let nx2 = (u * NT.w) | 0; if (nx2 >= NT.w) nx2 = NT.w - 1; else if (nx2 < 0) nx2 = 0;
        let ny2 = (v * NT.h) | 0; if (ny2 >= NT.h) ny2 = NT.h - 1; else if (ny2 < 0) ny2 = 0;
        const nc = NT.px[ny2 * NT.w + nx2];
        rr += (nc & 255) * k * 0.95;
        gg += ((nc >> 8) & 255) * k * 0.95;
        bb += ((nc >> 16) & 255) * k * 0.95;
      }

      // 大气边缘辉光（只在向阳一侧的球缘）
      if (atmo) {
        const rim = Math.pow(1 - nz, 3.0) * (lam > 0.02 ? Math.min(1, lam * 1.7) : 0) * 1.25;
        rr += atmo[0] * rim; gg += atmo[1] * rim; bb += atmo[2] * rim;
      }

      let a = (R2 - d2) / (R * 2);          // ≈ 到球缘的像素距离，用来给边缘抗锯齿
      if (a > 1) a = 1; else if (a < 0.02) continue;
      if (rr > 255) rr = 255; if (gg > 255) gg = 255; if (bb > 255) bb = 255;
      out[row + px] = (((a * 255) | 0) << 24) | ((bb | 0) << 16) | ((gg | 0) << 8) | (rr | 0);
    }
  }
  g.putImageData(id, 0, 0);
  _sprCache.set(key, cv);
  if (_sprCache.size > _SPR_MAX) _sprCache.delete(_sprCache.keys().next().value);
  return cv;
}

// 土星环：从环贴图里按半径取色，逐层画同心椭圆带（真实环缝、卡西尼缝都在贴图里）
const _ringBands = {};
function ringBands(texKey, n) {
  if (_ringBands[texKey]) return _ringBands[texKey];
  const T = solarTex(texKey);
  if (!T) return null;
  const arr = [];
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const tx = Math.min(T.w - 1, (u * T.w) | 0);
    const ty = (T.h * 0.5) | 0;
    const c = T.px[ty * T.w + tx];
    arr.push([c & 255, (c >> 8) & 255, (c >> 16) & 255, ((c >>> 24) & 255) / 255]);
  }
  _ringBands[texKey] = arr;
  return arr;
}

function startSolarCanvas(selectedName) {
  if (solarAnimId) { cancelAnimationFrame(solarAnimId); solarAnimId = null; }
  if (solarCleanup) { try { solarCleanup(); } catch (_) {} solarCleanup = null; }
  const zv = document.getElementById('zoom-view');
  zv.innerHTML = `
    <div class="zoom-top">
      <div class="back-btn" onclick="goBack()">‹</div>
      <div class="zoom-title">
        <div class="t1">${t('太阳系 · Solar System','Solar System')}</div>
        <div class="t2"><span class="live-dot"></span><b class="live-txt">${t('实时位置','Live positions')}</b> · ${t('模拟 · 真实轨道','simulation · real orbits')}</div>
      </div>
    </div>
    <div id="canvas-wrap">
      <canvas id="solar-canvas"></canvas>
      <div id="solar-fs">${t('全屏','Full')}</div>
      <div id="solar-chips"></div>
    </div>
  `;

  // 重建画布时默认退出全屏；但要保留「从全屏详情返回」的全屏状态，别闪一下状态栏
  document.body.classList.remove('solar-fs-on');
  if (!pendingSolarFs) sysImmersive(false);
  /* 太阳系总览不再挂底部资料卡（星球介绍在点开星球后的详情页里），这里保留 null 以便旧调用安全跳过 */
  const info = document.getElementById('solar-info');
  const canvas = document.getElementById('solar-canvas');
  const wrap = document.getElementById('canvas-wrap');
  const fsBtn = document.getElementById('solar-fs');
  const ctx = canvas.getContext('2d');
  let W = 320, H = 480, cx = 160, cy = 240, hudX = 58;

  function resize() {
    W = wrap.clientWidth || 320; H = wrap.clientHeight || 480;
    setupHiDPI(canvas, ctx, W, H);
    cx = W / 2; cy = H / 2;
    // 左上角 HUD 要给「全屏」按钮让位
    hudX = 8 + ((fsBtn && fsBtn.offsetWidth) || 40) + 12;
  }
  resize();
  window.addEventListener('resize', resize);

  /* ---------------- 全屏：CSS 铺满 + 浏览器支持时再叠一层系统全屏 ----------------
     Android WebView / iOS Safari 不一定有 Fullscreen API，所以以 CSS 为准，
     原生全屏只是顺手关掉地址栏（失败也不影响）。
     App 里额外调原生 Android.setImmersive()：否则状态栏还在，画面和按钮会被状态栏图标压住。 */
  let fsNative = false;
  function isFs() { return wrap.classList.contains('solar-fs'); }
  /* 只有 App 里有这个桥；网页版没有，静默跳过 */
  function sysImmersive(on) {
    try {
      if (window.Android && typeof Android.setImmersive === 'function') Android.setImmersive(!!on);
    } catch (_) {}
  }
  function setFs(on) {
    wrap.classList.toggle('solar-fs', on);
    document.body.classList.toggle('solar-fs-on', on);
    fsBtn.textContent = on ? t('退出全屏', 'Exit') : t('全屏', 'Full');
    sysImmersive(on);              // 真·隐藏手机状态栏（App 内生效）
    if (on) {
      try {
        const de = document.documentElement;
        if (de.requestFullscreen) {
          fsNative = true;
          const pr = de.requestFullscreen();
          if (pr && pr.catch) pr.catch(function () {});
        } else if (de.webkitRequestFullscreen) { fsNative = true; de.webkitRequestFullscreen(); }
      } catch (_) {}
    } else if (fsNative) {
      fsNative = false;
      try {
        if (document.exitFullscreen && document.fullscreenElement) {
          const pr = document.exitFullscreen();
          if (pr && pr.catch) pr.catch(function () {});
        } else if (document.webkitExitFullscreen && document.webkitFullscreenElement) {
          document.webkitExitFullscreen();
        }
      } catch (_) {}
    }
    lastInteract = Date.now();
    /* 尺寸变了要重算画布：状态栏隐藏/出现是异步的，多补几次，避免画布还留着旧高度 */
    setTimeout(resize, 60);
    setTimeout(resize, 220);
    setTimeout(resize, 420);
  }
  fsBtn.addEventListener('click', function (e) { e.stopPropagation(); setFs(!isFs()); });
  fsBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('keydown', onKeyDown);

  function onFsChange() {
    if (!document.fullscreenElement && fsNative) { fsNative = false; setFs(false); }
  }
  function onKeyDown(e) {
    if (e.key === 'Escape' && isFs()) setFs(false);
  }
  /* 再次进入太阳系时先解绑上一轮监听：否则旧的 resize / keydown 闭包会一直挂在 document 上
     （操作早已移除的 canvas，且多次进出会累积） */
  solarCleanup = function () {
    window.removeEventListener('resize', resize);
    document.removeEventListener('fullscreenchange', onFsChange);
    document.removeEventListener('keydown', onKeyDown);
    window.__solarRefreshChips = null;
  };

  /* ================= 相机 =================
     yaw   = 绕黄道极的方位角
     pitch = 黄道面仰角（0 = 正侧视，π/2 = 正俯视）
     zoom  = 缩放倍率（1 ≈ 海王星轨道刚好占满画面）
     panX/panY = 太阳系中心在屏幕上的偏移（可移动）  */
  const INIT_AU = 5.4;              // 打开时看到的范围（AU），正好装下木星轨道
  let yaw = -0.62, pitch = 0.52, zoom = 1, panX = 0, panY = 0;
  let targetZoom = null, tPanX = 0, tPanY = 0;
  let focusIdx = null;
  let showComets = true, showVoyagers = true, showOrbits = true, showNames = true;
  const ZMIN = 0.5, ZMAX = 180000;   // 上限给足：地球能放大到几乎铺满屏幕
  let drag = false, optPan = false, pinching = false, lastX = 0, lastY = 0, moved = 0, downT = 0;
  let pressTimer = null, pinchD = 0, pinchCX = 0, pinchCY = 0, lastInteract = Date.now();

  /* 从「全屏里点开的星球详情」返回时，接着保持全屏（返回键不该把人踢出全屏）。
     放在这里而不是 setFs 旁边：setFs 内部会写 lastInteract，必须等它初始化完。 */
  if (pendingSolarFs) { pendingSolarFs = false; setFs(true); }

  /* 让半径 auR 的轨道刚好落在画面 42% 处所需的 zoom */
  function fitZoom(auR) { return Math.max(ZMIN, Math.min(ZMAX, 1.15 / Math.max(1e-5, mapR(auR)))); }
  /* 聚焦某颗行星：让球体直径占到屏宽约 68%（看得清云带、极冠、大红斑） */
  /* 球体半径（px）：true = 按真实赤道直径等比例；show = 统一放大到看得见 */
  function bodyR(p, pScl) {
    if (solarSizeMode === 'true') return Math.max(0.9, Math.min(420, 13 * (p.dkm / 142984) * pScl));
    return Math.max(1.0, Math.min(420, p.size * pScl));
  }
  function focusZoomFor(i) {
    const p = PLANETS[i];
    const base = solarSizeMode === 'true' ? 13 * (p.dkm / 142984) : Math.max(1, p.size);
    const targetR = Math.min(170, Math.max(46, W * 0.40));   // 目标球半径（px）
    const z = Math.pow(targetR / (1.05 * Math.max(0.6, base)), 1 / 0.42);
    return Math.max(1.2, Math.min(ZMAX, z));
  }
  zoom = fitZoom(INIT_AU);   // 打开时先看内太阳系（水星→木星）

  /* ---------------- 天体外观参数 ---------------- */
  const LOOK = {
    '水星':   { tex:'mercury', tilt:0.05, spin:0.35, atmo:null,          bright:1.05 },
    '金星':   { tex:'venus',   tilt:3.06, spin:0.10, atmo:[240,205,140], bright:1.0  },
    '地球':   { tex:'earth_day', night:'earth_night', tilt:0.41, spin:0.25, atmo:[95,160,235], bright:1.12 },
    '火星':   { tex:'mars',    tilt:0.44, spin:0.30, atmo:[210,140,110], bright:1.08 },
    '木星':   { tex:'jupiter', tilt:0.05, spin:0.42, atmo:[235,205,165], bright:1.12 },
    '土星':   { tex:'saturn',  tilt:0.47, spin:0.38, atmo:[240,222,180], bright:1.16, ring:true },
    '天王星': { tex:'uranus',  tilt:1.71, spin:0.30, atmo:[150,215,225], bright:1.0  },
    '海王星': { tex:'neptune', tilt:0.49, spin:0.32, atmo:[85,130,230],  bright:1.08 }
  };
  const MOON_LOOK = {
    '月球': { tex:'sat_moon', tilt:0.12 }, '木卫一': { tex:'sat_io', tilt:0 },
    '木卫二': { tex:'sat_europa', tilt:0 }, '木卫三': { tex:'sat_ganymede', tilt:0 },
    '木卫四': { tex:'sat_callisto', tilt:0 }, '土卫六': { tex:'sat_titan', tilt:0 },
    '海卫一': { tex:'sat_triton', tilt:0 }, '火卫一': { tex:'sat_phobos', tilt:0 },
    '火卫二': { tex:'sat_deimos', tilt:0 }, '天卫三': { tex:'sat_titania', tilt:0 },
    /* 新补的卫星没有单独贴图，复用最接近的那张（冰质小卫星偏白，岩石质偏灰） */
    '木卫五': { tex:'sat_amalthea', tilt:0 },
    '土卫一': { tex:'sat_mimas', tilt:0 }, '土卫二': { tex:'sat_enceladus', tilt:0 },
    '土卫三': { tex:'sat_tethys', tilt:0 }, '土卫四': { tex:'sat_dione', tilt:0 },
    '土卫五': { tex:'sat_rhea', tilt:0 }, '土卫七': { tex:'sat_hyperion', tilt:0 },
    '土卫八': { tex:'sat_iapetus', tilt:0 },
    '天卫五': { tex:'sat_miranda', tilt:0 }, '天卫一': { tex:'sat_ariel', tilt:0 },
    '天卫二': { tex:'sat_umbriel', tilt:0 }, '天卫四': { tex:'sat_oberon', tilt:0 },
    '海卫八': { tex:'sat_proteus', tilt:0 }, '海卫二': { tex:'p_nereid', tilt:0 }
  };
  /* ar = 真实轨道半长轴（单位：行星半径），mr = 卫星半径 / 行星半径
     P = 真实恒星周期（天）
     L0 = J2000.0（2000-01-01 12:00 TDB）的平黄经（°），取自 JPL Planetary Satellite Mean Elements
     w  = 近日点经度 ϖ（°），用于把平位置换算成真位置（中心差）
     e  = 轨道偏心率
     retro = 逆行（海卫一）
     —— 有了这四项，卫星在轨道圈上的角度就是「此刻的真实相位」，不再是随机初值。 */
  const MOONS = {
    '地球': [{ n:'月球', e:'MOON', ar:60.3, mr:0.273, P:27.321582, L0:218.316, w:83.23, e2:0.0554, c:'#cfcfcf' }],
    '火星': [{ n:'火卫一', e:'PHOBOS', ar:2.76, mr:0.0035, P:0.318910, L0:215.2, w:25.5, e2:0.015, c:'#b8a98f' },
             { n:'火卫二', e:'DEIMOS', ar:6.92, mr:0.0020, P:1.262441, L0:259.3, w:54.3, e2:0.0002, c:'#a89880' }],
    /* 伽利略卫星用 Meeus《天文算法》第 44 章的平黄经（相对黄道，与我们的黄道坐标系一致）：
       λ = L0 + 速率 × 从 J2000 起的天数，速率即 360 / P */
    '木星': [{ n:'木卫五', e:'AMALTHEA', ar:2.54, mr:0.0012, P:0.498179, L0:143.0, w:130.0, e2:0.0032, c:'#a8896f' },
             { n:'木卫一', e:'IO', ar:5.90, mr:0.026, P:1.769138, L0:106.07719, w:49.1, e2:0.004, c:'#e8d27a' },
             { n:'木卫二', e:'EUROPA', ar:9.38, mr:0.022, P:3.551181, L0:175.73161, w:229.0, e2:0.009, c:'#d8ccb8' },
             { n:'木卫三', e:'GANYMEDE', ar:14.97, mr:0.037, P:7.154553, L0:120.55883, w:256.8, e2:0.001, c:'#b8a888' },
             { n:'木卫四', e:'CALLISTO', ar:26.33, mr:0.034, P:16.689017, L0:84.44459, w:352.9, e2:0.007, c:'#988878' }],
    /* 土星八大卫星（米马斯→伊阿珀托斯）。周期、半长轴（行星半径）、半径比都是实测值；
       后面几颗没有 JPL 精确平黄经，L0 取近似值 —— 相位差几度在屏幕上完全看不出来。 */
    '土星': [{ n:'土卫一', e:'MIMAS', ar:3.08, mr:0.0033, P:0.942422, L0:127.6, w:160.5, e2:0.0196, c:'#b6b2ac' },
             { n:'土卫二', e:'ENCELADUS', ar:3.95, mr:0.0042, P:1.370218, L0:200.3, w:120.0, e2:0.0047, c:'#eef3f6' },
             { n:'土卫三', e:'TETHYS', ar:4.89, mr:0.0088, P:1.887802, L0:285.3, w:222.0, e2:0.0001, c:'#d8dde1' },
             { n:'土卫四', e:'DIONE', ar:6.26, mr:0.0093, P:2.736915, L0:254.7, w:341.0, e2:0.0022, c:'#cbd0d5' },
             { n:'土卫五', e:'RHEA', ar:8.74, mr:0.0127, P:4.517500, L0:359.2, w:20.0, e2:0.0010, c:'#c4c8cd' },
             { n:'土卫六', e:'TITAN', ar:20.27, mr:0.0427, P:15.945448, L0:11.902, w:208.592, e2:0.029, c:'#d8a860' },
             { n:'土卫七', e:'HYPERION', ar:24.58, mr:0.0022, P:21.276609, L0:191.6, w:60.0, e2:0.1230, c:'#a89b86' },
             { n:'土卫八', e:'IAPETUS', ar:59.09, mr:0.0122, P:79.3215, L0:275.9, w:250.0, e2:0.0286, c:'#8b8175' }],
    '天王星': [{ n:'天卫五', e:'MIRANDA', ar:5.08, mr:0.0092, P:1.413479, L0:306.0, w:155.0, e2:0.0013, c:'#bcc5cb' },
               { n:'天卫一', e:'ARIEL', ar:7.47, mr:0.0227, P:2.520379, L0:46.0, w:115.0, e2:0.0012, c:'#ccd5db' },
               { n:'天卫二', e:'UMBRIEL', ar:10.41, mr:0.0229, P:4.144177, L0:174.0, w:85.0, e2:0.0039, c:'#8f939a' },
               { n:'天卫三', e:'TITANIA', ar:17.07, mr:0.0309, P:8.705869, L0:281.6, w:213.5, e2:0.002, c:'#c8d0d8' },
               { n:'天卫四', e:'OBERON', ar:22.83, mr:0.0298, P:13.463239, L0:141.0, w:80.0, e2:0.0014, c:'#a9afb7' }],
    '海王星': [{ n:'海卫八', e:'PROTEUS', ar:4.75, mr:0.0085, P:1.122315, L0:26.0, w:200.0, e2:0.0005, c:'#8d8b88' },
               { n:'海卫一', e:'TRITON', ar:14.33, mr:0.0546, P:5.876854, L0:240.7909, w:248.5342, e2:0.00001, retro:true, c:'#d8ccc0' },
               { n:'海卫二', e:'NEREID', ar:222.6, mr:0.0069, P:360.136, L0:337.0, w:320.0, e2:0.7507, c:'#9a958e' }]
  };

  /* ---------------- 顶部小药丸 ---------------- */
  const chipsBox = document.getElementById('solar-chips');
  chipsBox.style.cssText = "position:absolute;right:9px;top:6px;z-index:6;display:flex;flex-direction:column;gap:5px;align-items:flex-end;font:10px/1 -apple-system,'PingFang SC',sans-serif;";
  chipsBox.innerHTML =
    '<div class="ch-row"><div class="chip" data-act="inner">' + t('内行星','Inner') + '</div>'
    + '<div class="chip" data-act="all">' + t('全览','Full') + '</div>'
    + '<div class="chip" data-act="scale">' + t('模拟','Sim') + '</div>'
    + '<div class="chip" data-act="orbit">' + t('轨道','Orbits') + '</div></div>'
    + '<div class="ch-row"><div class="chip" data-act="size">' + t('真实大小','True size') + '</div>'
    + '<div class="chip" data-act="time">' + t('时间','Time') + '</div>'
    + '<div class="chip" data-act="comet">' + t('彗星','Comets') + '</div>'
    + '<div class="chip" data-act="voyager">' + t('旅行者','Voyagers') + '</div>'
    + '<div class="chip" data-act="names">' + t('名字','Names') + '</div></div>';
  chipsBox.querySelectorAll('.ch-row').forEach(r => {
    r.style.cssText = 'display:flex;background:rgba(10,16,28,.76);border:1px solid rgba(255,255,255,.13);border-radius:11px;overflow:hidden;';
  });
  const chipEls = Array.prototype.slice.call(chipsBox.querySelectorAll('.chip'));
  chipEls.forEach((el, i) => {
    el.style.cssText = 'padding:5px 8px;cursor:pointer;white-space:nowrap;color:#8fa0b8;'
      + (i > 0 ? 'border-left:1px solid rgba(255,255,255,.07);' : '');
  });
  function chipOn(el, on) {
    el.style.color = on ? '#ffd48a' : '#8fa0b8';
    el.style.background = on ? 'rgba(255,190,90,.16)' : 'transparent';
    el.style.fontWeight = on ? '600' : '400';
  }
  function paintChips() {
    chipEls.forEach(el => {
      const a = el.dataset.act;
      if (a === 'comet') chipOn(el, showComets);
      else if (a === 'voyager') chipOn(el, showVoyagers);
      else if (a === 'orbit') chipOn(el, showOrbits);
      else if (a === 'names') chipOn(el, showNames);
      else if (a === 'scale') { chipOn(el, true); el.textContent = solarScaleMode === 'real' ? t('模拟','Sim') : t('压缩','Compact'); }
      else if (a === 'size') { chipOn(el, true); el.textContent = solarSizeMode === 'true' ? t('真实大小','True size') : t('放大显示','Enlarged'); }
      else if (a === 'time') {
        chipOn(el, true);
        el.textContent = t('时间','Time') + (solarDayRate === 0
          ? (Math.abs(simExtra) > 0.5 ? t(' 模拟',' SIM') : t(' 实时',' LIVE'))
          : ' ×' + solarDayRate);
      }
      else chipOn(el, false);
    });
  }
  function setScaleMode(m) {
    solarScaleMode = m;
    orbitCache = null;
    if (focusIdx !== null) targetZoom = focusZoomFor(focusIdx);
    else targetZoom = fitZoom(m === 'real' ? INIT_AU : 31);
    paintChips();
  }
  chipsBox.addEventListener('click', e => {
    let el = e.target;
    while (el && el !== chipsBox && ('' + el.className).indexOf('chip') < 0) el = el.parentNode;
    if (!el || el === chipsBox) return;
    e.stopPropagation();
    const a = el.dataset.act;
    if (a === 'inner') { focusIdx = null; targetZoom = fitZoom(INIT_AU); tPanX = 0; tPanY = 0; }
    else if (a === 'all') { focusIdx = null; targetZoom = fitZoom(solarScaleMode === 'real' ? 31 : 32); tPanX = 0; tPanY = 0; }
    else if (a === 'scale') { setScaleMode(solarScaleMode === 'real' ? 'compact' : 'real'); }
    else if (a === 'size') {
      solarSizeMode = solarSizeMode === 'true' ? 'show' : 'true';
      paintChips();
      if (focusIdx !== null) targetZoom = focusZoomFor(focusIdx);
    }
    else if (a === 'time') {
      const RATES = [0, 1, 20, 200, 2000];
      solarDayRate = RATES[(RATES.indexOf(solarDayRate) + 1) % RATES.length];
      if (solarDayRate === 0) simExtra = 0;    // 回到实时：清掉快进量
      paintChips();
    }
    else if (a === 'comet') { showComets = !showComets; paintChips(); }
    else if (a === 'voyager') { showVoyagers = !showVoyagers; paintChips(); }
    else if (a === 'orbit') { showOrbits = !showOrbits; paintChips(); }
    else if (a === 'names') { showNames = !showNames; paintChips(); }
  });

  /* ================= 真实轨道力学 =================
     轨道六要素 → 三维日心坐标（黄道面 = x-z，y 指向黄北极）
     a 半长轴(AU)  e 偏心率  inc 轨道倾角  argp 近日点幅角  node 升交点经度
     太阳位于椭圆的一个焦点上，越靠近太阳跑得越快（开普勒第二定律）。 */
  const DEG = Math.PI / 180;

  function keplerE(e, M) {
    let E = M;
    for (let k = 0; k < 6; k++) {
      const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= d;
      if (Math.abs(d) < 1e-12) break;
    }
    return E;
  }
  function orbitPoint(a, e, inc, argp, node, E) {
    const b = Math.sqrt(1 - e * e);
    const xo = a * (Math.cos(E) - e);          // 轨道平面内，指向近日点
    const yo = a * b * Math.sin(E);
    const w = argp * DEG, i = inc * DEG, om = node * DEG;
    // 先在轨道平面内绕近日点转 ω，再绕交点线倾斜 i，最后绕黄极转到升交点 Ω
    const x1 = xo * Math.cos(w) - yo * Math.sin(w);
    const y1 = xo * Math.sin(w) + yo * Math.cos(w);
    const ci = Math.cos(i), si = Math.sin(i);
    const Xe = x1 * Math.cos(om) - y1 * ci * Math.sin(om);   // 黄道 x（指向春分点）
    const Ye = x1 * Math.sin(om) + y1 * ci * Math.cos(om);   // 黄道 y（沿黄道 90°）
    const Ze = y1 * si;                                      // 黄北极
    // 渲染坐标：x = 黄道 x，y = 黄北极，z = −黄道 y
    // 这样 (右, 上) 与「从黄北极俯视、春分点在右」的教科书视角一致，公转方向不会被镜像成顺时针
    return { x: Xe, y: Ze, z: -Ye, r: Math.sqrt(Xe * Xe + Ye * Ye + Ze * Ze) };
  }
  /* 距离压缩：只改半径长度、不改方向，所以倾角和椭圆形状都是真的 */
  function shrink(o) {
    const k = o.r > 1e-9 ? mapR(o.r) / o.r : 0;
    return { x: o.x * k, y: o.y * k, z: o.z * k, r: o.r };
  }
  function bodyAt(el, M) {
    return shrink(orbitPoint(el.a, el.e, el.inc, el.argp, el.node, keplerE(el.e, M)));
  }
  function orbitAtE(el, E) {
    return shrink(orbitPoint(el.a, el.e, el.inc, el.argp, el.node, E));
  }

  let orbitCache = null;
  function getOrbits() {
    if (orbitCache) return orbitCache;
    const mk = (el, n) => {
      const pts = [];
      for (let k = 0; k <= n; k++) pts.push(orbitAtE(el, k / n * Math.PI * 2));
      return pts;
    };
    orbitCache = {
      planets: PLANETS.map(p => mk({ a: p.au, e: p.ecc, inc: p.inc, argp: p.argp, node: p.node }, 200)),
      comets: COMETS.map(c => mk({ a: c.a, e: c.e, inc: c.inc, argp: c.argp, node: c.node }, 320))
    };
    return orbitCache;
  }

  /* ---------------- 投影（正交，带深度） ---------------- */
  const ORB = () => Math.min(W, H) * 0.365 * zoom;
  function proj(x, y, z) {
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    const x1 = x * cyw - z * syw;
    const z1 = x * syw + z * cyw;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const S = ORB();
    const up = y * cp - z1 * sp;            // 屏幕向上分量
    const dep = y * sp + z1 * cp;           // 越大 = 离镜头越近
    return { sx: cx + x1 * S + panX, sy: cy - up * S + panY, depth: dep };
  }

  /* ---------------- 信息卡 ---------------- */
  function renderInfo(name) {
    if (!info) return;                     // 总览已不显示底部资料卡
    const attr = `<div class="scale" style="opacity:.42;font-size:9.5px;margin-top:3px;">${LANG === 'en' ? 'Planet textures: Solar System Scope (CC BY 4.0) / NASA' : '行星贴图：Solar System Scope（CC BY 4.0）/ NASA'}</div>`;
    if (!name || name === '太阳') {
      const sEn = LANG === 'en' ? SUN_EN : null;
      info.innerHTML = `
        <div class="sci-title">${t('太阳','Sun')}<span class="badge">${t('恒星','Star')}</span></div>
        <div class="plain">${sEn ? sEn.fact : SUN.fact}</div>
        <div class="scale">${LANG === 'en' ? 'Diameter 1.39 million km · surface 5,500°C · core 15 million°C' : '直径 139 万公里 · 表面 5,500℃ · 核心 1,500 万℃'}</div>${attr}`;
      return;
    }
    const p = PLANETS.find(x => x.name === name);
    if (!p) {
      const c = COMETS.find(x => x.name === name);
      if (c) {
        const cName = LANG === 'en' ? c.en : (c.name + ' ' + c.en);
        info.innerHTML = `
          <div class="sci-title"><span class="p-dot" style="background:${c.color}"></span>${cName}<span class="badge">${t('彗星','Comet')}</span></div>
          <div class="plain">${LANG === 'en' ? (c.factEn || c.fact) : c.fact}</div>
          <div class="scale">${LANG === 'en' ? `Semi-major axis ${c.a} AU · e=${c.e} · inclination ${c.inc}° · period ${c.period} yr` : `半长轴 ${c.a} AU · 偏心率 e=${c.e} · 轨道倾角 ${c.inc}° · 公转周期 ${c.period} 年`}</div>${attr}`;
        return;
      }
      info.innerHTML = '';
      return;
    }
    const pe = LANG === 'en' ? PLANET_EN[p.name] : null;
    const dn = pe ? pe.en : p.en;
    const earthX = (p.dkm / 12756);
    const sizeNote = `<div class="scale" style="opacity:.45;font-size:9px;margin-top:2px;">${LANG === 'en'
      ? 'Body sizes are true to each other; the whole set is enlarged to stay visible (at true distance Earth would be under 0.01 px).'
      : '球体按真实直径比例；受屏幕限制整体放大（真实距离下地球直径不足 0.01 像素）。'}</div>`;
    info.innerHTML = `
      <div class="sci-title"><span class="p-dot" style="background:${p.color}"></span>${LANG === 'en' ? dn : p.name} ${LANG === 'en' ? '' : p.en}<span class="badge">${t('行星','Planet')}</span></div>
      <div class="plain">${pe ? pe.fact : p.fact}</div>
      <div class="scale">${LANG === 'en' ? `Diameter ${pe.dia} (${earthX.toFixed(2)}× Earth) · ${pe.dist} (${p.au.toFixed(3)} AU) · orbit e=${p.ecc} · i=${p.inc}° · year ≈ ${p.period} Earth-yrs · ${p.moons} moons` : `直径 ${p.dia}（地球的 ${earthX.toFixed(2)} 倍）· ${p.dist}（${p.au.toFixed(3)} AU）· 偏心率 e=${p.ecc} · 轨道倾角 ${p.inc}° · 公转 ${p.period} 年 · 卫星 ${p.moons} 颗`}</div>${sizeNote}${attr}`;
  }
  renderInfo(selectedName);

  /* ---------------- 背景：真实银河全景 + 星点 ---------------- */
  let bgCanvas = null, bgKey = '';
  function makeStarLayer(w, h) {
    const key = w + 'x' + h;
    if (bgKey === key) return bgCanvas;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    let seed = 20261021;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 340; i++) {
      const x = rnd() * w, y = rnd() * h;
      const r = rnd();
      const s = r > 0.955 ? 1.8 : (r > 0.72 ? 1.15 : 0.75);
      g.fillStyle = 'rgba(' + (200 + (rnd() * 40 | 0)) + ',' + (214 + (rnd() * 30 | 0)) + ',255,' + (0.14 + rnd() * 0.5).toFixed(3) + ')';
      g.fillRect(x, y, s, s);
    }
    bgCanvas = c; bgKey = key;
    return c;
  }

  function drawSky() {
    const bgGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.9);
    bgGrad.addColorStop(0, '#070b14');
    bgGrad.addColorStop(1, '#010204');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const mw = _mwImg || loadMilkyway();
    if (mw) {
      const iw = Math.max(W, H) * 2.55, ih = iw * 0.5;
      const off = (((yaw / (Math.PI * 2)) % 1) + 1) % 1;
      const x = -off * (iw - W) - W * 0.12;
      const y = H * 0.5 - ih * 0.44 - (pitch - 0.52) * H * 0.62;
      ctx.save();
      ctx.globalAlpha = 0.66;
      ctx.drawImage(mw, x, y, iw, ih);
      ctx.restore();
    }
    ctx.drawImage(makeStarLayer(W, H), 0, 0, W, H);
    const vg = ctx.createRadialGradient(cx, cy, Math.min(W, H) * 0.34, cx, cy, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,2,6,0.70)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  /* ---------------- 绘制状态 ---------------- */
  let bodies = [];
  let labelQueue = [];
  let spinT = 0;
  let sunRnow = 12;
  let labelBoxes = [];

  function canLabel(x, y, w, h) {
    if (x < 2 || y < 4 || x + w > W - 4 || y > H - 16) return false;
    for (let i = 0; i < labelBoxes.length; i++) {
      const b = labelBoxes[i];
      if (x < b.x + b.w + 6 && x + w + 6 > b.x && y < b.y + b.h + 5 && y + h + 5 > b.y) return false;
    }
    labelBoxes.push({ x: x, y: y, w: w, h: h });
    return true;
  }

  const SPIN = {};
  PLANETS.forEach(p => { SPIN[p.name] = Math.random() * 6.28; });
  /* 任意时刻的瞬间轨道要素：JPL 根数 + 长期变化率（T = 儒略世纪）
     → 任意年份打开，行星都在真实位置上，误差 < 0.1° */
  function elemsAt(p, dDay) {
    const E = p.E, T = dDay / 36525;
    const L = E[6] + E[7] * T, W = E[8] + E[9] * T, om = E[10] + E[11] * T;
    return {
      a: E[0] + E[1] * T, e: E[2] + E[3] * T, inc: E[4] + E[5] * T,
      argp: W - om, node: om, M: ((L - W) % 360 + 360) % 360
    };
  }
  const PEL = PLANETS.map(p => {
    p.MM = 360 / (p.period * 365.25);   // 仅供旧逻辑/调试
    return { a: p.au, e: p.ecc, inc: p.inc, argp: p.argp, node: p.node };
  });
  const CEL = COMETS.map(c => {
    c.MM = 360 / (c.period * 365.25);
    return { a: c.a, e: c.e, inc: c.inc, argp: c.argp, node: c.node };
  });
  const SUNPOS = { sx: 0, sy: 0, depth: 0 };

  /* ---------------- 主循环 ---------------- */
  function draw() {
    resize();
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawSky();

    /* --- 相机缓动 --- */
    if (targetZoom !== null) {
      zoom += (targetZoom - zoom) * 0.12;
      if (Math.abs(targetZoom - zoom) < Math.max(0.004, zoom * 0.004)) { zoom = targetZoom; targetZoom = null; }
    }
    zoom = Math.max(ZMIN, Math.min(ZMAX, zoom));

    const fb = focusIdx !== null ? bodies.find(b => b.i === focusIdx && b.type === 'planet') : null;
    if (fb && !drag && !optPan) {
      /* 用「世界坐标 + 当前 zoom」直接反算 pan，而不是拿上一帧的屏幕位置递推。
         放大到几万倍时 zoom 每帧还在乘 1.12，用上一帧递推会一直追不上，
         行星就被甩到画布外（表现为「点了地球却看不见」）。 */
      const px0 = panX, py0 = panY;
      panX = 0; panY = 0;
      const q0 = proj(fb.wx, fb.wy, fb.wz);
      panX = cx - q0.sx;
      panY = cy - q0.sy;
      if (!isFinite(panX) || !isFinite(panY)) { panX = px0; panY = py0; }
      tPanX = panX; tPanY = panY;
    } else if (!optPan && !drag) {
      panX += (tPanX - panX) * 0.12;
      panY += (tPanY - panY) * 0.12;
      if (Math.abs(tPanX - panX) < 0.3) panX = tPanX;
      if (Math.abs(tPanY - panY) < 0.3) panY = tPanY;
    }

    /* --- 时间推进 --- */
    const dt = Math.min(50, Date.now() - (draw._lt || Date.now())); draw._lt = Date.now();
    spinT += dt / 1000;
    /* 交互中降质：手一动就切低分辨率球面（1/4 像素量），停手 180ms 后自动回高清。
       这是「放大到很大时拖不动」的主要瓶颈——大球每帧逐像素重算贴图太贵。 */
    const movingNow = drag || optPan || pinching || (Date.now() - lastInteract < 180)
      || (targetZoom !== null && Math.abs(zoom / (targetZoom || 1) - 1) > 0.02);
    _sprLowQ = movingNow && zoom > 20;
    const idle = Date.now() - lastInteract > 3200;
    /* 自动缓慢旋转：聚焦某颗行星时停掉，否则行星会被转出画面中心（卫星也跟着甩出去） */
    if (idle && !drag && !optPan && focusIdx === null) yaw += dt * 0.000028;
    if (!drag) {
      simExtra += dt / 1000 * solarDayRate;    // 快进的天数（×0 为实时，直接跟系统时钟）
      simDay = nowDay() + simExtra;
      PLANETS.forEach(p => {
        SPIN[p.name] += dt * 0.00025 / Math.max(0.35, Math.min(2.2, p.size / 5));
      });
    }

    /* --- 轨道线（可在「轨道」按钮里关掉，只看星球本身）--- */
    const O = getOrbits();
    labelBoxes = [];
    // 顶部药丸与底部资料卡占用的区域：名牌不往里挤
    labelBoxes.push({ x: W - 205, y: 0, w: 205, h: 62 });
    const cardTop = (() => {
      if (!info) return H;
      try {
        const r = info.getBoundingClientRect();
        if (!r.height || r.height < 6) return H;     // 全屏时信息卡隐藏，别把整块画面都当成禁区
        return r.top - wrap.getBoundingClientRect().top;
      } catch (e) { return H; }
    })();
    labelBoxes.push({ x: 0, y: Math.max(0, cardTop - 6), w: W, h: H });

    if (showOrbits) PLANETS.forEach((p, i) => {
      const sel = selectedName === p.name;
      const pts = O.planets[i];
      ctx.beginPath();
      for (let k = 0; k < pts.length; k++) {
        const q = proj(pts[k].x, pts[k].y, pts[k].z);
        if (k === 0) ctx.moveTo(q.sx, q.sy); else ctx.lineTo(q.sx, q.sy);
      }
      ctx.closePath();
      ctx.lineWidth = sel ? 1.3 : 0.85;
      ctx.strokeStyle = sel ? 'rgba(236,226,196,0.80)' : 'rgba(206,198,176,0.26)';
      ctx.stroke();
    });

    if (showComets && showOrbits) {
      ctx.save();
      ctx.setLineDash([3, 4]);
      COMETS.forEach((c, i) => {
        const pts = O.comets[i];
        ctx.beginPath();
        for (let k = 0; k < pts.length; k++) {
          const q = proj(pts[k].x, pts[k].y, pts[k].z);
          if (k === 0) ctx.moveTo(q.sx, q.sy); else ctx.lineTo(q.sx, q.sy);
        }
        ctx.closePath();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = selectedName === c.name ? 'rgba(170,232,255,0.72)' : 'rgba(140,205,255,0.26)';
        ctx.stroke();
      });
      ctx.restore();
    }

    /* --- 天体收集（太阳也参与深度排序 → 正确遮挡）--- */
    bodies = [];
    const pScl = 1.05 * Math.pow(zoom, 0.42);
    const sunQ = proj(0, 0, 0);
    SUNPOS.sx = sunQ.sx; SUNPOS.sy = sunQ.sy;
    const sunR = Math.max(2.0, Math.min(320, 2.05 * Math.pow(zoom, 0.46)));
    sunRnow = sunR;
    bodies.push({ type: 'sun', i: -1, name: '太阳', sx: sunQ.sx, sy: sunQ.sy, depth: 0, R: sunR });
    labelBoxes.push({ x: sunQ.sx - sunR * 0.82, y: sunQ.sy - sunR * 0.82, w: sunR * 1.64, h: sunR * 1.64 });

    PLANETS.forEach((p, i) => {
      const el = elemsAt(p, simDay);
      const w2 = bodyAt(el, el.M * DEG);
      const q = proj(w2.x, w2.y, w2.z);
      const R = bodyR(p, pScl);
      bodies.push({
        type: 'planet', i: i, name: p.name, p: p, sx: q.sx, sy: q.sy, depth: q.depth, R: R,
        wx: w2.x, wy: w2.y, wz: w2.z, dist: Math.hypot(q.sx - sunQ.sx, q.sy - sunQ.sy)
      });
    });

    if (showComets) COMETS.forEach((c, i) => {
      const w2 = bodyAt(CEL[i], (c.M0 + c.MM * simDay) * DEG);
      const q = proj(w2.x, w2.y, w2.z);
      const R = Math.max(1.2, Math.min(6, 1.1 * Math.pow(zoom, 0.22)));
      bodies.push({ type: 'comet', i: i, name: c.name, c: c, sx: q.sx, sy: q.sy, depth: q.depth, R: R, wx: w2.x, wy: w2.y, wz: w2.z, r: w2.r });
    });

    bodies.sort((a, b) => a.depth - b.depth);   // 远 → 近

    if (showVoyagers) drawVoyagers();

    labelQueue = [];
    bodies.forEach(bd => {
      if (bd.type === 'sun') drawSun(bd);
      else if (bd.type === 'comet') drawComet(bd);
      else drawPlanet(bd);
    });
    drawLabels();

    /* --- HUD ---
       顶部一行被药丸占满（窄屏时药丸宽达 240px），所以时间放到左下角，
       和「模拟 · 真实大小」叠成两行。 */
    ctx.font = '9px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'left';
    /* 显示「本地时间」（与本机时钟一致，方便直接核对），计算本身用 UTC 儒略日 */
    const sd = new Date((simDay + J2000_JD - 2440587.5) * 86400000);
    const p2 = n => ('0' + n).slice(-2);
    /* 时间线拖走时（|偏移| > 半天）显示年份 + 「模拟」，别让用户以为这就是此刻 */
    const shifted = Math.abs(simExtra) > 0.5;
    const dstr = (shifted ? ('' + sd.getFullYear()).slice(-2) + '-' : '')
      + p2(sd.getMonth() + 1) + '-' + p2(sd.getDate()) + ' ' + p2(sd.getHours()) + ':' + p2(sd.getMinutes());
    ctx.font = '8.5px ui-monospace, Menlo, monospace';
    ctx.fillStyle = shifted ? 'rgba(255,205,130,0.68)'
      : (solarDayRate === 0 ? 'rgba(130,215,175,0.52)' : 'rgba(150,190,235,0.26)');
    ctx.fillText(dstr + (shifted ? t(' · 模拟',' · SIM')
      : (solarDayRate === 0 ? t(' · 实时',' · LIVE') : ' · ×' + solarDayRate)), 12, H - 22);
    ctx.fillStyle = 'rgba(150,190,235,0.30)';
    ctx.fillText(
      (solarScaleMode === 'real' ? t('模拟','SIM') : t('压缩视图','COMPRESSED'))
      + ' · ' + (solarSizeMode === 'true' ? t('真实大小','TRUE SIZE') : t('放大显示','ENLARGED')),
      12, H - 9);
    ctx.textAlign = 'right';
    ctx.fillText((pitch * 57.3).toFixed(0) + '° · ×' + (zoom < 10 ? zoom.toFixed(1) : zoom.toFixed(0)), W - 12, H - 9);
    ctx.textAlign = 'left';

    const auPx = mapR(1) * ORB();
    if (solarScaleMode === 'real' && auPx > 10 && auPx < W * 0.6) {
      const y0 = H - 44;
      ctx.strokeStyle = 'rgba(160,190,230,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(12, y0); ctx.lineTo(12 + auPx, y0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(12, y0 - 3); ctx.lineTo(12, y0 + 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(12 + auPx, y0 - 3); ctx.lineTo(12 + auPx, y0 + 3); ctx.stroke();
      ctx.fillStyle = 'rgba(150,185,225,0.38)';
      ctx.font = '8px ui-monospace, Menlo, monospace';
      ctx.fillText('1 AU', 12, y0 - 6);
    }

    /* 时间线跟着走（快进时滑块自动前移）；每 260ms 刷一次 DOM 就够 */
    if (Date.now() - (draw._tl || 0) > 260) { draw._tl = Date.now(); tlSync(); }

    solarAnimId = requestAnimationFrame(draw);
  }

  /* ---------------- 太阳 ---------------- */
  function drawSun(bd) {
    const R = bd.R, sx = bd.sx, sy = bd.sy;
    const det = Math.max(0, Math.min(1, (R - 6) / 30));
    const pulse = 1 + 0.012 * Math.sin(spinT * 1.1) + 0.006 * Math.sin(spinT * 2.6);
    const r0 = R * pulse;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    /* 光晕半径跟着球体放大，但不超过画布对角线：太阳铺满屏幕时再画几倍大的
       渐变圆纯粹是浪费填充率（手机上会直接掉帧）。 */
    const maxGlow = Math.hypot(W, H) * 0.75;
    const halo = Math.min(r0 * (5.4 - 3.2 * det), Math.max(r0 * 1.35, maxGlow));
    const hg = ctx.createRadialGradient(sx, sy, r0 * 0.45, sx, sy, halo);
    hg.addColorStop(0.00, 'rgba(255,242,212,' + (0.70 - 0.24 * det).toFixed(3) + ')');
    hg.addColorStop(0.10, 'rgba(255,220,156,' + (0.36 - 0.10 * det).toFixed(3) + ')');
    hg.addColorStop(0.28, 'rgba(255,184,92,0.150)');
    hg.addColorStop(0.55, 'rgba(255,158,62,0.058)');
    hg.addColorStop(1.00, 'rgba(255,140,40,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(sx, sy, halo, 0, 6.2832); ctx.fill();

    const rim = r0 * 1.9;
    const rg = ctx.createRadialGradient(sx, sy, r0 * 0.92, sx, sy, rim);
    rg.addColorStop(0.00, 'rgba(255,240,200,' + (0.58 - 0.22 * det).toFixed(3) + ')');
    rg.addColorStop(0.32, 'rgba(255,206,126,' + (0.26 - 0.10 * det).toFixed(3) + ')');
    rg.addColorStop(1.00, 'rgba(255,170,80,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(sx, sy, rim, 0, 6.2832); ctx.fill();

    const rayA = Math.max(0, 1 - det / 0.75);
    if (rayA > 0.02) {
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(spinT * 0.03); ctx.lineCap = 'round';
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * 6.2832;
        const len = r0 * (i % 2 ? 1.9 : 2.7) * (1 + 0.07 * Math.sin(spinT * 1.6 + i * 1.7));
        const grd = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
        grd.addColorStop(0, 'rgba(255,226,170,' + (0.26 * rayA).toFixed(3) + ')');
        grd.addColorStop(1, 'rgba(255,180,90,0)');
        ctx.strokeStyle = grd;
        ctx.lineWidth = Math.max(0.8, r0 * 0.05);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r0 * 1.02, Math.sin(a) * r0 * 1.02);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    /* 不透明本体：先把光晕画完再压本体，绕到太阳后面的行星就会被挡住 */
    const cg = ctx.createRadialGradient(sx - r0 * 0.16, sy - r0 * 0.16, r0 * 0.08, sx, sy, r0 * 1.02);
    cg.addColorStop(0, '#fffdf4');
    cg.addColorStop(0.48, '#fff0b8');
    cg.addColorStop(0.82, '#ffcb6e');
    cg.addColorStop(1, '#ff9d38');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(sx, sy, r0, 0, 6.2832); ctx.fill();

    const surA = Math.max(0, Math.min(1, (R - 8) / 10));
    if (surA > 0.02) {
      const Rp = Math.max(4, Math.round(r0));
      const spr = sphereSprite({
        tex: 'sun', R: Rp, lx: 0, ly: 0, lz: 1, tilt: 0,
        spin: (spinT * 0.004) % 1, bright: 1.06 + 0.10 * det, fallback: '#ffb347', limb: true
      });
      ctx.globalAlpha = surA * 0.92;
      ctx.drawImage(spr, sx - Rp, sy - Rp, Rp * 2, Rp * 2);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,150,60,' + (0.30 * surA).toFixed(3) + ')';
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(sx, sy, r0 + 0.5, 0, 6.2832); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------------- 行星 ---------------- */
  function drawPlanet(bd) {
    const p = bd.p, R = bd.R, sx = bd.sx, sy = bd.sy;
    const look = LOOK[p.name] || { tex: 'mercury', tilt: 0, spin: 0 };
    const sel = selectedName === p.name;

    // 光照方向 = 行星指向太阳（转到视图坐标）
    const len = Math.hypot(bd.wx, bd.wy, bd.wz) || 1;
    const dx = -bd.wx / len, dy = -bd.wy / len, dz = -bd.wz / len;
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    const dx1 = dx * cyw - dz * syw;
    const dz1 = dx * syw + dz * cyw;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const L = { x: dx1, y: dy * cp - dz1 * sp, z: dz1 * cp + dy * sp };
    L.z += 0.22;                                  // 略微偏向视线，夜面不至于纯黑
    const Ln = Math.hypot(L.x, L.y, L.z) || 1;
    const lx = L.x / Ln, ly = L.y / Ln, lz = L.z / Ln;

    const sq = Math.max(0.06, Math.min(1, Math.sin(pitch)));
    const moons = MOONS[p.name];
    const nearest = neighborGap(p.name);
    /* 卫星轨道半径：既不能撞到行星（≥1.2R），也不能甩出画面。
       真实地月距离是 60R、土卫八是 59R，屏幕上放不下，这里只做「绕着走」的示意尺度。
       土星有环：卫星从环外（2.42R）起跳，否则会被环糊住看不清。 */
    const mInner = R * (look.ring ? 2.42 : 1.20);
    /* 卫星圈外径：优先用画面宽度（半宽 47%），但别压到邻近行星身上。
       原来还多一条 R*3.2 的硬上限，等于把轨道死死钉在行星边上，
       结果 8 颗卫星只能挤在十几像素里 —— 现在放开到 mInner*2.6，给半径拉开层次留地方。 */
    const canvasCap = Math.min(W, H) * 0.47;
    const maxMoon = Math.max(mInner * 1.05,
      Math.min(canvasCap, Math.max(mInner * 2.6, nearest * 0.45)));
    const drawMoons = !!(moons && R >= 6 && maxMoon > mInner * 1.12);
    /* 自检：记录最近一次卫星布局的几何参数（半径区间、每颗的屏幕半径），用来核对分布 */
    if (drawMoons && window.__MOONDBG) (window.__moonDbg = window.__moonDbg || {})[p.name] = {
      p: p.name, R: +R.toFixed(1), mInner: +mInner.toFixed(1), maxMoon: +maxMoon.toFixed(1),
      arr: moonLayout(moons, R, mInner, maxMoon).map(a => ({ n: a.n, rx: +a.rx.toFixed(1), size: +a.size.toFixed(1) }))
    };

    if (R >= 12 && look.atmo) {
      const gR = R * 1.5;
      const ag = ctx.createRadialGradient(sx, sy, R * 0.92, sx, sy, gR);
      ag.addColorStop(0, 'rgba(' + look.atmo[0] + ',' + look.atmo[1] + ',' + look.atmo[2] + ',0.16)');
      ag.addColorStop(1, 'rgba(' + look.atmo[0] + ',' + look.atmo[1] + ',' + look.atmo[2] + ',0)');
      ctx.fillStyle = ag;
      ctx.beginPath(); ctx.arc(sx, sy, gR, 0, 6.2832); ctx.fill();
    }

    if (look.ring && R >= 7) drawRing(sx, sy, R, false, sq);
    if (drawMoons) drawMoonsHalf(moons, sx, sy, R, sq, maxMoon, mInner, lx, ly, lz, true);

    if (R >= 6) {
      const Rp = Math.max(4, Math.round(R));
      const spr = sphereSprite({
        tex: look.tex, R: Rp, lx: lx, ly: ly, lz: lz,
        tilt: look.tilt, spin: SPIN[p.name] % 1,
        night: look.night || null, atmo: look.atmo || null,
        bright: look.bright || 1, fallback: p.color
      });
      ctx.drawImage(spr, sx - Rp, sy - Rp, Rp * 2, Rp * 2);
    } else {
      const gr = Math.max(2.4, R * 2.1);
      const g2 = ctx.createRadialGradient(sx, sy, 0, sx, sy, gr);
      g2.addColorStop(0, hexToRgba(p.color, 0.95));
      g2.addColorStop(0.30, hexToRgba(p.color, 0.46));
      g2.addColorStop(0.62, hexToRgba(p.color, 0.13));
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.arc(sx, sy, gr, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(255,250,238,0.55)';
      ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.7, R * 0.34), 0, 6.2832); ctx.fill();
    }

    if (look.ring && R >= 7) drawRing(sx, sy, R, true, sq);
    if (drawMoons) drawMoonsHalf(moons, sx, sy, R, sq, maxMoon, mInner, lx, ly, lz, false);

    if (sel) {
      const rr = Math.max(R * 2.2, 13);
      ctx.strokeStyle = 'rgba(143,216,255,0.85)';
      ctx.lineWidth = 1.1;
      [45, 135, 225, 315].forEach(deg => {
        const rad = deg * Math.PI / 180;
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(rad) * rr * 0.72, sy + Math.sin(rad) * rr * 0.72);
        ctx.lineTo(sx + Math.cos(rad) * rr, sy + Math.sin(rad) * rr);
        ctx.stroke();
      });
    }

    const lbl = LANG === 'en' ? (PLANET_EN[p.name] ? PLANET_EN[p.name].en : p.en) : p.name;
    if (!(bd.dist !== undefined && bd.dist < sunRnow * 0.92)) {
      labelQueue.push({
        sx: sx, sy: sy, R: R, text: lbl.toUpperCase(),
        sub: (LANG !== 'en' && R > 26) ? p.en : null,
        fs: R > 26 ? 10 : 9, sel: sel,
        // 地球永远优先（内行星在模拟模式下挤成一团时，至少保证「地球」有标签）
        prio: (p.name === '地球' ? -1 : (R > 14 ? 0 : 2))
      });
    }
  }

  function neighborGap(name) {
    let best = 1e9;
    const me = bodies.find(b => b.name === name && b.type === 'planet');
    if (!me) return best;
    bodies.forEach(b => {
      if (b.type !== 'planet' || b.name === name) return;
      const d = Math.hypot(b.sx - me.sx, b.sy - me.sy) - b.R - me.R;
      if (d < best) best = d;
    });
    return Math.max(0, best);
  }

  function drawMoonsHalf(moons, sx, sy, R, sq, maxMoon, mInner, lx, ly, lz, back) {
    const arr = moonLayout(moons, R, mInner, maxMoon);
    arr.forEach((m, k) => {
      const isBack = Math.sin(m.a) < 0;
      if (isBack !== back) return;
      /* 卫星轨道线不画：只让卫星自己转，画面更干净（深度遮挡仍靠 isBack 分层） */

      const mx = sx + Math.cos(m.a) * m.rx;
      const my = sy + Math.sin(m.a) * m.rx * sq;
      if (m.size >= 3.4 && MOON_LOOK[m.n]) {
        const mp = Math.max(4, Math.round(m.size));
        const ms = sphereSprite({
          tex: MOON_LOOK[m.n].tex, R: mp, lx: lx, ly: ly, lz: lz,
          tilt: 0, spin: 0.3 + k * 0.11, bright: 1.02, fallback: m.c
        });
        ctx.drawImage(ms, mx - mp, my - mp);
      } else {
        ctx.fillStyle = m.c;
        ctx.beginPath(); ctx.arc(mx, my, Math.max(0.9, m.size), 0, 6.2832); ctx.fill();
      }
      if (showNames && !back && R > 24 && m.size >= 2 && canLabel(mx + m.size + 3, my - 5, 26, 10)) {
        ctx.font = '8px ui-monospace, Menlo, monospace';
        ctx.fillStyle = 'rgba(190,208,238,0.44)';
        ctx.fillText(LANG === 'en' ? m.e : m.n, mx + m.size + 3, my + 3);
      }
    });
  }
  function moonLayout(moons, R, mInner, maxMoon) {
    /* 屏幕半径映射：r = mInner · (a / amin)^p
       真实半长轴从土卫一 3.08R 到土卫八 59.09R 跨 19 倍，等比画装不下（最外侧要飞出画面），
       而对数压缩又会把 19 倍压成 1.16 倍 —— 8 颗卫星挤在一条窄环上，却按 84 倍的速度差
       各转各的，看上去就是「速度跟距离对不上」。
       所以改用幂律：p = 1 就是严格等比（等比的轨道半径 ↔ 等比的屏幕半径，开普勒关系在画面上
       直接成立），p 取「刚好把最外侧那颗放进 maxMoon」的值，可用空间越宽，p 越接近 1。
       速度侧不做任何缩放，仍是真实角速度 360/P（见 moonState），于是「近的快、远的慢」
       在比例上是自洽的。 */
    const amin = moons.reduce((s, m) => Math.min(s, m.ar), Infinity);
    const amax = moons.reduce((s, m) => Math.max(s, m.ar), 1);
    const q = amax / amin;
    const p = q > 1.001
      ? Math.max(0.12, Math.min(1, Math.log(maxMoon / mInner) / Math.log(q)))
      : 1;
    return moons.map((m, k) => {
      const st = moonState(m);
      const base = q > 1.001
        ? mInner * Math.pow(m.ar / amin, p)
        : mInner + (maxMoon - mInner) * 0.62;   // 单颗卫星（地球月球）没有比值可用，放在 62% 处
      return {
        n: m.n, e: m.e, c: m.c,
        rx: base * st.rf,                                   // 椭圆轨道：近点更近、远点更远
        a: st.ang,                                          // 真实轨道相位（海卫一取反）
        size: Math.max(1.8, Math.min(R * 0.24, R * m.mr * 2.4))   // 小卫星给个可见下限，别缩成看不见的点
      };
    });
  }

  /* 卫星在轨道圈上的真实位置：解开普勒方程，而不是「平黄经 + 一阶中心差」。
     平黄经 L = L0 + 360/P × 从 J2000 起的天数 → 平近点角 M = L − ϖ
     牛顿法解 E − e·sinE = M，再由 E 得真近点角 ν 和瞬时距离 r = a(1−e²)/(1+e·cosν)。
     好处是角速度在近点自动加快、远点放慢（开普勒第二定律），海卫二 e=0.75 尤其明显；
     原来只取一阶中心差，瞬时角速度最多会差 6%。
     海卫一是逆行卫星，角速度为负。时间用 simDay（真实时刻 + 快进量），打开就是今天的实际相位。

     屏幕角度 a = yaw − 真黄经：卫星轨道面≈黄道面，把黄经换算到当前相机方位后，
     卫星就会像真实那样随着太阳系整体旋转（而不是永远钉在屏幕水平方向）。 */
  function moonState(m) {
    const dir = m.retro ? -1 : 1;
    const e = m.e2 || 0;
    const L = (m.L0 + 360 * dir * simDay / m.P) % 360;
    let M = (L - m.w) * Math.PI / 180;
    const TWO_PI = Math.PI * 2;
    M = ((M % TWO_PI) + TWO_PI) % TWO_PI;
    let E = e < 0.8 ? M + e * Math.sin(M) : Math.PI;
    for (let i = 0; i < 8; i++) {
      const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= d;
      if (Math.abs(d) < 1e-9) break;
    }
    const nu = Math.atan2(Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E), Math.cos(E) - e);
    const rf = (1 - e * e) / (1 + e * Math.cos(nu));         // 瞬时距离 / 半长轴
    return { ang: yaw - (m.w * Math.PI / 180 + nu * dir), rf: rf };
  }

  /* ---------------- 土星环 ---------------- */
  function drawRing(sx, sy, R, front, sq) {
    const bands = ringBands('saturn_ring', 150);
    if (!bands) return;
    const r0 = R * 1.26, r1 = R * 2.30;
    const step = (r1 - r0) / bands.length;
    /* 环的前后两半必须用同一套颜色/透明度，否则上下会看出明显色差。
       远半圈压暗到 0.94，只是极轻微的远近差，肉眼几乎看不出来。 */
    const dim = front ? 1 : 0.94;
    for (let i = 0; i < bands.length; i++) {
      const col = bands[i];
      const rr = r0 + step * (i + 0.5);
      const a = col[3] * 0.52;
      if (a < 0.02) continue;
      ctx.strokeStyle = 'rgba(' + Math.min(255, (col[0] * 1.12 * dim) | 0) + ',' + Math.min(255, (col[1] * 1.02 * dim) | 0) + ',' + Math.min(255, (col[2] * 0.86 * dim) | 0) + ',' + a.toFixed(3) + ')';
      ctx.lineWidth = step * 1.05;
      ctx.beginPath();
      /* canvas 里 0→π 是屏幕下半圈（靠前、压在行星前面），π→2π 是上半圈（在行星后方），
         所以前段画 0→π、后段画 π→2π，配合调用先后才不会有「环穿到行星前面」的错位。 */
      ctx.ellipse(sx, sy, rr, Math.max(0.5, rr * sq), 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
      ctx.stroke();
    }
  }

  /* ---------------- 彗星 ---------------- */
  function drawComet(bd) {
    const c = bd.c, sx = bd.sx, sy = bd.sy, R = bd.R;
    let ux = sx - SUNPOS.sx, uy = sy - SUNPOS.sy;
    const ul = Math.hypot(ux, uy) || 1;
    ux /= ul; uy /= ul;
    const nx = -uy, ny = ux;

    const r = Math.max(0.12, bd.r);
    const act = Math.min(1, 1.35 / (r + 0.35));
    const tl = Math.min(150, 16 + 96 * act) * (0.55 + 0.45 * Math.min(1.6, Math.pow(zoom, 0.18)));

    if (tl > 6 && ul > 26) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      let g = ctx.createLinearGradient(sx, sy, sx + ux * tl, sy + uy * tl);
      g.addColorStop(0, 'rgba(186,230,255,' + (0.48 * act + 0.10).toFixed(3) + ')');
      g.addColorStop(0.45, 'rgba(120,190,255,' + (0.15 * act).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(90,150,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(sx + nx * 1.6, sy + ny * 1.6);
      ctx.lineTo(sx + ux * tl + nx * tl * 0.075, sy + uy * tl + ny * tl * 0.075);
      ctx.lineTo(sx + ux * tl - nx * tl * 0.075, sy + uy * tl - ny * tl * 0.075);
      ctx.lineTo(sx - nx * 1.6, sy - ny * 1.6);
      ctx.closePath(); ctx.fill();

      const cx2 = ux * 0.94 + nx * 0.17, cy2 = uy * 0.94 + ny * 0.17;
      const dl = tl * 0.60;
      g = ctx.createLinearGradient(sx, sy, sx + cx2 * dl, sy + cy2 * dl);
      g.addColorStop(0, 'rgba(255,246,226,' + (0.38 * act + 0.08).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,220,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(sx + nx * 1.4, sy + ny * 1.4);
      ctx.lineTo(sx + cx2 * dl + nx * dl * 0.10, sy + cy2 * dl + ny * dl * 0.10);
      ctx.lineTo(sx + cx2 * dl - nx * dl * 0.10, sy + cy2 * dl - ny * dl * 0.10);
      ctx.lineTo(sx - nx * 1.4, sy - ny * 1.4);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    const gg = ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.max(3.4, R * 3.2));
    gg.addColorStop(0, 'rgba(255,255,255,0.95)');
    gg.addColorStop(0.35, 'rgba(190,235,255,0.55)');
    gg.addColorStop(1, 'rgba(120,190,255,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(sx, sy, Math.max(3.4, R * 3.2), 0, 6.2832); ctx.fill();

    const nearSun = Math.hypot(sx - SUNPOS.sx, sy - SUNPOS.sy) < sunRnow * 1.35;
    if (!nearSun && (selectedName === c.name || zoom > 1.4)) {
      labelQueue.push({
        sx: sx, sy: sy, R: 5, text: (LANG === 'en' ? (c.short || c.en) : c.name), sub: null, fs: 8.5,
        sel: selectedName === c.name, prio: 3, tint: '100,190,255'
      });
    }
  }

  /* 名牌统一绘制：先画重要的（大行星），小的避让，绝不叠字 */
  function drawLabels() {
    if (!showNames) return;                // 「名字」关掉：一颗星的名字都不画
    labelQueue.sort((a, b) => (a.prio - b.prio) || (b.fs - a.fs));
    const mono = 'ui-monospace, Menlo, monospace';
    labelQueue.forEach(L => {
      const tw = Math.max(L.text.length * L.fs * 0.66, L.sub ? L.sub.length * 8.5 * 0.6 : 0);
      const cands = [
        [L.sx + L.R + 6, L.sy - L.R + 2],
        [L.sx - L.R - 6 - tw, L.sy - L.R + 2],
        [L.sx - tw / 2, L.sy - L.R - 8],
        [L.sx + L.R + 6, L.sy + L.R + L.fs]
      ];
      for (let c = 0; c < cands.length; c++) {
        if (!canLabel(cands[c][0], cands[c][1] - L.fs, tw, L.fs + 3)) continue;
        ctx.font = (L.sel ? '600 ' : '') + L.fs + 'px ' + mono;
        ctx.fillStyle = L.tint ? 'rgba(' + L.tint + ',' + (L.sel ? 0.92 : 0.50) + ')'
          : (L.sel ? 'rgba(190,232,255,0.95)' : 'rgba(198,212,238,0.62)');
        ctx.fillText(L.text, cands[c][0], cands[c][1]);
        if (L.sub) {
          ctx.font = '8.5px ' + mono;
          ctx.fillStyle = 'rgba(170,188,220,0.42)';
          ctx.fillText(L.sub, cands[c][0], cands[c][1] + 11);
        }
        break;
      }
    });
  }

  /* ---------------- 旅行者 1 / 2 号 ---------------- */
  function drawVoyagers() {
    VOYAGERS.forEach(v => {
      const pts = v.pts.map(q => {
        const r = Math.hypot(q[0], q[1], q[2]);
        const k = r > 1e-9 ? mapR(r) / r : 0;
        return proj(q[0] * k, q[1] * k, q[2] * k);
      });
      ctx.save();
      ctx.beginPath();
      ctx.rect(3, 3, W - 6, H - 6);
      ctx.clip();
      ctx.setLineDash([5, 6]);
      ctx.lineWidth = 0.85;
      ctx.strokeStyle = 'rgba(' + v.rgb + ',0.32)';
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i].sx, pts[i].sy); else ctx.lineTo(pts[i].sx, pts[i].sy);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      // 起点小圆点
      ctx.fillStyle = 'rgba(' + v.rgb + ',0.55)';
      ctx.beginPath(); ctx.arc(pts[0].sx, pts[0].sy, 2.2, 0, 6.2832); ctx.fill();
      ctx.restore();

      const lbl = (LANG === 'en' ? v.en : v.name) + ' · ' + v.dist + ' AU';
      let edge = null;
      const M = 14;
      for (let i = 1; i < pts.length; i++) {
        const A = pts[i - 1], B = pts[i];
        if (B.sx >= M && B.sx <= W - M && B.sy >= M && B.sy <= H - M) continue;
        // 求 A→B 与画面边框的交点
        let t = 1;
        if (B.sx < M && B.sx !== A.sx) t = Math.min(t, (M - A.sx) / (B.sx - A.sx));
        if (B.sx > W - M && B.sx !== A.sx) t = Math.min(t, (W - M - A.sx) / (B.sx - A.sx));
        if (B.sy < M && B.sy !== A.sy) t = Math.min(t, (M - A.sy) / (B.sy - A.sy));
        if (B.sy > H - M && B.sy !== A.sy) t = Math.min(t, (H - M - A.sy) / (B.sy - A.sy));
        if (t < 0) t = 0;
        edge = { sx: A.sx + (B.sx - A.sx) * t, sy: A.sy + (B.sy - A.sy) * t };
        break;
      }
      if (edge && showNames) {
        const fs = 8.5, tw = lbl.length * fs * 0.60;
        let lx = Math.max(8, Math.min(W - tw - 8, edge.sx - tw / 2));
        let ly = Math.max(26, Math.min(H - 26, edge.sy));
        // 和已有的标签错开
        for (let t = 0; t < 6; t++) {
          if (canLabel(lx, ly - 10, tw + 4, 13)) break;
          ly += (ly > H / 2) ? -16 : 16;
        }
        ctx.font = fs + 'px ui-monospace, Menlo, monospace';
        ctx.fillStyle = 'rgba(8,14,24,0.74)';
        ctx.fillRect(lx - 3, ly - 10, tw + 6, 13);
        ctx.fillStyle = 'rgba(' + v.rgb + ',0.85)';
        ctx.fillText(lbl, lx, ly);
      }
    });
  }

  /* ---------------- 点选 / 交互 ---------------- */
  function pick(px, py) {
    let best = null, bd = 1e9;
    bodies.forEach(b => {
      const hitR = Math.max(b.R * 1.5 + 9, 16);
      const d = Math.hypot(px - b.sx, py - b.sy);
      if (d < hitR && d < bd) { bd = d; best = b; }
    });
    return best;
  }

  canvas.addEventListener('contextmenu', e => e.preventDefault());

  canvas.addEventListener('pointerdown', e => {
    /* 双指进行中，第二根手指的 pointer 事件一律忽略：否则会和 pinch 抢状态，
       表现就是「两指明明张开了，画面却在转、放不大」。 */
    if (pinching || e.isPrimary === false) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    lastX = px; lastY = py; moved = 0; downT = Date.now();
    drag = true;
    optPan = (e.button === 2 || e.button === 1 || e.shiftKey);
    if (optPan) { tPanX = panX; tPanY = panY; }
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    if (!optPan) {
      const hit = pick(px, py);
      if (hit && hit.type === 'planet') {
        pressTimer = setTimeout(() => {
          if (moved < 12) {
            focusIdx = hit.i;
            targetZoom = focusZoomFor(hit.i);
            selectedName = hit.name;      // 长按放大时顺手选中：轨道高亮 + 信息卡跟着换
            renderInfo(hit.name);
          }
          pressTimer = null;
        }, 460);
      }
    }
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });

  canvas.addEventListener('pointermove', e => {
    if (pinching || e.isPrimary === false) return;   // 双指缩放期间不旋转视角
    if (!drag) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    const dx = px - lastX, dy = py - lastY;
    lastX = px; lastY = py;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 10 && pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    if (optPan) {
      panX += dx; panY += dy; tPanX = panX; tPanY = panY;
      focusIdx = null;
    } else {
      yaw -= dx * 0.0055;
      pitch = Math.max(0.05, Math.min(1.50, pitch + dy * 0.0052));
    }
    lastInteract = Date.now();
  });

  canvas.addEventListener('pointerup', e => {
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    if (pinching) { drag = false; optPan = false; moved = 999; return; }   // 双指结束别当成点击
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    const wasTap = moved < 9 && Date.now() - downT < 420 && !optPan;
    drag = false; optPan = false;
    lastInteract = Date.now();
    if (!wasTap) return;
    const hit = pick(px, py);
    if (hit) {
      if (hit.type === 'sun') openPlanetDetail('太阳');
      else if (hit.type === 'comet') { selectedName = hit.name; renderInfo(hit.name); }
      else openPlanetDetail(hit.name);
    } else {
      focusIdx = null;
      targetZoom = fitZoom(INIT_AU);
      tPanX = 0; tPanY = 0;
    }
  });

  canvas.addEventListener('pointercancel', () => {
    drag = false; optPan = false;
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
  });

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    zoom = Math.max(ZMIN, Math.min(ZMAX, zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
    targetZoom = null;
    lastInteract = Date.now();
  }, { passive: false });

  canvas.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      drag = false;
      pinching = true;
      optPan = false;
      moved = 999;                 // 双指手势不参与「点击选星」
      targetZoom = null;           // 接管变焦，取消自动追焦
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
      if (e.cancelable) e.preventDefault();
      pinchD = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      const r = canvas.getBoundingClientRect();
      pinchCX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;
      pinchCY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
    }
  }, { passive: false });

  /* 双指：以中点为锚点缩放 + 平移（太阳系中心可移动） */
  canvas.addEventListener('touchmove', e => {
    if (e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const r = canvas.getBoundingClientRect();
    const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;   // 画布内坐标
    const my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
    if (pinchD > 0) {
      /* 指尖距离比 → 指数缩放：两指张开一点点也能明显变大（1.12 次幂），
         同时把起始距离下限钳住，避免两指刚搭上来时的抖动被放大。 */
      const ratio = d / Math.max(12, pinchD);
      const nz = Math.max(ZMIN, Math.min(ZMAX, zoom * Math.pow(ratio, 1.12)));
      const rk = nz / zoom;
      // 以双指中点为锚点：中点下的天体位置保持不动
      panX = mx - cx - (mx - cx - panX) * rk + (mx - pinchCX);
      panY = my - cy - (my - cy - panY) * rk + (my - pinchCY);
      zoom = nz;
      tPanX = panX; tPanY = panY;
      targetZoom = null;
      focusIdx = null;
    }
    pinchD = d; pinchCX = mx; pinchCY = my;
    lastInteract = Date.now();
  }, { passive: false });

  canvas.addEventListener('touchend', e => {
    if (e.touches.length < 2) { pinchD = 0; pinching = false; }
  }, { passive: true });

  /* ---------------- 调试钩子 ---------------- */
  window.__solarTest = {
    focus: i => {
      focusIdx = i; targetZoom = focusZoomFor(i);
      if (PLANETS[i]) { selectedName = PLANETS[i].name; renderInfo(PLANETS[i].name); }
    },
    reset: () => { focusIdx = null; targetZoom = fitZoom(INIT_AU); tPanX = 0; tPanY = 0; },
    scale: m => setScaleMode(m),
    layer: (k, v) => { if (k === 'comet') showComets = v; if (k === 'voyager') showVoyagers = v; paintChips(); },
    set: (o) => {
      if (o.yaw !== undefined) yaw = o.yaw;
      if (o.pitch !== undefined) pitch = o.pitch;
      if (o.zoom !== undefined) { zoom = o.zoom; targetZoom = null; }
      if (o.panX !== undefined) { panX = o.panX; tPanX = o.panX; }
      if (o.panY !== undefined) { panY = o.panY; tPanY = o.panY; }
    },
    time: r => { solarDayRate = r; simExtra = 0; simDay = nowDay(); paintChips(); },
    /* 调试/自检用：读某颗行星全部卫星的当前轨道相位（°），可用来核对角速度是否等于 360/P */
    moons: name => (MOONS[name] || []).map(m => ({
      n: m.n, P: m.P,
      deg: +((((moonState(m).ang * 180 / Math.PI) % 360) + 360) % 360).toFixed(4)
    })),
    setDay: d => { solarDayRate = 0; simExtra = d - nowDay(); simDay = d; },
    state: () => ({
      zoom: +zoom.toFixed(2), pitch: +pitch.toFixed(2), yaw: +yaw.toFixed(2),
      pan: { x: Math.round(panX), y: Math.round(panY) }, focusIdx,
      rate: solarDayRate, simDay: +simDay.toFixed(5), extra: +simExtra.toFixed(5),
      bodies: bodies.map(b => ({ n: b.name, t: b.type, sx: Math.round(b.sx), sy: Math.round(b.sy), R: +b.R.toFixed(1), d: +b.depth.toFixed(3) }))
    })
  };

  _solarTexRedraw = function () { _sprCache.clear(); };
  if (!_mwImg) loadMilkyway();

  window.__solarRefreshChips = paintChips;   // 时间线拖动后刷新「时间」药丸
  paintChips();
  draw();
}

/* 银河全景贴图（Solar System Scope 2K 星空全景，CC BY 4.0） */
let _mwImg = null, _mwTried = false;
function loadMilkyway() {
  if (_mwTried) return _mwImg;
  _mwTried = true;
  const src = (typeof SOLAR_TEXTURES !== 'undefined' && SOLAR_TEXTURES) ? SOLAR_TEXTURES.milkyway : null;
  if (!src) return null;
  const im = new Image();
  im.onload = function () { _mwImg = im; };
  im.src = src;
  return null;
}

// ============ 行星特写（点击后弹出 3D 模型 + 卫星）============
function openPlanetDetail(name) {
  solarMode = 'planet';
  currentSolarBody = name;
  const isSun = name === '太阳';
  const p = isSun ? SUN : PLANETS.find(x => x.name === name);
  if (!p) return;
  const g = isSun ? SUN_GALLERY : (PLANET_GALLERY[p.name] || null);
  // 英文翻译数据
  const pe = (!isSun && LANG==='en') ? (PLANET_EN[p.name] || null) : null;
  const se = (isSun && LANG==='en') ? SUN_EN : null;
  // 图文资料（stats 数值 / 图集图注 / 卫星专题）英文
  const ge = (LANG==='en' && typeof GALLERY_EN !== 'undefined') ? (GALLERY_EN[isSun ? '太阳' : p.name] || null) : null;
  // 构建图文资料区 HTML
  let docHTML = '';
  if (g) {
    // 星球真实完整全貌照（首屏大图，一眼看清真实模样）
    if (g.hero) {
      const heroTitle = LANG==='en' ? ((pe&&pe.hero&&pe.hero.title) || (se&&se.hero&&se.hero.title) || g.hero.title) : g.hero.title;
      const heroDesc = LANG==='en' ? ((pe&&pe.hero&&pe.hero.desc) || (se&&se.hero&&se.hero.desc) || g.hero.desc) : g.hero.desc;
      docHTML += `
        <div class="pd-hero">
          <img src="${g.hero.img}" loading="eager" onerror="this.style.display='none'">
          <div class="pd-hero-cap"><b>${heroTitle}</b><span class="nasa">${t('NASA 真实照片','NASA photo')}</span></div>
          <div class="pd-hero-desc">${heroDesc}</div>
        </div>`;
    }
    // 总述（开场白）
    if (g.intro) docHTML += `<div class="pd-intro">${LANG==='en' ? ((pe&&pe.intro)||(se&&se.intro)||g.intro) : g.intro}</div>`;
    // 数据速览
    docHTML += `<div class="pd-stats">`;
    g.stats.forEach(s => {
      const k = LANG==='en' ? (STATS_KEY_EN[s[0]] || s[0]) : s[0];
      const v = (LANG==='en' && ge && ge.stats && ge.stats[s[0]]) || s[1];
      docHTML += `<div class="pd-stat"><div class="k">${k}</div><div class="v">${v}</div></div>`;
    });
    docHTML += `</div>`;
    // 精选图集（标题/描述英文缺失时回退中文）
    g.gallery.forEach((item, gi) => {
      const gel = (LANG==='en' && ge && ge.gallery && ge.gallery[gi]) || null;
      const gTitle = (gel && gel.title) || item.title;
      const gDesc = (gel && gel.desc) || item.desc;
      docHTML += `
        <div class="pd-card">
          <img class="pd-img" src="${item.img}" loading="lazy" onerror="this.style.display='none'">
          <div class="pd-body">
            <div class="pd-title">${gTitle}<span class="nasa">NASA</span></div>
            <div class="pd-desc">${gDesc}</div>
          </div>
        </div>`;
    });
    // 卫星专题
    if (g.moons) {
      const gm = (LANG==='en' && ge && ge.moons) || null;
      const mTitle = (gm && gm.title) || g.moons.title;
      const mDesc = (gm && gm.desc) || g.moons.desc;
      const mImgTitle = (gm && gm.imgTitle) || g.moons.imgTitle;
      const mImgDesc = (gm && gm.imgDesc) || g.moons.imgDesc;
      docHTML += `
        <div class="pd-moon">
          <div class="pm-title">🌙 ${mTitle}</div>
          <div class="pm-desc">${mDesc}</div>
          <img class="pm-img" src="${g.moons.img}" loading="lazy" onerror="this.style.display='none'">
          <div class="pm-img-title">${mImgTitle}</div>
          <div class="pm-img-desc">${mImgDesc}</div>
        </div>`;
    }
    // 冷知识
    if (g.facts && g.facts.length) {
      const facts = (LANG==='en' && (pe&&pe.facts || se&&se.facts)) ? (pe&&pe.facts || se&&se.facts) : g.facts;
      docHTML += `<div class="pd-facts"><div class="pf-title">${t('💡 你知道吗','💡 Did you know?')}</div>`;
      facts.forEach(f => { docHTML += `<div class="pf-item">${f}</div>`; });
      docHTML += `</div>`;
    }
  }

  const dn = LANG==='en' ? ((pe&&pe.en) || p.en) : p.name;
  const zv = document.getElementById('zoom-view');
  zv.innerHTML = `
    <div class="pd-back" onclick="backToSolarOverview()"><span class="pb-ar">‹</span>${t('返回','Back')}</div>
    <div class="zoom-top">
      <div class="back-btn" onclick="backToSolarOverview()">‹</div>
      <div class="zoom-title">
        <div class="t1">${dn} ${(isSun || LANG==='en') ? '' : p.en}</div>
        <div class="t2">${isSun ? t('恒星','Star') : t('行星','Planet')} · ${t('真实照片与图文资料','photos & facts')}</div>
      </div>
    </div>
    <div class="planet-doc">
      ${docHTML || `<div class="info-card"><div class="plain">${LANG==='en' ? (pe?pe.fact:p.fact) : p.fact}</div></div>`}
    </div>
  `;
}

function backToSolarOverview() {
  /* 如果这颗星球是在全屏里点开的，返回总览后继续全屏，别把人踢出去 */
  pendingSolarFs = document.body.classList.contains('solar-fs-on');
  openSolarView();
}

// 颜色工具：hex -> rgba / rgb
function hexToRgb(hex) {
  const h = hex.replace('#','');
  return { r: parseInt(h.substring(0,2),16), g: parseInt(h.substring(2,4),16), b: parseInt(h.substring(4,6),16) };
}
function hexToRgba(hex, a) {
  const c = hexToRgb(hex);
  return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')';
}

function destroySolarScene() {
  if (solarAnimId) { cancelAnimationFrame(solarAnimId); solarAnimId = null; }
  // 离开太阳系时把全屏状态一起收掉，否则回到周期表还会停留在「无状态栏 + 顶栏隐藏」
  try {
    document.body.classList.remove('solar-fs-on');
    const w = document.getElementById('canvas-wrap');
    if (w) w.classList.remove('solar-fs');
    if (window.Android && typeof Android.setImmersive === 'function') Android.setImmersive(false);
  } catch (_) {}
}
