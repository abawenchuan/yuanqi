/* ============================================================
   太阳系 · 真实比例视图（菜单二）
   ============================================================
   与「经典版」（源起引擎）的区别：
   · 真透视相机：带 FOV 的针孔投影，近大远小是严格的光学透视，不是示意；
   · 真实距离：1 AU = 1.496 亿公里，严格线性，不压缩；
   · 真实大小：太阳 69.6 万公里半径、地球 6378 公里……同一比例尺；
   · 所以在全景里行星小到不足 1 像素（显示为光点标记，选中飞过去后
     恢复严格真实大小）——「太空是空的」本身就是这个视图要展示的事实。
   · 卫星、彗星同样按真实轨道走：卫星绕母行星（真实轨道半径倍数），
     彗星走扁长的斜椭圆（真实轨道要素 + 真实过近日点时刻）。
   复用 solar.js 的全局资产：PLANETS / SUN / sphereSprite / solarTex /
   ringBands / nowDay / loadMilkyway 等。
   ============================================================ */

const AU_KM    = 149597870.7;        // 1 天文单位（公里）
const SUN_R_KM = 696340;             // 太阳半径
const C_KM_S   = 299792.458;         // 光速

/* 行星真实半径（km）与外观（贴图/轴倾角/大气色，取自源起 LOOK 表） */
const TV_LOOK = {
  '水星':   { tex:'mercury', tilt:0.05, atmo:null,          bright:1.05 },
  '金星':   { tex:'venus',   tilt:3.06, atmo:[240,205,140], bright:1.0  },
  '地球':   { tex:'earth_day', tilt:0.41, atmo:[95,160,235], bright:1.12, cloud:'earth_clouds', cloudAmt:0.96, night:'earth_night' },
  '火星':   { tex:'mars',    tilt:0.44, atmo:[210,140,110], bright:1.08 },
  /* 木星：贴图本身很亮（云带高光到 254 就过曝成一片白，红褐带的层次全糊掉），
     bright 从 1.00 压到 0.88 —— 实测圆盘平均亮度 186 → 164、峰值 254 → 224，
     高光不再削顶，云带能看出层次。别压更低：0.80 以下会发闷，跟土星比像蒙了灰。 */
  '木星':   { tex:'jupiter', tilt:0.05, atmo:[235,205,165], bright:0.88 },
  '土星':   { tex:'saturn',  tilt:0.47, atmo:[236,220,178], bright:0.92, ring:true },
  '天王星': { tex:'uranus',  tilt:1.71, atmo:[150,215,225], bright:1.0  },
  '海王星': { tex:'neptune', tilt:0.49, atmo:[85,130,230],  bright:1.08 },
  '谷神星': { tex:'ceres',   tilt:0.07, atmo:null,          bright:1.02 },
  /* 冥王星自转轴倾角 122.5°。这里的 tilt 是「屏幕上轴倒向哪边」，超过 90° 就等于把南极朝上 ——
     而冥王星 1989 年过近日点后正是北半球夏季（此刻太阳直射北纬 40° 上下），
     New Horizons 也只拍到了北半球。所以按 180° − 122.5° = 57.5° = 1.00 rad 画，
     让北极朝向我们：几何上等价，看到的却是真实拍到的那半边。
     2026-12 追加 viewLat=0.35：新视野号全球图整个南半球是极夜无影像、用赤道纹理模糊填充的，
     仅 tilt 会让视线中心仍落在赤道（v=0.5），正面带上大片模糊区。把视线中心抬到北纬20°，
     清晰的心形斯普特尼克平原转到正面、模糊南半球压到下缘。 */
  '冥王星': { tex:'pluto',   tilt:1.00, viewLat:0.35, atmo:[190,200,225], bright:1.10 }
};
const TV_R = {};                        // 行星真实半径 km
PLANETS.forEach(p => { TV_R[p.name] = p.dkm / 2; });

/* ============================================================
   时间倍速
   实时速度下行星 24 小时才转一圈，肉眼根本看不出动 —— 这是物理正确，不是坏了。
   想看转动就把时间倍速放大：位置和自转一起走，两者始终自洽。0 = 实时。
   挂在文件顶层而不是初始化函数里，是因为 tvMoonWorld 这类顶层辅助函数也要用它。
   ============================================================ */
const TV_RATES = [0, 600, 3600, 86400];
let tvRate = 0;              // 每秒前进多少秒（0 = 实时锁系统时钟）
let tvExtra = 0;             // 倍速累积出来的天数
function tvDay() { return nowDay() + (tvRate ? tvExtra : 0); }

/* ============================================================
   卫星（与经典版同一套数据）
   ar = 轨道半长轴 / 行星半径（真实倍数；月球就是 60.3 倍地球半径）
   mr = 卫星半径 / 行星半径
   P  = 公转周期（天）        L0 = J2000 平黄经（°）
   w  = 近点经度（°）         e2 = 偏心率
   retro = 逆行（海卫一）
   ============================================================ */
const TV_MOONS = {
  /* 月球：等距圆柱贴图的 0° 经线不在图像正中，直接铺上去会锁成「背面朝人」（全是环形山）。
     spin0 = 逐档截图比对出来的零点校正（0.42 时正对 Mare Imbrium / Serenitatis 那片月海） */
  '地球': [{ n: '月球', e: 'MOON', ar: 60.3, mr: 0.273, P: 27.321582, L0: 218.316, w: 83.23, e2: 0.0554, c: '#cfcfcf', tex: 'sat_moon', spin0: 0.42 }],
  '火星': [{ n: '火卫一', e: 'PHOBOS', ar: 2.76, mr: 0.0035, P: 0.318910, L0: 215.2, w: 25.5, e2: 0.015, c: '#b8a98f', tex: 'sat_phobos', bright: 1.30 },
           { n: '火卫二', e: 'DEIMOS', ar: 6.92, mr: 0.0020, P: 1.262441, L0: 259.3, w: 54.3, e2: 0.0002, c: '#a89880', tex: 'sat_deimos' }],
  '木星': [{ n: '木卫五', e: 'AMALTHEA', ar: 2.54, mr: 0.0012, P: 0.498179, L0: 143.0, w: 130.0, e2: 0.0032, c: '#a8896f', tex: 'sat_amalthea' },
           { n: '木卫一', e: 'IO', ar: 5.90, mr: 0.026, P: 1.769138, L0: 106.07719, w: 49.1, e2: 0.004, c: '#e8d27a', tex: 'sat_io', bright: 1.06 },
           { n: '木卫二', e: 'EUROPA', ar: 9.38, mr: 0.022, P: 3.551181, L0: 175.73161, w: 229.0, e2: 0.009, c: '#d8ccb8', tex: 'sat_europa', bright: 1.08 },
           { n: '木卫三', e: 'GANYMEDE', ar: 14.97, mr: 0.037, P: 7.154553, L0: 120.55883, w: 256.8, e2: 0.001, c: '#b8a888', tex: 'sat_ganymede', bright: 1.06 },
           { n: '木卫四', e: 'CALLISTO', ar: 26.33, mr: 0.034, P: 16.689017, L0: 84.44459, w: 352.9, e2: 0.007, c: '#988878', tex: 'sat_callisto', bright: 1.12 }],
  /* 土星的主要卫星全用 Cassini/Voyager 拼接的官方全球马赛克（satmaps.js），
     不再程序化画坑 —— 那是「像不像」和「是不是」的差别 */
  '土星': [{ n: '土卫一', e: 'MIMAS', ar: 3.08, mr: 0.0033, P: 0.942422, L0: 127.6, w: 160.5, e2: 0.0196, c: '#b6b2ac', tex: 'sat_mimas', bright: 1.24 },
           { n: '土卫二', e: 'ENCELADUS', ar: 3.95, mr: 0.0042, P: 1.370218, L0: 200.3, w: 120.0, e2: 0.0047, c: '#eef3f6', tex: 'sat_enceladus', bright: 1.30 },
           { n: '土卫三', e: 'TETHYS', ar: 4.89, mr: 0.0088, P: 1.887802, L0: 285.3, w: 222.0, e2: 0.0001, c: '#d8dde1', tex: 'sat_tethys', bright: 1.20 },
           { n: '土卫四', e: 'DIONE', ar: 6.26, mr: 0.0093, P: 2.736915, L0: 254.7, w: 341.0, e2: 0.0022, c: '#cbd0d5', tex: 'sat_dione', bright: 1.14 },
           { n: '土卫五', e: 'RHEA', ar: 8.74, mr: 0.0127, P: 4.517500, L0: 359.2, w: 20.0, e2: 0.0010, c: '#c4c8cd', tex: 'sat_rhea', bright: 1.10 },
           { n: '土卫六', e: 'TITAN', ar: 20.27, mr: 0.0427, P: 15.945448, L0: 11.902, w: 208.592, e2: 0.029, c: '#d8a860', tex: 'sat_titan', bright: 1.10 },
           { n: '土卫七', e: 'HYPERION', ar: 24.58, mr: 0.0022, P: 21.276609, L0: 191.6, w: 60.0, e2: 0.1230, c: '#a89b86', tex: 'sat_hyperion' },
           { n: '土卫八', e: 'IAPETUS', ar: 59.09, mr: 0.0122, P: 79.3215, L0: 275.9, w: 250.0, e2: 0.0286, c: '#8b8175', tex: 'sat_iapetus', bright: 1.14 }],
  /* 天卫的全球图只有南半球有实拍（Voyager 2 1986 年飞掠时太阳照南半球），
     北半球从未被拍到 —— 贴图里那半是用南半球镜像补的，颜色/反照率是真的 */
  '天王星': [{ n: '天卫五', e: 'MIRANDA', ar: 5.08, mr: 0.0092, P: 1.413479, L0: 306.0, w: 155.0, e2: 0.0013, c: '#bcc5cb', tex: 'sat_miranda', bright: 1.16 },
             { n: '天卫一', e: 'ARIEL', ar: 7.47, mr: 0.0227, P: 2.520379, L0: 46.0, w: 115.0, e2: 0.0012, c: '#ccd5db', tex: 'sat_ariel', bright: 1.16 },
             { n: '天卫二', e: 'UMBRIEL', ar: 10.41, mr: 0.0229, P: 4.144177, L0: 174.0, w: 85.0, e2: 0.0039, c: '#8f939a', tex: 'sat_umbriel', bright: 1.20 },
             { n: '天卫三', e: 'TITANIA', ar: 17.07, mr: 0.0309, P: 8.705869, L0: 281.6, w: 213.5, e2: 0.002, c: '#c8d0d8', tex: 'sat_titania', bright: 1.14 },
             { n: '天卫四', e: 'OBERON', ar: 22.83, mr: 0.0298, P: 13.463239, L0: 141.0, w: 80.0, e2: 0.0014, c: '#a9afb7', tex: 'sat_oberon', bright: 1.16 }],
  '海王星': [{ n: '海卫八', e: 'PROTEUS', ar: 4.75, mr: 0.0085, P: 1.122315, L0: 26.0, w: 200.0, e2: 0.0005, c: '#8d8b88', tex: 'sat_proteus' },
             { n: '海卫一', e: 'TRITON', ar: 14.33, mr: 0.0546, P: 5.876854, L0: 240.7909, w: 248.5342, e2: 0.00001, retro: true, c: '#d8ccc0', tex: 'sat_triton', bright: 1.18 },
             { n: '海卫二', e: 'NEREID', ar: 222.6, mr: 0.0069, P: 360.136, L0: 337.0, w: 320.0, e2: 0.7507, c: '#9a958e' }],
  /* 卡戎与冥王星互相潮汐锁定：公转周期 = 冥王星自转周期 = 6.3872 天，
     所以卡戎永远悬在冥王星同一片地表上方（L0 取冥王星 W0 + 180°，即正对另一侧）。
     半长轴 19,591 km = 冥王星半径的 16.5 倍，半径比 606 / 1188.3 —— 大到两者绕体外质心互转。 */
  '冥王星': [{ n: '卡戎', e: 'CHARON', ar: 16.487, mr: 0.5100, P: 6.387230, L0: 122.695, w: 0, e2: 0.0002,
               c: '#a9a49c', tex: 'charon', viewLat: 0.35, bright: 1.12 }]
};

/* 卫星名 → { m, parent }；顺带算出每颗的真实半径 */
const TV_MOON_OF = {};
/* 只有旅行者号单面/局部照片的卫星：正面是真实影像，未拍到的部分做了模糊处理 */
const TV_PARTIAL_MOONS = new Set(['天卫五','天卫一','天卫二','天卫三','天卫四','海卫一']);
Object.keys(TV_MOONS).forEach(pn => {
  TV_MOONS[pn].forEach(m => {
    m.rKm = m.mr * TV_R[pn];
    /* 没有实拍贴图的卫星挂一张程序化贴图（键名 p_xxx），
       由 tvEnsureProcTex 在空闲时生成并注册进 SOLAR_TEXTURES */
    if (!m.tex) m.tex = 'p_' + String(m.e || m.n).toLowerCase();
    TV_MOON_OF[m.n] = { m: m, parent: pn };
  });
});

/* ============================================================
   卫星的真实形状（三轴尺寸，单位 km）
   ------------------------------------------------------------
   直径只有几百公里的小卫星，内部引力压不过岩石强度，都是"土豆"：
   按 JPL / IAU 公布的三轴尺寸建模，而不是一律画成正球。
   数据依次为 最长轴 x / 极轴 y / 中间轴 z（±15 km 量级的不确定度）。
   已经圆掉的（土卫一~土卫五、天卫、木卫一~四、月球、土卫六、海卫一）
   不列在这里 —— 它们确实接近球形，保持球体才是对的。
   p = 2 椭球，p = 4 接近多面体（棱面明显的那种）
   f = 局部起伏：x/y/z 是体坐标下的单位方向，a 振幅（负=凹），k 集中度
   ============================================================ */
const TV_SHAPE = {
  /* 火卫一 27×22×18 km：Stickney 坑直径 9 km，几乎把它凿穿。
     p 取 2（椭球）不是 4：p=4 会在棱面交界处留一道硬折线，
     贴了真实地形之后那道折线比「不够有棱角」更扎眼。 */
  PHOBOS: { x: 27.0, y: 18.0, z: 22.0, p: 2.2, rough: 1.0, f: [
    { x: 0.94, y: -0.20, z: 0.28, a: -0.17, k: 3 },
    { x: -0.62, y: 0.52, z: -0.58, a: 0.06, k: 3 },
    { x: -0.20, y: 0.90, z: 0.38, a: -0.05, k: 5 }] },

  /* 火卫二 15×12.2×10.4 km：比火卫一圆润，表面被风化层填平 */
  DEIMOS: { x: 15.0, y: 10.4, z: 12.2, p: 2, rough: 0.6, f: [
    { x: 0.88, y: -0.42, z: 0.22, a: -0.06, k: 2 },
    { x: -0.70, y: 0.62, z: -0.35, a: -0.045, k: 3 }] },

  /* 木卫五 250×146×128 km：太阳系最细长的大卫星之一，Gaea 坑 80 km */
  AMALTHEA: { x: 250, y: 128, z: 146, p: 2, rough: 2.0, f: [
    { x: 0.86, y: 0.40, z: 0.32, a: -0.15, k: 3 },
    { x: -0.70, y: -0.66, z: -0.28, a: 0.10, k: 2 },
    { x: 0.06, y: -0.96, z: 0.28, a: -0.08, k: 4 }] },

  /* 土卫七 360×280×225 km：海绵状 —— 表面全是撞出来的深坑和缺口 */
  HYPERION: { x: 360, y: 225, z: 280, p: 2, rough: 3.0, f: [
    { x: 0.95, y: 0.20, z: 0.24, a: -0.20, k: 2 },
    { x: -0.42, y: 0.88, z: -0.22, a: -0.15, k: 3 },
    { x: 0.18, y: -0.94, z: 0.30, a: -0.13, k: 2 },
    { x: -0.86, y: -0.34, z: 0.38, a: -0.11, k: 4 },
    { x: 0.34, y: 0.66, z: -0.67, a: -0.10, k: 6 },
    { x: 0.62, y: 0.78, z: 0.06, a: -0.13, k: 7 },
    { x: 0.04, y: 0.99, z: 0.14, a: -0.14, k: 2 },
    { x: -0.58, y: -0.80, z: 0.12, a: -0.11, k: 6 },
    { x: 0.52, y: -0.36, z: -0.78, a: 0.08, k: 3 }] },

  /* 海卫八 440×416×404 km：已到"自引力还搓不圆"的极限，像个带棱的方石；
     Pharos 坑约 230 km 宽，坑缘比坑底高 10 km */
  PROTEUS: { x: 440, y: 404, z: 416, p: 4, rough: 1.6, f: [
    { x: 0.52, y: -0.80, z: 0.28, a: -0.09, k: 4 },
    { x: -0.86, y: 0.10, z: -0.48, a: -0.05, k: 3 }] },

  /* 海卫二 357×340×314 km */
  NEREID: { x: 357, y: 314, z: 340, p: 2, rough: 1.2, f: [
    { x: 0.90, y: 0.28, z: 0.32, a: -0.07, k: 3 },
    { x: -0.66, y: -0.72, z: -0.22, a: 0.055, k: 2 }] }
};
/* 换算成渲染用的归一化三轴（最长轴 = 1） */
Object.keys(TV_SHAPE).forEach(k => {
  const s = TV_SHAPE[k], L = s.x;
  s.a = 1; s.b = s.y / L; s.c = s.z / L;
});

/* ============================================================
   彗星（真实轨道要素 + 真实近日点时刻）
   q    = 近日点距离（AU）      e    = 偏心率
   inc  = 轨道倾角（°）         argp = 近日点幅角（°）
   node = 升交点经度（°）       P    = 公转周期（年）
   Tp   = 最近一次过近日点的日期 rKm  = 彗核半径（公里）
   ——彗星轨道比行星扁得多，而且大多是斜的（哈雷还是逆行的），
      所以在真实比例里会看到一条条细长的椭圆和黄道圆盘交叉。
   ============================================================ */
const TV_COMETS = [
  { n: '哈雷彗星', sn: '哈雷', en: '1P/HALLEY', q: 0.5856, e: 0.9671, inc: 162.26, argp: 111.33, node: 58.42, P: 75.32, Tp: '1986-02-09', rKm: 5.5, c: '#a9dcff',
    fact: '最著名的周期彗星，平均 76 年回归一次。轨道是逆行的大椭圆（倾角 162°）：远日点在海王星之外，近日点却跑进金星轨道以内。1986 年乔托号飞掠时拍到它的彗核——一块 15×8 公里、比煤还黑（反照率约 4%）的脏雪球。下一次回归要等到 2061 年。' },
  { n: '恩克彗星', sn: '恩克', en: '2P/ENCKE', q: 0.3360, e: 0.8483, inc: 11.78, argp: 186.54, node: 334.60, P: 3.30, Tp: '2023-10-22', rKm: 2.4, c: '#a9dcff',
    fact: '回归最快的彗星，3.3 年绕太阳一圈。它是金牛座流星雨的母体——每年 10 月底到 11 月初，地球穿过它留下的尘埃带就下起流星雨。它的轨道还在逐年缩小，最终可能撞向太阳或彻底瓦解。' },
  { n: '斯威夫特-塔特尔彗星', sn: '斯威夫特', en: '109P/SWIFT-TUTTLE', q: 0.9595, e: 0.9636, inc: 113.45, argp: 152.98, node: 139.38, P: 133.28, Tp: '1992-12-12', rKm: 13, c: '#a9dcff',
    fact: '英仙座流星雨的母体。彗核直径约 26 公里，是已知最大的近地天体之一——它每次回归都往轨道上撒一层碎屑，地球每年 8 月穿过时就是英仙座流星雨。' },
  { n: '坦普尔-塔特尔彗星', sn: '坦普尔', en: '55P/TEMPEL-TUTTLE', q: 0.9766, e: 0.9055, inc: 162.49, argp: 172.50, node: 235.27, P: 33.24, Tp: '1998-02-28', rKm: 1.8, c: '#a9dcff',
    fact: '狮子座流星雨的母体。1999 年和 2001 年回归时，地球正好穿过它密集的尘埃带，出现每小时上千颗的流星暴——那是 20 世纪最壮观的流星雨。' },
  { n: '67P 彗星', sn: '67P', en: '67P/CHURYUMOV-GERASIMENKO', q: 1.2432, e: 0.6410, inc: 7.04, argp: 12.80, node: 50.15, P: 6.45, Tp: '2015-08-13', rKm: 2.0, c: '#a9dcff',
    fact: '罗塞塔号（Rosetta）2014 年伴飞的彗星，人类第一次把探测器送上彗核、第一次在彗星上着陆（菲莱着陆器）。它的形状像一只橡皮鸭，是两块天体缓慢粘合而成。' },
  { n: '维尔特二号', sn: '维尔特2', en: '81P/WILD 2', q: 1.5980, e: 0.5374, inc: 3.24, argp: 41.80, node: 136.11, P: 6.41, Tp: '2015-07-20', rKm: 2.0, c: '#a9dcff',
    fact: '星尘号（Stardust）2004 年穿越它的彗发，把彗星尘埃装进气凝胶带回地球——那是人类第一次拿到彗星物质样本，里面含有氨基酸。' },
  { n: '哈特雷二号', sn: '哈特雷2', en: '103P/HARTLEY 2', q: 1.0585, e: 0.6947, inc: 13.62, argp: 181.20, node: 219.76, P: 6.47, Tp: '2017-04-20', rKm: 1.0, c: '#a9dcff',
    fact: '深度撞击号（EPOXI 任务）2010 年从它身边 700 公里掠过，拍到一颗花生形的彗核，正在喷出干冰颗粒。它的彗核只有 2 公里长，自转还不到 19 小时。' },
  { n: '海尔-波普彗星', sn: '海尔-波普', en: 'C/1995 O1', q: 0.9141, e: 0.99511, inc: 89.43, argp: 130.59, node: 282.47, P: 2534, Tp: '1997-04-01', rKm: 30, c: '#bfe6ff',
    fact: '20 世纪最壮观的彗星之一：1997 年肉眼可见长达 18 个月。彗核直径约 60 公里，是哈雷彗星的 5 倍——这么大的彗核才撑得起那么亮的彗发。它下一次回归要等 4000 多年后。' },
  { n: '百武彗星', sn: '百武', en: 'C/1996 B2', q: 0.2302, e: 0.99986, inc: 124.92, argp: 130.17, node: 188.06, P: 70000, Tp: '1996-05-01', rKm: 2.0, c: '#a9dcff',
    fact: '1996 年 3 月从地球旁只有 0.1 AU 的地方掠过，彗尾横跨 80° 天空。人类第一次在彗星上探测到 X 射线辐射——彗发里的气体和太阳风碰撞会发光。' },
  { n: '麦克诺特彗星', sn: '麦克诺特', en: 'C/2006 P1', q: 0.1708, e: 0.99992, inc: 77.83, argp: 155.98, node: 267.41, P: 92000, Tp: '2007-01-12', rKm: 10, c: '#bfe6ff',
    fact: '40 年来最亮的彗星：2007 年 1 月它贴着太阳飞过近日点，南半球白天都能看到它。SOHO 卫星还拍到它的彗尾被太阳风整条吹断、又重新长出来的过程。' },
  { n: '池谷-关彗星', sn: '池谷-关', en: 'C/1965 S1', q: 0.00778, e: 0.999915, inc: 141.86, argp: 69.05, node: 346.90, P: 880, Tp: '1965-10-21', rKm: 5, c: '#ffd9b0',
    fact: '克鲁兹族掠日彗星：近日点只有 0.0078 AU（78 万公里），等于从太阳表面擦过去，穿过上千万度的日冕还活了下来。1965 年它亮度达到 -10 等，白天抬头就能看见，几天后彗核裂成了两块。' },
  { n: '马赫霍尔茨彗星', sn: '马赫霍尔茨', en: '96P/MACHHOLZ', q: 0.1237, e: 0.9585, inc: 58.19, argp: 14.75, node: 94.35, P: 5.29, Tp: '2023-01-31', rKm: 3.2, c: '#a9dcff',
    fact: '极短周期彗星，5.29 年就绕回太阳一次。近日点只有 0.12 AU，是 SOHO 太阳观测卫星的常客——它几乎是唯一一颗能反复被同一台日冕仪拍到的彗星。' }
];

/* ISO 日期 → J2000 起算的天数（与 nowDay() 同一基准） */
function tvDayOf(iso) {
  const p = iso.split('-');
  return (Date.UTC(+p[0], +p[1] - 1, +p[2], 12) - Date.UTC(2000, 0, 1, 12)) / 86400000;
}
const TV_COMET_OF = {};
TV_COMETS.forEach(cm => {
  cm.aKm = cm.q / (1 - cm.e) * AU_KM;      // 半长轴（公里）
  cm.Pd = cm.P * 365.25;                   // 周期（天）
  cm.TpDay = tvDayOf(cm.Tp);               // 过近日点时刻（J2000 起算的天）
  TV_COMET_OF[cm.n] = cm;
});

/* 高偏心率下开普勒方程用牛顿法容易发散（e→1 时导数趋零），
   这里用「二分保护 + 牛顿」混合求解 E - e·sinE = M，60 步足够收敛到 1e-12 */
function tvCometKepler(e, M) {
  M = M - TV_TAU * Math.round(M / TV_TAU);
  let lo = M - e, hi = M + e, E = M;
  for (let k = 0; k < 60; k++) {
    const f = E - e * Math.sin(E) - M;
    if (f > 0) hi = E; else lo = E;
    const fp = 1 - e * Math.cos(E);
    let ne = E - f / (fp > 1e-6 ? fp : 1e-6);
    if (!(ne > lo && ne < hi)) ne = (lo + hi) * 0.5;
    if (Math.abs(ne - E) < 1e-12) { E = ne; break; }
    E = ne;
  }
  return E;
}
/* 彗星此刻的日心坐标（公里，y = 黄北极） */
function tvCometPos(cm, day) {
  const M = (day - cm.TpDay) / cm.Pd * TV_TAU;
  return tvOrbitPoint(cm.aKm, cm.e, cm.inc, cm.argp, cm.node, tvCometKepler(cm.e, M));
}

/* 卫星轨道面：取母行星赤道面（天王星 98° 的侧躺轨道也如实反映） */
function tvMoonTilt(pName) {
  const lk = TV_LOOK[pName];
  return lk ? lk.tilt : 0;
}
/* 卫星相对母行星的位置（公里，y = 黄北极）与此刻的轨道半径 */
function tvMoonPos(pName, m, day) {
  const aKm = m.ar * TV_R[pName];
  const e = m.e2 || 0;
  let ang = (m.L0 + 360 * day / m.P) * TV_DEG;
  if (m.retro) ang = -ang;
  const r = aKm * (1 - e * e) / (1 + e * Math.cos(ang - (m.w || 0) * TV_DEG));
  const xo = Math.cos(ang) * r, zo = -Math.sin(ang) * r;
  const ti = tvMoonTilt(pName), c = Math.cos(ti), s = Math.sin(ti);
  return { x: xo, y: -zo * s, z: zo * c, dist: r, ang: ang };
}
/* 卫星此刻的世界坐标（信息卡跳转用） */
function tvMoonWorld(name) {
  const info = TV_MOON_OF[name];
  if (!info) return null;
  const p = PLANETS.find(x => x.name === info.parent);
  if (!p) return null;
  const day = tvDay();
  const pw = tvPlanetPos(p, day);
  const st = tvMoonPos(info.parent, info.m, day);
  return { x: pw.x + st.x, y: pw.y + st.y, z: pw.z + st.z };
}

const TV_FOV = 55 * Math.PI / 180;      // 视场角
const TV_TAU = Math.PI * 2;
const TV_DEG = Math.PI / 180;

let tvAnimId = null;
let tvCleanup = null;

/* ---------- 轨道力学（与源起同源：JPL 根数 + 长期变化率，单位换算成公里） ---------- */
function tvElemsAt(p, dDay) {
  const E = p.E, T = dDay / 36525;
  const L = E[6] + E[7] * T, W = E[8] + E[9] * T, om = E[10] + E[11] * T;
  return {
    a: (E[0] + E[1] * T) * AU_KM, e: E[2] + E[3] * T, inc: E[4] + E[5] * T,
    argp: W - om, node: om, M: ((L - W) % 360 + 360) % 360
  };
}
function tvKeplerE(e, M) {
  let E = M;
  for (let k = 0; k < 6; k++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-12) break;
  }
  return E;
}
/* 轨道六要素 → 三维日心坐标（公里，y = 黄北极） */
function tvOrbitPoint(aKm, e, inc, argp, node, E) {
  const b = Math.sqrt(1 - e * e);
  const xo = aKm * (Math.cos(E) - e);
  const yo = aKm * b * Math.sin(E);
  const w = argp * TV_DEG, i = inc * TV_DEG, om = node * TV_DEG;
  const x1 = xo * Math.cos(w) - yo * Math.sin(w);
  const y1 = xo * Math.sin(w) + yo * Math.cos(w);
  const ci = Math.cos(i), si = Math.sin(i);
  const Xe = x1 * Math.cos(om) - y1 * ci * Math.sin(om);
  const Ye = x1 * Math.sin(om) + y1 * ci * Math.cos(om);
  const Ze = y1 * si;
  return { x: Xe, y: Ze, z: -Ye };
}
function tvPlanetPos(p, dDay) {
  const el = tvElemsAt(p, dDay);
  return tvOrbitPoint(el.a, el.e, el.inc, el.argp, el.node, tvKeplerE(el.e, el.M * TV_DEG));
}

/* ---------- 格式化工具 ---------- */
/* 行星中文名 → 英文名：信息卡里「绕 土星」这种引用的母行星名要跟着语言走 */
const TV_P_EN = {};
if (typeof PLANETS !== 'undefined') {
  PLANETS.forEach(p => { if (p && p.name) TV_P_EN[p.name] = p.en; });
}
function tvFmtKm(km) {
  if (LANG === 'en') {
    if (km >= 1e9) return (km / 1e9).toFixed(2) + ' billion km';
    if (km >= 1e6) return (km / 1e6).toFixed(1) + ' million km';
    return Math.round(km) + ' km';
  }
  if (km >= 1e8) return (km / 1e8).toFixed(2) + ' 亿公里';
  if (km >= 1e4) return (km / 1e4).toFixed(1) + ' 万公里';
  return Math.round(km) + ' 公里';
}
function tvFmtLight(km) {
  const s = km / C_KM_S;
  const en = LANG === 'en';
  if (s < 90) return Math.round(s) + (en ? ' light-s' : ' 光秒');
  if (s < 5400) {
    const m = Math.floor(s / 60), sec = Math.round(s - m * 60);
    return en ? m + 'm ' + (sec < 10 ? '0' : '') + sec + 's'
              : m + ' 分 ' + (sec < 10 ? '0' : '') + sec + ' 秒';
  }
  if (s < 86400 * 2) return (s / 3600).toFixed(1) + (en ? ' light-h' : ' 光时');
  return (s / 86400).toFixed(1) + (en ? ' light-day' : ' 光日');
}
function tvFmtAU(km) {
  const au = km / AU_KM;
  return (au >= 10 ? au.toFixed(1) : au.toFixed(2)) + ' AU';
}

/* ============================================================
   程序化表面贴图 —— 给没有实拍贴图的卫星
   ------------------------------------------------------------
   17 颗卫星没有公开的高清等距圆柱贴图；原来统一画成纯色小球，
   放大以后就是一块塑料，什么也看不到。这里按每颗卫星真实的地貌特征
   程序化生成一张等距圆柱贴图（2:1），注册进 SOLAR_TEXTURES，
   sphereSprite / solarTex 就照常采样了 —— 放大后能看到撞击坑、
   冰壳裂纹、古老月海的明暗斑块、伊阿珀托斯的双色半球。
   生成是懒执行的（进「真实比例」后利用空闲时间一颗一颗做），
   不占启动时间。
   ============================================================ */
const TV_PROC = {
  /* craters  撞击坑数量      big   大坑比例       contrast 明暗对比
     dark     整体压暗         post  最后拉对比度的强度
     groove   平行沟槽         crack 冰壳裂纹       twoTone 双色半球
     base     覆盖底色（默认取 m.c 的天体色）
     sig      专属地貌 —— 每颗卫星「一眼认得出」的那几样东西：
              basin 巨坑   chasma 长峡谷   wisp 亮丝纹   patch 明暗斑
              ridge 赤道脊  scarp 断崖     stripe 平行条纹  ring 亮环 */
  PHOBOS:   { craters: 150, big: 0.26, contrast: 1.05, groove: true, dark: 0.20, base: '#7a7062',
              sig: [{ t: 'basin', x: .30, y: .46, r: .085, depth: 1.05, ejecta: .35 },
                    { t: 'groove', n: 44, y0: .13, y1: .87, ang: .05 }] },

  DEIMOS:   { craters: 55,  big: 0.10, contrast: 0.85, dark: 0.14, base: '#7b6f5f',
              sig: [{ t: 'basin', x: .62, y: .38, r: .070, depth: .95, ejecta: .30 },
                    { t: 'basin', x: .22, y: .64, r: .046, depth: .85 }] },

  AMALTHEA: { craters: 52,  big: 0.09, contrast: 0.95, dark: 0.14, base: '#6d4534',
              sig: [{ t: 'basin', x: .66, y: .44, r: .098, depth: 1.25, peak: .30, ejecta: .18 },
                    { t: 'patch', x: .68, y: .42, rx: .12, ry: .15, v: +1, a: .40 },
                    { t: 'patch', x: .22, y: .68, rx: .07, ry: .09, v: -1, a: .45 }] },

  MIMAS:    { craters: 150, big: 0.30, contrast: 1.15, post: 1.24,
              sig: [{ t: 'basin', x: .28, y: .44, r: .110, depth: 1.10, peak: .55, ejecta: .55 }] },

  ENCELADUS:{ craters: 24,  big: 0.04, contrast: 0.26, base: '#f1f7fb', post: 1.10,
              sig: [{ t: 'stripe', y0: .56, n: 4, ang: -.20, w: .010, col: '#9fd0ea', a: .38 },
                    { t: 'patch', x: .50, y: .24, rx: .24, ry: .15, v: +1, a: .38 }] },

  TETHYS:   { craters: 95,  big: 0.16, contrast: 0.58, base: '#dfe5e7', post: 1.22,
              sig: [{ t: 'basin', x: .56, y: .34, r: .075, depth: .95, peak: .60 },
                    { t: 'chasma', pts: [[.06, .60], [.32, .638], [.62, .662], [.94, .70]], w: .011, depth: .78 }] },

  DIONE:    { craters: 120, big: 0.15, contrast: 0.95, base: '#cfd5da', post: 1.28,
              sig: [{ t: 'wisp', x: .34, y: .38, n: 11, len: .34, ang: -.55, spread: 1.10, a: .40 },
                    { t: 'wisp', x: .72, y: .64, n: 9, len: .28, ang: 1.05, spread: .95, a: .34 },
                    { t: 'wisp', x: .55, y: .22, n: 7, len: .26, ang: .55, spread: .90, a: .22 }] },

  RHEA:     { craters: 115, big: 0.22, contrast: 0.78, base: '#ccd1d5', post: 1.34,
              sig: [{ t: 'basin', x: .36, y: .44, r: .052, depth: 1.00, ejecta: .60, peak: .25 },
                    { t: 'basin', x: .70, y: .66, r: .040, depth: .90, ejecta: .50 }] },

  HYPERION: { craters: 145, big: 0.22, contrast: 1.14, dark: 0.02, base: '#6e5a42', post: 1.30,
              sig: [{ t: 'basin', x: .30, y: .42, r: .070, depth: 1.85, peak: .25, ejecta: .20 },
                    { t: 'basin', x: .62, y: .60, r: .055, depth: 1.70, peak: .20 },
                    { t: 'basin', x: .80, y: .32, r: .046, depth: 1.60, peak: .18 },
                    { t: 'basin', x: .16, y: .74, r: .040, depth: 1.55 }] },

  IAPETUS:  { craters: 100, big: 0.22, contrast: 1.00, twoTone: true, base: '#d0c9bd',
              sig: [{ t: 'ridge', y: .50, h: .016, a: .17 }] },

  MIRANDA:  { craters: 62,  big: 0.18, contrast: 0.82,
              sig: [{ t: 'patch', x: .30, y: .38, rx: .14, ry: .17, v: +1, a: .48 },
                    { t: 'patch', x: .66, y: .57, rx: .16, ry: .13, v: -1, a: .48 },
                    { t: 'scarp', pts: [[.16, .18], [.40, .50], [.56, .82]], w: .0030, hi: .17 },
                    { t: 'groove', n: 20, y0: .28, y1: .72, ang: .40 }] },

  ARIEL:    { craters: 52,  big: 0.13, contrast: 0.58, base: '#dbe2e7',
              sig: [{ t: 'wisp', x: .40, y: .46, n: 13, len: .38, ang: .18, spread: 1.35, a: .36 },
                    { t: 'wisp', x: .72, y: .34, n: 10, len: .30, ang: -1.05, spread: 1.10, a: .30 }] },

  UMBRIEL:  { craters: 88,  big: 0.16, contrast: 0.70, dark: 0.09, base: '#909499',
              sig: [{ t: 'ring', x: .42, y: .50, r: .024, a: .40 }] },

  TITANIA:  { craters: 80,  big: 0.18, contrast: 0.70,
              sig: [{ t: 'scarp', pts: [[.10, .34], [.46, .43], [.88, .35]], w: .0026, hi: .12 },
                    { t: 'scarp', pts: [[.24, .66], [.60, .73], [.94, .65]], w: .0024, hi: .11 }] },

  OBERON:   { craters: 95,  big: 0.20, contrast: 0.80, dark: 0.03, base: '#a9a59e',
              sig: [{ t: 'basin', x: .52, y: .58, r: .045, depth: 1.35, ejecta: .25 }] },

  PROTEUS:  { craters: 75,  big: 0.22, contrast: 0.70, dark: 0.18, base: '#66635f',
              sig: [{ t: 'basin', x: .36, y: .54, r: .094, depth: 1.30, peak: .30, ejecta: .20 },
                    { t: 'basin', x: .66, y: .28, r: .050, depth: 1.10 }] },

  NEREID:   { craters: 95,  big: 0.14, contrast: 0.60, dark: 0.10, base: '#8a857e' }
};
const TV_PROC_READY = {};      // 已注册进 SOLAR_TEXTURES 的 key

/* 一颗卫星的等距圆柱贴图（canvas） */
function tvProcCanvas(m, cfg) {
  /* 球面映射关系：贴图一整圈 360° 对应 W0 像素，所以贴图半径 r 的坑
     在球面上张角 = r/W0*360°，看到的半径 = R·sin(张角/2)。
     反推：想让某坑在球面上占到直径 1/3，r ≈ 0.11·W0。
     所有地貌按 1024×512 逻辑坐标画，再整体放大 SS 倍输出。 */
  const W0 = 1024, H0 = 512;
  const SS = 2;   // 超采样：贴图实际输出 2048×1024，放大到两屏高仍够用
  const cv = document.createElement('canvas');
  cv.width = W0 * SS; cv.height = H0 * SS;
  const g = cv.getContext('2d');
  g.scale(SS, SS);

  let seed = 7;
  const nameKey = m.e || m.n || 'x';
  for (let i = 0; i < nameKey.length; i++) seed = (seed * 131 + nameKey.charCodeAt(i)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const base = cfg.base || m.c || '#a8a8a8';

  /* ① 底色 + 极区略暗（两极的视角更斜，真实照片里也偏暗） */
  const bg = g.createLinearGradient(0, 0, 0, H0);
  bg.addColorStop(0.00, tvShade(base, -0.12));
  bg.addColorStop(0.18, base);
  bg.addColorStop(0.50, tvShade(base, 0.04));
  bg.addColorStop(0.82, base);
  bg.addColorStop(1.00, tvShade(base, -0.12));
  g.fillStyle = bg; g.fillRect(0, 0, W0, H0);

  /* 横向要能无缝拼接：所有图元左右各画一份 */
  const wrapDraw = (x, fn) => { fn(x - W0); fn(x); fn(x + W0); };
  const blob = (x, y, rx, ry, col, a) => {
    wrapDraw(x, xx => {
      const rg = g.createRadialGradient(xx, y, 0, xx, y, Math.max(rx, ry));
      rg.addColorStop(0, col.replace('ALPHA', a.toFixed(3)));
      rg.addColorStop(0.62, col.replace('ALPHA', (a * 0.55).toFixed(3)));
      rg.addColorStop(1, col.replace('ALPHA', '0'));
      g.save(); g.translate(xx, y); g.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
      g.translate(-xx, -y);
      g.fillStyle = rg;
      g.beginPath(); g.arc(xx, y, Math.max(rx, ry), 0, 6.2831853); g.fill();
      g.restore();
    });
  };

  /* ② 大尺度地貌：亮高原 / 暗月海 / 风化层斑块 */
  const nb = 10 + (rnd() * 8 | 0);
  for (let i = 0; i < nb; i++) {
    const x = rnd() * W0, y = H0 * (0.10 + rnd() * 0.80);
    const rx = W0 * (0.05 + rnd() * 0.16), ry = H0 * (0.06 + rnd() * 0.18);
    const light = rnd() < 0.45;
    blob(x, y, rx, ry, light ? 'rgba(255,255,255,ALPHA)' : 'rgba(0,0,0,ALPHA)',
         0.06 + rnd() * 0.15 * (cfg.contrast || 1));
  }

  /* ②b 中尺度斑驳：坑与坑之间的地表也是粗糙的（不然放大像塑料） */
  for (let i = 0; i < 380; i++) {
    const x = rnd() * W0, y = rnd() * H0;
    const rr = 2 + Math.pow(rnd(), 1.9) * 22;
    const light = rnd() < 0.48;
    blob(x, y, rr, rr * (0.7 + rnd() * 0.6), light ? 'rgba(255,255,255,ALPHA)' : 'rgba(0,0,0,ALPHA)',
         0.015 + rnd() * 0.04);
  }

  /* ③ 撞击坑
        贴图不带方向光，只能靠「坑底暗、内壁暗、坑缘一道细亮环」这三段，
        配合球面朗伯光照才读得出是个凹坑 —— 只画一团软圆斑会像霉点。 */
  const crater = (x, y, r, o) => {
    o = o || {};
    const dep = o.depth != null ? o.depth : 1;
    const lat = (0.5 - y / H0) * Math.PI;
    const wid = Math.min(3.2, 1 / Math.max(0.24, Math.cos(lat)));   // 极区横向拉伸，映射回球面才是正圆

    /* 新鲜坑外面的亮溅射毯 */
    if (o.ejecta) {
      wrapDraw(x, xx => {
        const R2 = r * 1.9;
        const rg = g.createRadialGradient(xx, y, r * 0.55, xx, y, R2);
        rg.addColorStop(0.00, 'rgba(255,255,255,' + (0.15 * o.ejecta).toFixed(3) + ')');
        rg.addColorStop(0.50, 'rgba(255,255,255,' + (0.07 * o.ejecta).toFixed(3) + ')');
        rg.addColorStop(1.00, 'rgba(255,255,255,0)');
        g.save(); g.translate(xx, y); g.scale(wid, 1); g.translate(-xx, -y);
        g.fillStyle = rg; g.beginPath(); g.arc(xx, y, R2, 0, 6.2831853); g.fill();
        g.restore();
      });
    }

    wrapDraw(x, xx => {
      g.save(); g.translate(xx, y); g.scale(wid, 1); g.translate(-xx, -y);
      const rg = g.createRadialGradient(xx, y, 0, xx, y, r);
      rg.addColorStop(0.00, 'rgba(0,0,0,' + (0.22 * dep).toFixed(3) + ')');   // 坑底（略暗、平坦）
      rg.addColorStop(0.58, 'rgba(0,0,0,' + (0.20 * dep).toFixed(3) + ')');
      rg.addColorStop(0.74, 'rgba(0,0,0,' + (0.36 * dep).toFixed(3) + ')');   // 内壁陡坎
      rg.addColorStop(0.845, 'rgba(0,0,0,' + (0.12 * dep).toFixed(3) + ')');
      rg.addColorStop(0.875, 'rgba(255,255,255,' + (0.11 * dep).toFixed(3) + ')');
      rg.addColorStop(0.905, 'rgba(255,255,255,' + (0.03 * dep).toFixed(3) + ')');
      rg.addColorStop(0.96, 'rgba(0,0,0,' + (0.07 * dep).toFixed(3) + ')');   // 环外薄暗（溅射毯内侧）
      rg.addColorStop(1.00, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(xx, y, r, 0, 6.2831853); g.fill();

      /* 内壁受光侧亮、背光侧暗 —— 少了这一层，坑就是个圆盘贴纸，
         再亮的坑缘也读不出"凹下去"。烘焙一个固定的左上光源，
         和球面朗伯光照叠在一起，立体感才够。 */
      g.save();
      g.beginPath(); g.arc(xx, y, r * 0.97, 0, 6.2831853); g.clip();
      const lg = g.createLinearGradient(xx - r * 0.62, y - r * 0.62, xx + r * 0.62, y + r * 0.62);
      lg.addColorStop(0.00, 'rgba(255,255,255,' + (0.17 * dep).toFixed(3) + ')');
      lg.addColorStop(0.46, 'rgba(255,255,255,0)');
      lg.addColorStop(0.74, 'rgba(0,0,0,0)');
      lg.addColorStop(1.00, 'rgba(0,0,0,' + (0.15 * dep).toFixed(3) + ')');
      g.fillStyle = lg;
      g.fillRect(xx - r, y - r, r * 2, r * 2);
      g.restore();

      /* 坑缘不可能整圈都亮：只有朝向光源那一侧被照亮，另一侧是坑壁投下的暗。
         画成两段圆弧，坑才像「地上挖出来的」，而不是「桌上摆着的圆片」。 */
      const lw = Math.max(0.55, r * 0.085);
      g.strokeStyle = 'rgba(255,255,255,' + (0.34 * dep).toFixed(3) + ')';
      g.lineWidth = lw;
      g.beginPath(); g.arc(xx, y, r * 0.90, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,' + (0.22 * dep).toFixed(3) + ')';
      g.lineWidth = lw * 1.25;
      g.beginPath(); g.arc(xx, y, r * 0.93, Math.PI * 0.10, Math.PI * 0.90); g.stroke();

      if (o.peak) {                                  // 中央峰（大坑才有）
        const pr = r * 0.28;
        const pg = g.createRadialGradient(xx, y, 0, xx, y, pr);
        pg.addColorStop(0, 'rgba(255,255,255,' + (0.34 * dep * o.peak).toFixed(3) + ')');
        pg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = pg; g.beginPath(); g.arc(xx, y, pr, 0, 6.2831853); g.fill();
      }
      g.restore();
    });
  };

  /* 几个基准大坑：坑底有中央峰、外面有溅射毯 */
  const nBig = 1 + (rnd() * 2 | 0);
  for (let i = 0; i < nBig; i++) {
    crater(rnd() * W0, H0 * (0.16 + rnd() * 0.68), 26 + rnd() * 26, { depth: 1.05, peak: 0.5, ejecta: 0.5 });
  }
  const nc = Math.round((cfg.craters || 80) * 7.0);
  for (let i = 0; i < nc; i++) {
    const x = rnd() * W0, y = rnd() * H0;
    const big = rnd() < (cfg.big || 0.15);
    const r = big ? (6 + rnd() * 12) : (0.5 + Math.pow(rnd(), 3.0) * 7.0);
    crater(x, y, r, { depth: big ? 1.0 : 0.72, peak: big && rnd() < 0.4 ? 0.45 : 0 });
  }

  /* ⑦ 伊阿珀托斯：前导半球被暗尘覆盖，两半截然不同 */
  if (cfg.twoTone) {
    g.save();
    const cg = g.createLinearGradient(0, 0, W0, 0);
    cg.addColorStop(0.00, 'rgba(26,20,14,0)');
    cg.addColorStop(0.28, 'rgba(26,20,14,0.66)');
    cg.addColorStop(0.52, 'rgba(26,20,14,0.76)');
    cg.addColorStop(0.76, 'rgba(26,20,14,0.12)');
    cg.addColorStop(1.00, 'rgba(26,20,14,0)');
    g.fillStyle = cg; g.fillRect(0, 0, W0, H0);
    g.restore();
  }

  /* ④ 专属地貌：每颗卫星靠这一组特征区分开 */
  (cfg.sig || []).forEach(f => {
    if (f.t === 'basin') {
      /* 巨坑（Stickney / Herschel / Odysseus / Tirawa / Pharos） */
      crater(f.x * W0, f.y * H0, f.r * W0, { depth: f.depth, peak: f.peak, ejecta: f.ejecta });

    } else if (f.t === 'patch') {
      /* 大块明暗斑（月海 / 亮高原 / 极区亮斑） */
      blob(f.x * W0, f.y * H0, f.rx * W0, f.ry * H0,
           f.v > 0 ? 'rgba(255,255,255,ALPHA)' : 'rgba(0,0,0,ALPHA)', f.a);

    } else if (f.t === 'chasma') {
      /* 长峡谷（土卫三 Ithaca Chasma）：暗槽 + 一侧亮壁 */
      const pts = f.pts.map(p => [p[0] * W0, p[1] * H0]);
      const path = () => {
        g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      };
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = 'rgba(255,255,255,' + (0.26 * f.depth).toFixed(3) + ')';
      g.lineWidth = f.w * W0 * 0.85;
      g.save(); g.translate(0, -f.w * W0 * 0.75); path(); g.stroke(); g.restore();
      g.strokeStyle = 'rgba(0,0,0,' + (0.40 * f.depth).toFixed(3) + ')';
      g.lineWidth = f.w * W0;
      path(); g.stroke();

    } else if (f.t === 'wisp') {
      /* 明亮冰崖纹（土卫四、天卫一）：一束细长亮线沿同一走向排开、彼此略交叉。
         这是冰壳被拉开后露出的新鲜断面，不是从一点放射的扫帚。 */
      const cx = f.x * W0, cy = f.y * H0;
      const perp = f.ang + Math.PI / 2;
      g.lineCap = 'round';
      for (let i = 0; i < f.n; i++) {
        const off = (i / Math.max(1, f.n - 1) - 0.5);
        const ox = cx + Math.cos(perp) * off * f.spread * W0 * 0.22;
        const oy = cy + Math.sin(perp) * off * f.spread * W0 * 0.11;
        const a0 = f.ang + (rnd() - 0.5) * 0.5;
        const len = f.len * W0 * (0.5 + rnd() * 0.7);
        g.strokeStyle = 'rgba(255,255,255,' + (f.a * (0.6 + rnd() * 0.5)).toFixed(3) + ')';
        g.lineWidth = 2.6 + rnd() * 4.2;
        [-W0, 0, W0].forEach(dx => {
          g.beginPath(); g.moveTo(ox + dx, oy);
          const seg = 3;
          for (let k = 1; k <= seg; k++) {
            const t = k / seg;
            g.lineTo(ox + dx + Math.cos(a0) * len * t + (rnd() - 0.5) * 8,
                     oy + Math.sin(a0) * len * t + (rnd() - 0.5) * 8);
          }
          g.stroke();
        });
      }

    } else if (f.t === 'stripe') {
      /* 平行条纹（土卫二南极虎纹）：冷色带 + 亮芯 */
      for (let i = 0; i < f.n; i++) {
        const y = (f.y0 + i * 0.046) * H0;
        const x0 = (0.08 + i * 0.07) * W0;
        const len = W0 * 0.60;
        const dy = Math.tan(f.ang) * len;
        [-W0, 0, W0].forEach(dx => {
          g.save();
          g.lineCap = 'round';
          g.strokeStyle = f.col; g.globalAlpha = f.a;
          g.lineWidth = f.w * W0 * (0.8 + rnd() * 0.6);
          g.beginPath(); g.moveTo(x0 + dx, y); g.lineTo(x0 + dx + len, y + dy); g.stroke();
          g.strokeStyle = 'rgba(255,255,255,0.55)';
          g.lineWidth = f.w * W0 * 0.32;
          g.beginPath(); g.moveTo(x0 + dx, y); g.lineTo(x0 + dx + len, y + dy); g.stroke();
          g.restore();
        });
      }

    } else if (f.t === 'ridge') {
      /* 赤道脊（土卫八那条 1300 公里长、20 公里高的脊）
         不能画成一条直白条 —— 真实的脊是一串起伏的峰，亮侧受光、下侧投影 */
      const y = f.y * H0, h = f.h * H0;
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (let pass = 0; pass < 2; pass++) {
        const dark = pass === 1;
        g.strokeStyle = dark ? 'rgba(0,0,0,' + (f.a * 0.75).toFixed(3) + ')'
                             : 'rgba(255,255,255,' + f.a.toFixed(3) + ')';
        g.lineWidth = h * (dark ? 0.50 : 0.40);
        g.beginPath();
        const y0 = y + (dark ? h * 0.55 : 0);
        g.moveTo(0, y0);
        for (let x = 0; x <= W0; x += 24) {
          g.lineTo(x, y0 + Math.sin(x * 0.011) * h * 0.30 + (rnd() - 0.5) * h * 0.22);
        }
        g.stroke();
      }

    } else if (f.t === 'scarp') {
      /* 巨大断崖（天卫五 Verona Rupes、天卫三的断崖网）：一侧亮壁 + 一侧投影 */
      const pts = f.pts.map(p => [p[0] * W0, p[1] * H0]);
      const path = () => {
        g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      };
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = 'rgba(0,0,0,0.10)';
      g.lineWidth = f.w * W0 * 1.5;
      g.save(); g.translate(0, f.w * W0 * 0.9); path(); g.stroke(); g.restore();
      g.strokeStyle = 'rgba(255,255,255,' + f.hi.toFixed(3) + ')';
      g.lineWidth = f.w * W0 * 0.45;
      g.save(); g.translate(0, -f.w * W0 * 0.8); path(); g.stroke(); g.restore();

    } else if (f.t === 'ring') {
      /* 亮环（天卫二 Wunda 坑底那圈亮环） */
      const cx = f.x * W0, cy = f.y * H0, rr = f.r * W0;
      g.strokeStyle = 'rgba(255,255,255,' + f.a.toFixed(3) + ')';
      g.lineWidth = rr * 0.36;
      g.beginPath(); g.arc(cx, cy, rr, 0, 6.2831853); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,0.16)';
      g.lineWidth = rr * 0.16;
      g.beginPath(); g.arc(cx, cy, rr * 0.70, 0, 6.2831853); g.stroke();
    }
  });

  /* ⑤ 平行沟槽（火卫一的 Stickney 之后那一道道划痕、天卫五的沟槽网）
        原来透明度只有 0.07，放大后完全看不见，现在加深加宽 */
  if (cfg.groove) {
    g.save();
    g.lineCap = 'round';
    /* 沟槽的具体分布在 sig 里配（角度、覆盖纬度、条数） */
    (cfg.sig || []).filter(f => f.t === 'groove').forEach(f => {
      const m2 = f.n || 16;
      for (let i = 0; i < m2; i++) {
        /* 沟槽是一段段短槽，不是贯穿整张图的平行线 ——
           等长等间距的横线会读成木纹，真实火卫一是被撞碎后裂开的槽 */
        const yy = H0 * (f.y0 + (f.y1 - f.y0) * ((i + rnd() * 0.7) / m2));
        const x0 = rnd() * W0;
        const len = W0 * (0.16 + rnd() * 0.34);
        const aa = (f.ang || 0) + (rnd() - 0.5) * 0.28;
        const dy = Math.tan(aa) * len;
        const dark = rnd() < 0.58;
        g.strokeStyle = (dark ? 'rgba(0,0,0,' : 'rgba(255,255,255,')
          + (dark ? 0.24 + rnd() * 0.14 : 0.13 + rnd() * 0.09).toFixed(3) + ')';
        g.lineWidth = 1.4 + rnd() * 2.4;
        [-W0, 0, W0].forEach(dx => {
          g.beginPath(); g.moveTo(x0 + dx, yy);
          g.lineTo(x0 + dx + len * 0.5, yy + dy * 0.5 + (rnd() - 0.5) * 6);
          g.lineTo(x0 + dx + len, yy + dy);
          g.stroke();
        });
      }
    });
    g.restore();
  }

  /* ⑥ 冰壳裂纹：又细又长的折线，横穿整张图（欧罗巴式） */
  if (cfg.crack) {
    g.save();
    g.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      let x = rnd() * W0, y = H0 * (0.06 + rnd() * 0.88);
      const bright = rnd() < 0.62;
      g.strokeStyle = bright ? 'rgba(255,255,255,' + (0.09 + rnd() * 0.12).toFixed(3) + ')'
                             : 'rgba(0,0,0,' + (0.07 + rnd() * 0.09).toFixed(3) + ')';
      g.lineWidth = 0.7 + rnd() * 1.3;
      g.beginPath(); g.moveTo(x, y);
      const seg = 5 + (rnd() * 5 | 0);
      for (let k = 0; k < seg; k++) {
        x += W0 * (0.03 + rnd() * 0.07);
        y += (rnd() - 0.5) * H0 * 0.10;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();
  }

  /* ⑧ 细节噪点：让贴图放大后不是一块死色 */
  const nsp = W0 * H0 / 90;
  for (let i = 0; i < nsp; i++) {
    const x = rnd() * W0, y = rnd() * H0, s = 0.7 + rnd() * 1.3;
    const w = rnd() < 0.5;
    g.fillStyle = (w ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + (0.02 + rnd() * 0.05).toFixed(3) + ')';
    g.fillRect(x, y, s, s);
  }

  /* ⑨ 整体压暗（外太阳系的卫星反照率都低） */
  if (cfg.dark) {
    g.fillStyle = 'rgba(0,0,0,' + cfg.dark.toFixed(2) + ')';
    g.fillRect(0, 0, W0, H0);
  }

  /* ⑩ 统一拉一次对比度：纯代码画出来的东西天生发灰，不提一下就是一团雾 */
  const post = cfg.post || 1.42;
  try {
    const cv2 = document.createElement('canvas');
    cv2.width = W0 * SS; cv2.height = H0 * SS;
    const g2 = cv2.getContext('2d');
    g2.filter = 'contrast(' + post.toFixed(2) + ') saturate(1.06)';
    g2.drawImage(cv, 0, 0, W0 * SS, H0 * SS);
    return cv2;
  } catch (e) { return cv; }
}

/* #rrggbb 提亮 / 压暗 k（k>0 变亮） */
function tvShade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  const f = v => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  r = f(r); gg = f(gg); b = f(b);
  return 'rgb(' + r + ',' + gg + ',' + b + ')';
}
/* 有些贴图本身对比度太低（土星云带就是淡淡的几条），
   直接铺上去整颗球像过曝的奶油。这里在载入后加一道对比度，
   重新编码成新的 dataURL 覆盖掉原图，画起来就正常了。 */
function tvBoostTex(key, css) {
  const src = SOLAR_TEXTURES[key];
  if (!src || String(src).indexOf('data:') !== 0) return;
  const img = new Image();
  img.onload = function () {
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.filter = css;
      g.drawImage(img, 0, 0);
      SOLAR_TEXTURES[key] = c.toDataURL('image/jpeg', 0.92);
      /* 旧贴图的像素缓存和 sprite 缓存都得作废，否则画面不变 */
      try { delete _solarTexStore[key]; } catch (e) {}
      if (typeof _sprCache !== 'undefined') _sprCache.clear();
    if (typeof _geoClear === 'function') _geoClear();
    } catch (e) {}
  };
  img.src = src;
}

/* 生成并注册一颗卫星的程序化贴图（幂等）。
   一张 2048×1024 解码后是 8MB，所以只留最近用过的 4 张（LRU），
   超出就同时从 SOLAR_TEXTURES 和 solar.js 的像素缓存里删掉，
   下次再飞到那颗卫星时重新生成。 */
const TV_PROC_LRU = [];
function tvEnsureProcTex(m) {
  const key = m.tex;
  /* 海卫二用预置的模糊近似图（satmaps.js 里的 p_nereid）：
     它已在共享图库中，不要再运行时生成一份锐利的程序化图覆盖掉 —— 
     模糊本身就是「非实测」的诚实表达。 */
  if (key === 'p_nereid' && SOLAR_TEXTURES[key] && !TV_PROC_READY[key]) {
    TV_PROC_READY[key] = true;
    return true;
  }
  if (!key || TV_PROC_READY[key]) return TV_PROC_READY[key] || false;
  const cfg = TV_PROC[m.e] || { craters: 80, big: 0.18, contrast: 0.8 };
  try {
    SOLAR_TEXTURES[key] = tvProcCanvas(m, cfg).toDataURL('image/jpeg', 0.9);
    /* 关键：贴图还没注册时 solarTex 会把它标成 failed（并永久缓存这个结论），
       所以注册完必须把那条失败记录清掉，让它重新开始加载 */
    try { delete _solarTexStore[key]; } catch (e) {}
    TV_PROC_READY[key] = true;
    TV_PROC_LRU.push(key);
    while (TV_PROC_LRU.length > 4) {
      const old = TV_PROC_LRU.shift();
      try { delete SOLAR_TEXTURES[old]; } catch (e) {}
      try { delete _solarTexStore[old]; } catch (e) {}
      delete TV_PROC_READY[old];
    }
    if (typeof _sprCache !== 'undefined') _sprCache.clear();
    if (typeof _geoClear === 'function') _geoClear();
  } catch (e) { TV_PROC_READY[key] = false; }
  return TV_PROC_READY[key];
}
/* 哪颗卫星该生成贴图了，就在它「快要值得看清楚」的那一刻生成一张。
   不做全量预生成：17 张 1024×512 解出来要 30 多 MB 显存，
   真正常看的往往只有几颗。 */
function tvProcNeed(m, R) {
  if (!m || !m.tex || String(m.tex).indexOf('p_') !== 0) return;
  if (R < 2.4) return;                                   // 还是个很小的点，先不花这个钱
  if (TV_PROC_READY[m.tex] !== undefined) return;
  tvEnsureProcTex(m);
}

/* ============================================================
   打开真实比例视图
   ============================================================ */
function openTrueView() {
  if (tvAnimId) { cancelAnimationFrame(tvAnimId); tvAnimId = null; }
  if (tvCleanup) { try { tvCleanup(); } catch (_) {} tvCleanup = null; }

  const zv = document.getElementById('zoom-view');
  zv.classList.add('active');
  const wel = document.getElementById('welcome');
  if (wel) wel.style.display = 'none';
  zv.innerHTML = `
    <div id="tv-top">
      <div class="tv-title">
        <div class="t1">${t('太阳系 · 真实比例', 'Solar System · True Scale')}</div>
        <div class="t2"><span class="live-dot"></span><b class="live-txt">${t('实时位置', 'Live')}</b> · ${t('真透视 · 真实比例', 'true perspective · true scale')}</div>
      </div>
      <div id="tv-fs">${t('全屏', 'Full')}</div>
    </div>
    <div id="canvas-wrap">
      <canvas id="tv-canvas"></canvas>
      <div id="tv-search">
        <span class="q-ico">⌕</span>
        <input id="tv-q" type="text" autocomplete="off" autocorrect="off" autocapitalize="off"
               spellcheck="false" placeholder="${t('搜索星球 / 卫星', 'Search planet / moon')}">
        <div id="tv-qlist"></div>
      </div>
      <div id="tv-chips">
        <div class="ch-row">
          <div class="chip" data-act="orbit">${t('轨道', 'Orbits')}</div>
          <div class="chip" data-act="names">${t('名字', 'Names')}</div>
          <div class="chip" data-act="light">${t('光速圈', 'Light')}</div>
          <div class="chip" data-act="comet">${t('彗星', 'Comets')}</div>
          <div class="chip" data-act="time">${t('实时', 'Live')}</div>
          <div class="chip" data-act="move">${t('移动', 'Pan')}</div>
          <div class="chip" data-act="home">${t('回太阳', 'Sun')}</div>
        </div>
      </div>
      <div id="tv-live" title="${t('回到此刻', 'Back to now')}" aria-label="${t('回到此刻', 'Back to now')}">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
             stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M19.6 12a7.6 7.6 0 1 1-2.5-5.6"></path>
          <path d="M19.9 4.4v4.1h-4.1"></path>
        </svg>
      </div>
      <div id="tv-info"></div>
    </div>`;

  const canvas = document.getElementById('tv-canvas');
  const wrap = document.getElementById('canvas-wrap');
  const chipsBox = document.getElementById('tv-chips');
  const infoBox = document.getElementById('tv-info');
  const ctx = canvas.getContext('2d');
  let W = 320, H = 480, cx = 160, cy = 240;
  let infoH = 0;          // 底部信息卡高度（0 = 没显示）：HUD 要绕开它
  let tvHudPad = 0;       // 底部悬浮菜单胶囊的高度：canvas 里的 HUD 要压在它上面
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';   // 放大时插值更平滑（默认 low 会有方块感）

  function resize() {
    W = wrap.clientWidth || 320; H = wrap.clientHeight || 480;
    setupHiDPI(canvas, ctx, W, H);
    cx = W / 2; cy = H / 2;
    /* 改 canvas.width 会把上下文状态复位，平滑设置得重新给 */
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    /* 卡片高度随宽度换行会变，窗口尺寸变了要重新量 */
    if (infoBox && infoBox.classList.contains('show')) infoH = infoBox.offsetHeight || 0;
    /* 底部悬浮的菜单胶囊会盖住画布底边，量出高度给 HUD / 比例尺让位 */
    const tb = document.getElementById('tab-bar');
    tvHudPad = (tb && tb.offsetHeight && getComputedStyle(tb).display !== 'none')
      ? tb.offsetHeight + 12 : 0;
  }
  resize();
  window.addEventListener('resize', resize);

  /* 贴图是异步解码的：就绪后必须清掉 sprite 缓存，否则那颗球会一直停在
     「贴图还没到」时的纯色渐变上（经典版也是这么做的） */
  if (typeof _sprCache !== 'undefined') {
    _solarTexRedraw = function () { _sprCache.clear(); if (typeof _geoClear === 'function') _geoClear(); };
  }

  /* ---------------- 相机状态 ---------------- */
  let yaw = -0.6, pitch = 0.42;                 // 方位角 / 俯仰角（都不夹紧：可以绕到背后、可以翻过天顶）
  let camDist = 5.2 * AU_KM;                    // 相机到注视点的距离
  let camFocus = { x: 0, y: 0, z: 0 };          // 注视点（世界坐标 km）
  let camDistTgt = camDist;
  let camFocusTgt = { x: 0, y: 0, z: 0 };      // 本帧的「锚点」= 跟随天体的真实位置 + 平移偏移
  /* 注视点残差：换跟踪目标 / 回太阳时，相机从原位置平滑滑过去，不硬跳。
     跟踪运动中的天体时它恒为 0 —— 这时 camFocus 与天体刚性锁定（见 updateCamera）。
     这一层就是「放大到卫星后开时间，卫星在屏幕上抖」的病根，注释里写了完整来龙去脉。 */
  let camOff = { x: 0, y: 0, z: 0 };            // 注视点残差（km），只在换目标时非零
  let camFocusWas = null;                       // 上一帧的跟踪目标名，用来识别「换目标」
  let panOff = { x: 0, y: 0, z: 0 };            // 自由度：整个太阳系都能平移，太阳不必居中
  let focusName = null;                          // 当前跟随的天体名（null = 太阳/原点）
  let showOrbits = false, showNames = true, showLight = false, moveMode = false, showComets = true;
  /* 自转没有开关：天体永远按 IAU 自转角真实自转，唯一的暂停是「手指按在画面上」
     （看细节时别让它转走）。曾经做过一个「自转」药丸，但因为本来就在转，
     关掉它只会让人以为程序卡住，所以按钮撤掉了。 */
  /* 触摸转动：手指按在任意一颗够大的星球上拖动，就是直接转这颗球本身（上下左右都行）。
     拨到哪就停在哪 —— 只是一个观察偏移，不改真实自转相位，
     所以松手之后球面保持在拨到的角度，同时真实自转还在底下慢慢走。
     要回到「此刻真实朝向」，点右下角那个小圆钮。 */
  const POKE = {};              // 天体名 -> { yaw, pitch, at }
  let pokeName = null;          // 本次单指拖动拨的是哪颗球（null = 转镜头）
  let poking = false;
  const POKE_RATE = 0.0075;     // 每像素转多少弧度
  const POKE_MAX_PITCH = 1.45;  // 上下最多拨到 ±83°，再多球就翻过去了
  /* 时间倍速的状态挂在文件顶层（见 TV_RATES 那段），这里不再重复声明 */
  let spinT = 0, tvSunSpin = 0;
  let aimYaw = null, aimPitch = 0;   // 正在自动转向向阳面
  let lastInteract = Date.now();

  let tvMoonsNow = [];          // 本帧所有卫星（世界坐标 + 轨道半径）
  let tvCometsNow = [];         // 本帧所有彗星（世界坐标 + 距日距离）
  /* 放大到球体占了小半屏以后，把公转「冻住」：这时候任何位置变化都等价于
     整个画面在漂，看得人眼晕，也毁掉好不容易转到的角度。一旦拉远自动解冻。 */
  let tvFreezeDay = null;
  /* 自转动画的性能上限：sprite 画布边长（px）。400 ≈ 每次重绘 5~8ms（最近邻取样） */
  const SPIN_CAP_PX = 400;
  const SPIN = {};
  PLANETS.forEach(p => { SPIN[p.name] = spinOf(p, nowDay()); });

  /* 最近距离：镜头可以一路推到天体表面跟前（球铺满整屏、细节拉满），
     但不钻进球体内部 —— 进去以后只剩一片糊住的颜色，什么也看不到；
     「透过星球看背后」由放大后的自动透明化负责，不需要穿模。 */
  function minDist() {
    if (focusName === '太阳') return SUN_R_KM * 2.10;   // 太阳贴图只有 1K，再贴近只是把像素拉大
    if (focusName && TV_R[focusName]) return TV_R[focusName] * 1.36;
    if (focusName && TV_MOON_OF[focusName]) return TV_MOON_OF[focusName].m.rKm * 1.72;
    /* 彗核只有几公里，别让镜头钻进去（也留出看彗发的余地） */
    if (focusName && TV_COMET_OF[focusName]) return Math.max(TV_COMET_OF[focusName].rKm * 1.7, 1.2);
    /* 没选中任何天体时注视点就是太阳，别让镜头直接钻进太阳里 */
    return SUN_R_KM * 2.10;
  }
  function maxDist() { return 240 * AU_KM; }
  function clampDist(d) {
    const lo = minDist(), hi = maxDist();
    if (!isFinite(d)) return hi;
    return Math.max(lo, Math.min(hi, d));
  }

  /* ---------------- 投影（真透视：针孔模型） ---------------- */
  const camPos = { x: 0, y: 0, z: 0 };
  const fwd = { x: 1, y: 0, z: 0 }, rgt = { x: 0, y: 1, z: 0 }, upv = { x: 0, y: 0, z: 1 };
  let focalPx = 400;

  /* 飞到某个天体时，镜头落在「向阳面偏开 »」的方向上。
     正对太阳 = 整颗球全亮，像贴纸，一点体积都没有；偏开 45° 时
     可见半球里约 15% 落进阴影，明暗交界线横在球面上，球才立起来。
     偏的是方位角（绕黄道法向转），保持仰角不变，所以晨昏线是竖着的，
     和 NASA 那种侧光行星照一个样子。 */
  const TV_AIM_SWING = 0.785;                  // 45°
  function tvAimSunward(w) {
    const len = Math.hypot(w.x, w.y, w.z) || 1;
    if (len < 1) return;                       // 太阳在原点，没有「向阳面」
    const dx = -w.x / len, dy = -w.y / len, dz = -w.z / len;   // 从天体指向太阳
    aimPitch = Math.asin(Math.max(-1, Math.min(1, dy))) + 0.16; // 略高一点，留出明暗层次
    aimYaw = Math.atan2(dx, dz) + TV_AIM_SWING;
  }
  /* 地球专用：镜头放到「本机所在时区」那条经度上方，而不是向阳面。
     朝向阳面永远只能看见白天那一半 —— 凌晨打开地球，屏幕上却是一片白昼，
     哪怕自己头顶还是黑的。按自己这一侧看，晨昏线才会经过自己脚下。
     纬度取 20°N（中国人口主体那一带）；pitch 精确等于方向里的 y 分量，
     不再加那 0.10 的抬升 —— 抬了就变成「从北边俯视」，正中不是你脚下。 */
  function tvAimUserSide() {
    const p = PLANETS.find(x => x.name === '地球');
    if (!p) return false;
    const tzMin = -new Date().getTimezoneOffset();        // 东经为正
    const d = surfaceDirOf(p, tvDay(), (tzMin / 60 * 15) * Math.PI / 180, 0.35);
    if (!d) return false;
    aimPitch = Math.asin(Math.max(-1, Math.min(1, d[1])));
    aimYaw = Math.atan2(d[0], d[2]);
    return true;
  }
  function updateCamera(dt) {
    if (aimYaw !== null) {
      let d = aimYaw - yaw;
      while (d > Math.PI) d -= TV_TAU;
      while (d < -Math.PI) d += TV_TAU;
      yaw += d * 0.13;
      pitch += (aimPitch - pitch) * 0.13;
      if (Math.abs(d) < 0.004 && Math.abs(aimPitch - pitch) < 0.004) { yaw = aimYaw; pitch = aimPitch; aimYaw = null; }
    }
    /* ---------------- 注视点：刚性锚点 + 按时间衰减的残差 ----------------
       旧写法 camFocus += (锚点 − camFocus) × 0.18，是每帧固定系数的一阶滞后。
       对准行星时看不出毛病（行星几小时才动一点），但放大到一颗卫星、再把时间开起来，
       目标每帧都在跑，相机永远慢半拍：滞后量 ≈ 速度 / 0.18，而且滞后方向随轨道相位
       一起旋转 → 卫星在屏幕中心画圈；掉一帧滞后量又变一次 → 圈变成抖。
       这就是「有些卫星放大后点开始运动，卫星要抖」。

       现在把两件事拆开：
         · 锚点（camFocusTgt）每帧取天体的真实位置 → 相机与天体刚性同步；
         · 残差（camOff）只在「换目标」那一刻产生，按指数衰减到 0（时间常数随距离比值自适应，
           见下面 tau 那几行），并且用「屏幕上小于 0.25 像素」判停 —— 指数衰减每帧减固定比例，
           屏幕上的步长也是同比例的，永远不会出现一帧硬跳；判停放在屏幕空间，
           跨几十亿公里的跳转也不会在终点拖出好几秒的残余漂移（那会被看成「天体自己在慢慢挪」）。
       跟踪运动天体时 camOff 恒为 0，卫星钉死在画面中心；换目标时仍有原来那种滑过去的观感。 */
    if (camFocusWas !== focusName) {
      camOff.x = camFocus.x - camFocusTgt.x;
      camOff.y = camFocus.y - camFocusTgt.y;
      camOff.z = camFocus.z - camFocusTgt.z;
      camFocusWas = focusName;
    }
    /* 指数衰减（按 dt，帧率无关）；判停条件是「残差在屏幕上的位移 < 0.25px」。
       衰减快慢跟「残差 / 镜头距离」的比值走：跨行星跳到一颗半径几十公里的小卫星，
       比值能到 1e6 以上，恒定 90ms 的话尾巴要拖两秒 —— 缩放早就到位了，
       天体还在慢慢往画面中间挪。比值大就换更短的时间常数，让落位始终在 0.5 秒上下。
       因为每帧步长恒与剩余量成正比，加快只会更利落，不会出现一帧硬跳。 */
    const offLen0 = Math.hypot(camOff.x, camOff.y, camOff.z);
    const ratio = offLen0 / Math.max(1, camDistTgt);
    const tau = 90 / Math.max(1, Math.log10(1 + ratio) / 2.2);
    const damp = Math.exp(-Math.max(1, dt) / tau);
    camOff.x *= damp; camOff.y *= damp; camOff.z *= damp;
    const offLen = Math.hypot(camOff.x, camOff.y, camOff.z);
    const pxPerKm = ((H / 2) / Math.tan(TV_FOV / 2)) / Math.max(1, camDistTgt);
    if (offLen * pxPerKm < 0.25) camOff.x = camOff.y = camOff.z = 0;
    camFocus.x = camFocusTgt.x + camOff.x;
    camFocus.y = camFocusTgt.y + camOff.y;
    camFocus.z = camFocusTgt.z + camOff.z;

    /* 距离缓动同样按 dt 算：时间常数 95ms（≈60fps 下的 0.16/帧） */
    if (camDist !== camDistTgt) {
      camDist += (camDistTgt - camDist) * (1 - Math.exp(-Math.max(1, dt) / 95));
      if (Math.abs(camDistTgt - camDist) < camDist * 0.0015) camDist = camDistTgt;
    }
    /* 镜头还在缓动 → 当成「手势进行中」，这段时间贴图用低分辨率，
       飞过去的过程中不会隔几帧就卡 150ms */
    if (camDist !== camDistTgt) lastInteract = Date.now();

    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    /* 相机位置 = 注视点 + 球面偏移 */
    const odx = cp * Math.sin(yaw), ody = sp, odz = cp * Math.cos(yaw);
    camPos.x = camFocus.x + camDist * odx;
    camPos.y = camFocus.y + camDist * ody;
    camPos.z = camFocus.z + camDist * odz;
    /* 视线基：forward 指向注视点 */
    fwd.x = -odx; fwd.y = -ody; fwd.z = -odz;
    /* right 直接用 yaw 解出来（不再用 cross(fwd, 世界up)）：
       这样 pitch 越过 ±90° 也不退化，可以真正上下翻转。 */
    rgt.x = Math.cos(yaw); rgt.y = 0; rgt.z = -Math.sin(yaw);
    /* up = right × forward */
    upv.x = rgt.y * fwd.z - rgt.z * fwd.y;
    upv.y = rgt.z * fwd.x - rgt.x * fwd.z;
    upv.z = rgt.x * fwd.y - rgt.y * fwd.x;

    focalPx = (H / 2) / Math.tan(TV_FOV / 2);
  }

  /* 近裁剪面：随相机距离自适应，镜头能贴到天体表面以内 */
  function tvNear() { return Math.max(0.5, camDist * 0.002); }

  /* 返回屏幕坐标；z <= 近裁剪面（相机身后）返回 null */
  function tvProj(px, py, pz) {
    const vx = px - camPos.x, vy = py - camPos.y, vz = pz - camPos.z;
    const z = vx * fwd.x + vy * fwd.y + vz * fwd.z;
    if (z <= tvNear()) return null;          // 相机身后或过近
    const x = vx * rgt.x + vy * rgt.y + vz * rgt.z;
    const y = vx * upv.x + vy * upv.y + vz * upv.z;
    return { sx: cx + focalPx * x / z, sy: cy - focalPx * y / z, z: z };
  }

  /* 平移：屏幕拖动 → 注视点在世界里跟着走（手指拖哪，画面跟着去哪） */
  function tvPan(dxPx, dyPx) {
    const kmPerPx = camDist / focalPx;
    panOff.x += (-dxPx * rgt.x + dyPx * upv.x) * kmPerPx;
    panOff.y += (-dxPx * rgt.y + dyPx * upv.y) * kmPerPx;
    panOff.z += (-dxPx * rgt.z + dyPx * upv.z) * kmPerPx;
  }

  /* ---------- 放大到很大时的「透明化」 ----------
     天体在屏幕上大到铺满时逐渐变透明，好让躲在它背后的行星透出来；
     镜头钻进天体内部时直接给最低透明度（像穿过一层玻璃）。
     —— 注意：只有「整颗球已经超出屏幕」之后才开始淡出，
        刚铺满屏幕那一段必须保持 100% 不透明，否则放大看细节会发灰。 */
  function tvGhostAlpha(R, rKm, distKm) {
    const frac = (R * 2) / H;                    // 天体直径 / 屏幕高
    if (frac <= 1.05) return 1;                  // 还没铺满屏幕：完全不透明，专心看表面细节
    const u = Math.min(1, (frac - 1.05) / 3.2);  // 1.05 → 4.25 倍屏高
    return Math.max(0.32, 1 - 0.68 * (u * u * (3 - 2 * u)));
  }
  /* sprite 半径按 1.30 倍分档：放大过程中只重建十几档，不会每帧重算。
     上限跟「贴图本身有多少像素」挂钩 —— 贴图只有 1024 宽，球画到 1024 像素
     以上就纯粹是把同一批像素插值放大，白花 CPU 却没有多出一点细节。
     手势进行中再临时降一半，手一停自动补回高清。 */
  const TV_TEXW = {
    mercury: 2048, venus: 512, earth_day: 2048, mars: 2048, jupiter: 2048,
    saturn: 2048, uranus: 512, neptune: 512, moon: 2048, sun: 1024,
    io: 256, europa: 256, ganymede: 256, callisto: 256, titan: 256, triton: 256
  };
  function tvSpriteR(R, tex) {
    const tw = TV_TEXW[tex] || (tex && tex.indexOf('p_') === 0 ? 1024 : 512);
    let cap = Math.round(tw * 0.62);                     // 略高于贴图半宽：给双线性插值留余量
    if (cap > 700) cap = 700;
    if (Date.now() - lastInteract < 170) cap = Math.round(cap * 0.52);   // 手势中
    if (R <= 13) return Math.max(4, Math.min(cap, Math.round(R)));
    const steps = Math.round(Math.log(R / 13) / Math.log(1.30));
    return Math.max(8, Math.min(cap, Math.round(13 * Math.pow(1.30, steps))));
  }
  /* sprite 超采样倍率：手机屏 DPR 2~3，sprite 是 1 CSS 像素 1 纹素，
     直接 drawImage 会被拉大两三倍 → 贴脸全是糊的。这里按设备像素重画一遍，
     同时用像素预算（画布边长 ≤1200）挡住算力爆掉的情况。 */
  function tvSpriteSS(R) {
    if (R < 70) return 1;
    if (typeof _sprLowQ !== 'undefined' && _sprLowQ) return 1;    // 手势进行中先糙后细
    const dpr = window.devicePixelRatio || 1;
    const s = Math.min(dpr, 2, 1200 / (2 * R));
    return s > 1.05 ? s : 1;
  }
  /* 透明天体的轮廓线：能看出它在哪儿，又不挡住背后的行星 */
  function tvGhostEdge(q, R) {
    const rr = Math.min(R, Math.max(W, H) * 2.4);
    if (!(rr > 1)) return;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(150,205,255,0.26)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(q.sx, q.sy, rr, 0, TV_TAU);
    ctx.stroke();
    ctx.restore();
  }

  /* ---------------- 背景：真实天球 ----------------
     星星不是画上去的装饰点：坐标来自真实星表，投影是刚性旋转（恒星在无穷远，
     不存在视差），会动的只有两件事 —— 镜头转动，和地球自转 15.041°/时。 */
  let tvGlowPoint = null, tvSkyVis = 0, tvSkyBandN = 0;
  let tvStarHits = [];   // 可点击恒星快照：[{sx,sy,mag,idx}]，每帧重建，只收亮于 4.5 等的星
  let tvDeepHits = [];   // 深空天体快照：[{sx,sy,idx}]
  let tvDeepOn = true;   // 深空天体图层开关
  let tvMotion = false;  // 手势中：暗星降采样，省去每帧数千次投影

  /* 天球角度 = 恒星时。没有「固定星空」这个选项了 —— 星空本来就在随地球转，
     允许把它冻住只会让人以为星表算错了。 */
  function tvSkyAngle(day) {
    return skyGmst(day);
  }

  /* 柔光斑 / 星等换算都放在 solar.js 里做成全局函数，经典版共用同一套 */
  const tvSprite = skySprite, tvStarRGB = skyStarRGB, tvStarR = skyStarR;
  function tvGlowSprite() {
    if (!tvGlowPoint) {
      tvGlowPoint = tvSprite(64, [
        [0.00, 'rgba(255,255,255,0.90)'], [0.30, 'rgba(214,232,255,0.30)'],
        [0.65, 'rgba(180,206,255,0.07)'], [1.00, 'rgba(170,200,255,0)']
      ]);
    }
    return tvGlowPoint;
  }


  function tvSky(day) {
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.9);
    bg.addColorStop(0, '#070b14');
    bg.addColorStop(1, '#010204');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    /* 相机基（与 updateCamera 同一套：世界 y 轴是黄北极） */
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const fx = -cp * Math.sin(yaw), fy = -sp, fz = -cp * Math.cos(yaw);
    const rx = Math.cos(yaw), ry = 0, rz = -Math.sin(yaw);
    const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    const M = skyRotMat(tvSkyAngle(day), day);
    const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];
    const k = Math.max(0.8, Math.min(1.7, H / 900));
    const focal = focalPx || (H / 2) / Math.tan(TV_FOV / 2);

    /* --- 银河：把银道面投影成折线，用几层不同宽度的描边叠出柔光。
           位置是算出来的（银道面），所以它跟着天球一起转，
           不是一张随便平移的贴图。折线比几十个大光斑快两个数量级。 --- */
    const band = SKY.band;
    const bpts = new Array(band.length);
    for (let i = 0; i < band.length; i++) {
      const v = band[i].v;
      const x0 = m0 * v[0] + m1 * v[1] + m2 * v[2];
      const y0 = m3 * v[0] + m4 * v[1] + m5 * v[2];
      const z0 = m6 * v[0] + m7 * v[1] + m8 * v[2];
      const zc = x0 * fx + y0 * fy + z0 * fz;
      if (zc <= 0.12) { bpts[i] = null; continue; }
      const sx = cx + focal * (x0 * rx + z0 * rz) / zc;
      const sy = cy - focal * (x0 * ux + y0 * uy + z0 * uz) / zc;
      /* 贴近视场边缘时投影会被拉到无穷远，直接断开，别拉出一条横贯屏幕的白线 */
      bpts[i] = (sx > -W * 2 && sx < W * 3 && sy > -H * 2 && sy < H * 3) ? { x: sx, y: sy } : null;
    }
    tvSkyBandN = 0;
    for (let i = 0; i < bpts.length; i++) if (bpts[i]) tvSkyBandN++;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    /* 由宽到窄叠 16 层，每层只加一点点亮度 —— 边界就被抹平成渐变，
       而不是几条能看见硬边的平行线 */
    const NL = 16, hpx = Math.max(W, H);
    ctx.strokeStyle = 'rgba(178,200,246,0.010)';
    for (let L = 0; L < NL; L++) {
      const t = L / (NL - 1);                // 0 = 最宽最淡，1 = 最窄最亮
      ctx.lineWidth = Math.max(1.2, hpx * (0.34 - 0.325 * Math.pow(t, 1.35)));
      ctx.beginPath();
      let on = false;
      for (let i = 0; i < bpts.length; i++) {
        const q = bpts[i];
        if (!q) { on = false; continue; }
        if (on) ctx.lineTo(q.x, q.y); else { ctx.moveTo(q.x, q.y); on = true; }
      }
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    /* --- 恒星（真实星表），刚性投影 ---
       拖动/捏合时跳过 5.5 等以下的暗星：运动时肉眼分辨不出它们，
       却要逐颗投影+填充 8000 多次。静止帧全画，保证星空密度真实。 */
    const magCut = tvMotion ? 5.5 : 99;
    let vis = 0;
    tvStarHits = [];
    for (let i = 0; i < SKY.n; i++) {
      if (SKY.m[i] > magCut) continue;
      const sx0 = SKY.x[i], sy0 = SKY.y[i], sz0 = SKY.z[i];
      const x0 = m0 * sx0 + m1 * sy0 + m2 * sz0;
      const y0 = m3 * sx0 + m4 * sy0 + m5 * sz0;
      const z0 = m6 * sx0 + m7 * sy0 + m8 * sz0;
      const zc = x0 * fx + y0 * fy + z0 * fz;
      if (zc <= 0.02) continue;                       // 相机身后
      const px = cx + focal * (x0 * rx + z0 * rz) / zc;
      const py = cy - focal * (x0 * ux + y0 * uy + z0 * uz) / zc;
      if (px < -4 || px > W + 4 || py < -4 || py > H + 4) continue;
      vis++;

      const mg = SKY.m[i];
      /* 可点击星：亮于 4.5 等、点在屏内的才收（约几百颗，内存无压力） */
      if (mg <= 4.5) tvStarHits.push({ sx: px, sy: py, mag: mg, idx: i });
      const rr = tvStarR(mg, k);
      /* 亮度：把 6 个星等的动态范围压进屏幕（真按亮度比，暗星会完全看不见） */
      const al = Math.min(1, 0.56 + 0.44 * Math.pow(10, -0.13 * (mg > 0 ? mg : 0)));
      ctx.fillStyle = 'rgb(' + tvStarRGB(SKY.bv[i]) + ')';
      if (rr >= 1.25) {
        if (mg < 1.6) {
          const gs = rr * 7.2;
          ctx.globalAlpha = al * 0.30;
          ctx.drawImage(tvGlowSprite(), px - gs / 2, py - gs / 2, gs, gs);
        }
        ctx.globalAlpha = al;
        ctx.beginPath();
        ctx.arc(px, py, rr * 0.66, 0, TV_TAU);
        ctx.fill();
      } else {
        /* 亚像素星点用方块更锐利（圆点会糊成一团灰） */
        ctx.globalAlpha = al;
        ctx.fillRect(px - rr / 2, py - rr / 2, rr, rr);
      }
    }
    tvSkyVis = vis;
    ctx.globalAlpha = 1;

    /* --- 深空天体：真实坐标的河外星系/星云/星团，柔光斑按视直径画 --- */
    tvDeepHits = [];
    if (tvDeepOn && typeof DEEP_SKY !== 'undefined') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < DEEP_SKY.length; i++) {
        const d = DEEP_SKY[i], v = d.v;
        const x0 = m0 * v[0] + m1 * v[1] + m2 * v[2];
        const y0 = m3 * v[0] + m4 * v[1] + m5 * v[2];
        const z0 = m6 * v[0] + m7 * v[1] + m8 * v[2];
        const zc = x0 * fx + y0 * fy + z0 * fz;
        if (zc <= 0.02) continue;
        const px = cx + focal * (x0 * rx + z0 * rz) / zc;
        const py = cy - focal * (x0 * ux + y0 * uy + z0 * uz) / zc;
        /* 视直径(角分) → 屏幕像素；角很小，用 tan≈角度 */
        const rad = d.size / 60 * Math.PI / 180;
        const scr = Math.max(10, Math.min(H * 0.7, focal * rad / 2));
        if (px < -scr || px > W + scr || py < -scr || py > H + scr) continue;
        tvDeepHits.push({ sx: px, sy: py, idx: i, r: Math.max(12, Math.min(scr, 30)) });
        const isGal = d.type === 'galaxy';
        if (d.cloud && typeof drawIrregularCloud === 'function') {
          /* 长轴角：天球切平面里沿黄道北方向偏移一点，投到屏幕求方位，
             再叠加该云自身的实测位置角 pa —— 视角转动时形状跟着转。 */
          let ang = d.pa || 0;
          const ax = [0, 1, 0];
          const dot = ax[0] * v[0] + ax[1] * v[1] + ax[2] * v[2];
          const e = [ax[0] - dot * v[0], ax[1] - dot * v[1], ax[2] - dot * v[2]];
          const el = Math.hypot(e[0], e[1], e[2]) || 1;
          const eps = 0.01;
          const vx = v[0] + e[0] / el * eps, vy = v[1] + e[1] / el * eps, vz = v[2] + e[2] / el * eps;
          const b0 = m0 * vx + m1 * vy + m2 * vz, b1 = m3 * vx + m4 * vy + m5 * vz, b2 = m6 * vx + m7 * vy + m8 * vz;
          const bzc = b0 * fx + b1 * fy + b2 * fz;
          if (bzc > 0.02) {
            const bpx = cx + focal * (b0 * rx + b2 * rz) / bzc;
            const bpy = cy - focal * (b0 * ux + b1 * uy + b2 * uz) / bzc;
            ang += Math.atan2(bpy - py, bpx - px);
          }
          drawIrregularCloud(ctx, px, py, scr, ang, d.cloud);
        } else {
          const g = ctx.createRadialGradient(px, py, 0, px, py, scr);
          g.addColorStop(0, isGal ? 'rgba(230,238,255,0.42)' : 'rgba(255,220,200,0.40)');
          g.addColorStop(0.35, isGal ? 'rgba(180,200,255,0.16)' : 'rgba(255,170,150,0.14)');
          g.addColorStop(1, 'rgba(120,150,220,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, scr, 0, TV_TAU);
          ctx.fill();
          if (scr > 18) {
            ctx.fillStyle = isGal ? 'rgba(255,255,255,0.30)' : 'rgba(255,240,220,0.28)';
            ctx.beginPath();
            ctx.arc(px, py, Math.max(2, scr * 0.12), 0, TV_TAU);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    const vg = ctx.createRadialGradient(cx, cy, Math.min(W, H) * 0.34, cx, cy, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,2,6,0.70)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  /* ---------------- 轨道缓存（公里，真实间距） ---------------- */
  let tvOrbitCache = null;
  function tvGetOrbits() {
    if (tvOrbitCache) return tvOrbitCache;
    tvOrbitCache = PLANETS.map(p => {
      const el = tvElemsAt(p, tvDay());
      const pts = [];
      for (let k = 0; k <= 160; k++) pts.push(tvOrbitPoint(el.a, el.e, el.inc, el.argp, el.node, k / 160 * TV_TAU));
      return pts;
    });
    return tvOrbitCache;
  }

  /* ---------------- 彗星轨道缓存（只取靠近太阳的那一段，太远的跑到画面外） ---------------- */
  let tvCometArcCache = null;
  function tvCometArcs() {
    if (tvCometArcCache) return tvCometArcCache;
    const LIM = 80 * AU_KM;
    tvCometArcCache = TV_COMETS.map(cm => {
      const segs = [];
      let cur = null;
      const N = 900;
      for (let k = 0; k <= N; k++) {
        /* 采样点在近日点附近密、远日点附近疏（偏心率 0.9999 的彗星近日点附近曲率极大，
           均匀采样会画成一折一折的折线） */
        const u = k / N * 2 - 1;
        const E = Math.PI * Math.sign(u) * Math.pow(Math.abs(u), 1.7);
        const r = cm.aKm * (1 - cm.e * Math.cos(E));
        if (r <= LIM) {
          if (!cur) { cur = []; segs.push(cur); }
          cur.push(tvOrbitPoint(cm.aKm, cm.e, cm.inc, cm.argp, cm.node, E));
        } else cur = null;
      }
      return { cm: cm, segs: segs };
    });
    return tvCometArcCache;
  }

  /* ---------------- 光速圈（1 光分 / 1 光时） ---------------- */
  const LIGHT_RINGS = [
    { r: 60 * C_KM_S, label: '1 光分' },
    { r: 3600 * C_KM_S, label: '1 光时' }
  ];
  function tvDrawLightRings() {
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 0.9;
    LIGHT_RINGS.forEach(ring => {
      ctx.beginPath();
      let started = false;
      for (let k = 0; k <= 180; k++) {
        const a = k / 180 * TV_TAU;
        const q = tvProj(Math.cos(a) * ring.r, 0, Math.sin(a) * ring.r);
        if (!q) { started = false; continue; }
        if (!started) { ctx.moveTo(q.sx, q.sy); started = true; }
        else ctx.lineTo(q.sx, q.sy);
      }
      ctx.strokeStyle = 'rgba(140,205,255,0.22)';
      ctx.stroke();
      /* 标签放在 +x 方向 */
      const q = tvProj(ring.r, 0, 0);
      if (q && showNames) {
        ctx.font = '8.5px ui-monospace, Menlo, monospace';
        ctx.fillStyle = 'rgba(140,190,240,0.5)';
        ctx.fillText('· ' + ring.label, q.sx + 5, q.sy + 3);
      }
    });
    ctx.restore();
  }

  /* ---------------- 标签避让 ---------------- */
  let tvLabelBoxes = [];
  function tvCanLabel(x, y, w, h) {
    if (x < 2 || y < 4 || x + w > W - 4 || y > H - 16) return false;
    for (let i = 0; i < tvLabelBoxes.length; i++) {
      const b = tvLabelBoxes[i];
      if (x < b.x + b.w + 6 && x + w + 6 > b.x && y < b.y + b.h + 5 && y + h + 5 > b.y) return false;
    }
    tvLabelBoxes.push({ x: x, y: y, w: w, h: h });
    return true;
  }

  /* ---------------- 太阳绘制 ---------------- */
  function tvSmooth01(t) {
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t * t * (3 - 2 * t);
  }

  /* 太阳：远看是一团亮到没法看细节的强光（日冕铺满视野、核心爆白），
     只有放大贴近（球体占屏高 ~9% → ~49% 之间过渡）日冕才收起来，表面纹理和黑子才显出来 */
  function tvDrawSun(q, R, ga) {
    const A = (ga === undefined) ? 1 : ga;
    const sx = q.sx, sy = q.sy;
    const pulse = 1 + 0.015 * Math.sin(spinT * 1.3);
    const r0 = R * pulse;

    /* nearT：0 = 远景只剩强光；1 = 已贴近，看得到细节 */
    const nearT = tvSmooth01((R - H * 0.085) / (H * 0.40));
    const near = 1 - nearT;

    const diag = Math.hypot(W, H);
    /* 亮度整体下调一档：真实版的太阳偏「刺眼」，远景会把整屏洗白 */
    const glowAmt = (0.34 + 0.66 * Math.pow(near, 0.70)) * 0.74;  // 远景满功率，贴近收掉 2/3
    const haloNear = r0 * 1.06;
    const haloFar = Math.max(r0 * 5.6, 168);
    const halo = haloNear + (haloFar - haloNear) * Math.pow(near, 0.75);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = A;

    /* ① 远景耀光：只铺到视野边缘就衰减干净，别把整屏洗成米黄色 */
    const wide = Math.max(r0 * 11, diag * 1.02);
    const wideK = (0.22 + 0.78 * near) * 0.80;   // 贴近时大范围耀光整体退掉，画面回到深空
    const g3 = ctx.createRadialGradient(sx, sy, Math.max(r0 * 0.9, 1), sx, sy, wide);
    g3.addColorStop(0.00, 'rgba(255,214,152,' + (0.22 * glowAmt * wideK).toFixed(3) + ')');
    g3.addColorStop(0.05, 'rgba(255,190,108,' + (0.115 * glowAmt * wideK).toFixed(3) + ')');
    g3.addColorStop(0.18, 'rgba(255,166,74,' + (0.052 * glowAmt * wideK).toFixed(3) + ')');
    g3.addColorStop(0.45, 'rgba(255,148,50,' + (0.018 * glowAmt * wideK).toFixed(3) + ')');
    g3.addColorStop(1.00, 'rgba(255,138,42,0)');
    ctx.fillStyle = g3;
    ctx.beginPath(); ctx.arc(sx, sy, wide, 0, TV_TAU); ctx.fill();

    /* ② 日冕主体：核心不透明，越往外越薄 */
    const hg = ctx.createRadialGradient(sx, sy, r0 * 0.40, sx, sy, halo);
    hg.addColorStop(0.00, 'rgba(255,253,244,' + (1.00 * glowAmt).toFixed(3) + ')');
    hg.addColorStop(0.05, 'rgba(255,246,214,' + (0.78 * glowAmt).toFixed(3) + ')');
    hg.addColorStop(0.14, 'rgba(255,224,154,' + (0.50 * glowAmt).toFixed(3) + ')');
    hg.addColorStop(0.32, 'rgba(255,190,96,' + (0.24 * glowAmt).toFixed(3) + ')');
    hg.addColorStop(0.58, 'rgba(255,158,58,' + (0.085 * glowAmt).toFixed(3) + ')');
    hg.addColorStop(1.00, 'rgba(255,142,46,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(sx, sy, halo, 0, TV_TAU); ctx.fill();

    /* ③ 贴近后球缘的一层薄内冕（远景时被强光吃掉，看不见） */
    if (nearT > 0.02) {
      const ring = r0 * 1.20;
      const rg = ctx.createRadialGradient(sx, sy, r0 * 0.94, sx, sy, ring);
      rg.addColorStop(0.00, 'rgba(255,250,232,0)');
      rg.addColorStop(0.30, 'rgba(255,240,200,' + (0.22 * nearT).toFixed(3) + ')');
      rg.addColorStop(1.00, 'rgba(255,206,124,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(sx, sy, ring, 0, TV_TAU); ctx.fill();
    }

    /* ④ 星芒 / 镜头眩光：只在远看时出现（越远越刺眼，贴近了自然消失） */
    if (near > 0.06 && R < H * 0.75) {
      const fl = Math.max(r0 * 8.5, 110) * (0.45 + 0.55 * near);
      const fa = 0.36 * Math.pow(near, 2.2) * A;
      const rays = [[0.0, 1.00, 0.075], [Math.PI / 2, 0.62, 0.055], [Math.PI / 4, 0.26, 0.030], [-Math.PI / 4, 0.26, 0.030]];
      ctx.save();
      ctx.translate(sx, sy);
      for (let i = 0; i < rays.length; i++) {
        const rot = rays[i][0], sc = rays[i][1], th = rays[i][2];
        ctx.save();
        ctx.rotate(rot);
        ctx.scale(1, Math.max(0.006, th));
        const rg2 = ctx.createRadialGradient(0, 0, 0, 0, 0, fl * sc);
        rg2.addColorStop(0.00, 'rgba(255,255,255,' + (fa * 1.00).toFixed(3) + ')');
        rg2.addColorStop(0.10, 'rgba(255,252,240,' + (fa * 0.72).toFixed(3) + ')');
        rg2.addColorStop(0.34, 'rgba(255,238,196,' + (fa * 0.26).toFixed(3) + ')');
        rg2.addColorStop(1.00, 'rgba(255,226,170,0)');
        ctx.fillStyle = rg2;
        ctx.beginPath(); ctx.arc(0, 0, fl * sc, 0, TV_TAU); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();

    if (R >= 2.2) {
      /* 球体底色：近处偏暖橙，让贴图的暗部有东西托着；远处是白热 */
      const cg = ctx.createRadialGradient(sx - r0 * 0.16, sy - r0 * 0.16, r0 * 0.06, sx, sy, r0 * 1.02);
      cg.addColorStop(0.00, nearT > 0.5 ? '#ffeed2' : '#fff8ee');
      cg.addColorStop(0.50, nearT > 0.5 ? '#ffdca2' : '#fff0d4');
      cg.addColorStop(0.84, '#ffcb78');
      cg.addColorStop(1.00, '#ff8f2e');
      ctx.globalAlpha = A;
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(sx, sy, r0, 0, TV_TAU); ctx.fill();
    } else {
      const gr = Math.max(2.6, r0 * 2.2);
      const g2 = ctx.createRadialGradient(sx, sy, 0, sx, sy, gr);
      g2.addColorStop(0, 'rgba(255,240,206,0.90)');
      g2.addColorStop(0.3, 'rgba(255,210,134,0.46)');
      g2.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.globalAlpha = A;
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.arc(sx, sy, gr, 0, TV_TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,252,240,0.95)';
      ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.8, r0 * 0.4), 0, TV_TAU); ctx.fill();
    }

    /* 表面贴图：远景被压到 3 成（只剩明暗起伏，纹理基本看不清），贴近时全量铺满 */
    if (R >= 10) {
      const Rs = tvSpriteR(r0, 'sun');
      const pkSun = POKE['太阳'];
      const spr = sphereSprite({
        tex: 'sun', R: Rs, ss: tvSpriteSS(Rs), lx: 0, ly: 0, lz: 1,
        tilt: pkSun ? pkSun.pitch : 0,
        spin: ((((tvSunSpin + (pkSun ? pkSun.yaw : 0)) % 1) + 1) % 1),
        nearest: ptrs.size > 0 || !!pkSun,
        bright: nearT > 0.68 ? 1.26 : (nearT > 0.34 ? 1.12 : 0.98), fallback: '#ffb347', limb: true
      });
      ctx.save();
      ctx.globalAlpha = (0.30 + 0.70 * nearT) * A;
      ctx.drawImage(spr, sx - r0, sy - r0, r0 * 2, r0 * 2);
      ctx.restore();
    }

    /* ④ 核心过曝：远景时把球面上的细节整个烧掉；放大后这层自动退干净 */
    if (near > 0.004) {
      const k = Math.pow(near, 0.85);
      const burnR = r0 * (1.18 + 0.55 * near);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = A;
      const burn = ctx.createRadialGradient(sx, sy, 0, sx, sy, burnR);
      burn.addColorStop(0.00, 'rgba(255,255,253,' + (0.80 * k).toFixed(3) + ')');
      burn.addColorStop(0.42, 'rgba(255,252,238,' + (0.58 * k).toFixed(3) + ')');
      burn.addColorStop(0.72, 'rgba(255,246,220,' + (0.26 * k).toFixed(3) + ')');
      burn.addColorStop(1.00, 'rgba(255,240,206,0)');
      ctx.fillStyle = burn;
      ctx.beginPath(); ctx.arc(sx, sy, burnR, 0, TV_TAU); ctx.fill();
      ctx.restore();
    }

    ctx.globalAlpha = 1;
  }

  /* ---------------- 土星环（简化透视版） ---------------- */
  function tvDrawRing(q, R, sq, front) {
    const bands = ringBands('saturn_ring', 120);
    if (!bands) return;
    const r0 = R * 1.26, r1 = R * 2.30;
    const step = (r1 - r0) / bands.length;
    const dim = front ? 1 : 0.94;
    for (let i = 0; i < bands.length; i++) {
      const col = bands[i];
      const rr = r0 + step * (i + 0.5);
      const a = col[3] * 0.52;
      if (a < 0.02) continue;
      ctx.strokeStyle = 'rgba(' + Math.min(255, (col[0] * 1.12 * dim) | 0) + ',' + Math.min(255, (col[1] * 1.02 * dim) | 0) + ',' + Math.min(255, (col[2] * 0.86 * dim) | 0) + ',' + a.toFixed(3) + ')';
      ctx.lineWidth = Math.max(0.5, step * 1.05);
      ctx.beginPath();
      ctx.ellipse(q.sx, q.sy, rr, Math.max(0.5, rr * sq), 0, front ? 0 : Math.PI, front ? Math.PI : TV_TAU);
      ctx.stroke();
    }
  }

  /* 彗尾贴图：预渲染一张「羽状」的柔光渐变（横向高斯、纵向衰减 + 一点颗粒），
     每帧只需要一次 drawImage，既快又不会有硬边。ion = 离子尾，dust = 尘埃尾。 */
  const tvTailCache = {};
  function tvTailSprite(kind) {
    if (tvTailCache[kind]) return tvTailCache[kind];
    const TW = 96, TH = 288;
    const c = document.createElement('canvas');
    c.width = TW; c.height = TH;
    const g = c.getContext('2d');
    const id = g.createImageData(TW, TH);
    const d = id.data;
    const rgb = kind === 'dust' ? [255, 228, 190] : [172, 220, 255];
    let seed = kind === 'dust' ? 7717 : 31337;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let y = 0; y < TH; y++) {
      const t = y / (TH - 1);
      const s = 0.16 + 0.46 * t;                       // 半宽随距离张开
      const along = Math.pow(1 - t, 1.35);             // 越远越淡
      for (let x = 0; x < TW; x++) {
        const u = (x - TW / 2 + 0.5) / (TW / 2);
        let a = 255 * along * Math.exp(-(u * u) / (2 * s * s)) * (kind === 'dust' ? 0.46 : 0.72);
        if (a > 0.4 && rnd() > 0.70) a *= 1.22;        // 轻微颗粒感，别太塑料
        const i = (y * TW + x) * 4;
        d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2];
        d[i + 3] = Math.min(255, a);
      }
    }
    g.putImageData(id, 0, 0);
    tvTailCache[kind] = c;
    return c;
  }

  /* ---------------- 彗星：彗核 + 彗发 + 双彗尾 ----------------
     彗核只有几公里，在真实比例里永远不足 1 像素，所以用「彗发亮斑」当标记；
     彗尾朝背离太阳的方向（离子尾直、尘埃尾弯），长度按真实尺度换算，
     远到看不见时给一个极小的可见下限——不然彗星在画面上就完全消失了。 */
  function tvDrawComet(bd, sel) {
    const q = bd.q, cm = bd.cm;
    const rAu = Math.max(0.06, bd.dSun / AU_KM);
    const act = Math.min(1, 1.25 / (rAu + 0.18));          // 活动强度：越靠近太阳越亮
    const R = Math.max(0.5, bd.R);

    /* 反日方向：用三维向量投到屏幕（太阳跑到画面外/相机背后也不会失效） */
    const lenW = Math.hypot(bd.wx, bd.wy, bd.wz) || 1;
    const ax = -bd.wx / lenW, ay = -bd.wy / lenW, az = -bd.wz / lenW;
    let ux = ax * rgt.x + ay * rgt.y + az * rgt.z;
    let uy = -(ax * upv.x + ay * upv.y + az * upv.z);
    let ul = Math.hypot(ux, uy);
    if (ul < 0.12) { ux = 0; uy = -1; ul = 0; }        // 正对着看：方向退化，朝上
    else { ux /= ul; uy /= ul; }
    const nx = -uy, ny = ux;

    /* 彗尾：真实长度约 0.01~1.2 AU，换成像素。
       离太阳很远（活动度很低）时干脆不画——哈雷在 35 AU 外就是一颗没尾巴的暗星点。 */
    const pxPerKm = focalPx / q.z;
    const tailKm = Math.min(1.2, 0.075 * Math.pow(act * 9, 1.5)) * AU_KM;
    let tl = tailKm * pxPerKm;
    tl = Math.min(tl, Math.hypot(W, H) * 0.7, 60 + 900 * act);
    if (act > 0.12) tl = Math.max(tl, 8 + 30 * act);
    else tl = 0;

    if (tl > 7) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      /* 尾宽随活动度变化 */
      const tw = Math.max(8, Math.min(110, 10 + 80 * act));
      const base = Math.min(0.86, 0.20 + 0.72 * act);

      /* ① 离子尾：笔直、偏蓝、最长 */
      ctx.save();
      ctx.translate(q.sx, q.sy);
      ctx.rotate(Math.atan2(-ux, uy));          // 贴图的 +y 轴对准反日方向
      ctx.globalAlpha *= base;
      ctx.drawImage(tvTailSprite('ion'), -tw * 0.5, 0, tw, tl);
      ctx.restore();

      /* ② 尘埃尾：朝轨道后方偏一点、偏暖、短一些 */
      const dx2 = ux * 0.95 + nx * 0.22, dy2 = uy * 0.95 + ny * 0.22;
      const dl = tl * 0.64;
      ctx.save();
      ctx.translate(q.sx, q.sy);
      ctx.rotate(Math.atan2(-dx2, dy2));
      ctx.globalAlpha *= base * 0.78;
      ctx.drawImage(tvTailSprite('dust'), -tw * 0.55, 0, tw * 1.1, dl);
      ctx.restore();

      ctx.restore();
    }

    /* 彗发：一颗亮斑，越近太阳越大越亮（远景下它就是这个天体的「可见大小」）
       半径要封顶 —— 不然镜头贴近时 R 涨到几千像素，渐变整个被截在画面里，
       屏幕上就是一块平坦的纯白圆盘，反而又「长出形状」了。封到半屏高，
       正好留出完整的一圈从中心往外衰减。 */
    const comaR = Math.min(Math.max(2.4, R * 1.35, 2.4 + 3.0 * act), Math.max(W, H) * 0.55);
    const ck = 0.45 + 0.55 * Math.min(1, act * 2.2);      // 冷透了（远离太阳）的彗星不该那么亮
    const gg = ctx.createRadialGradient(q.sx, q.sy, 0, q.sx, q.sy, comaR);
    gg.addColorStop(0.00, 'rgba(255,255,255,' + ((0.52 + 0.42 * act) * ck).toFixed(3) + ')');
    gg.addColorStop(0.28, 'rgba(196,242,238,' + ((0.26 + 0.30 * act) * ck).toFixed(3) + ')');
    gg.addColorStop(0.60, 'rgba(132,200,255,' + ((0.08 + 0.14 * act) * ck).toFixed(3) + ')');
    gg.addColorStop(1.00, 'rgba(110,180,255,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(q.sx, q.sy, comaR, 0, TV_TAU); ctx.fill();

    /* 贴近看：不要再画「彗核」了。
       核只有几公里、反照率 4%，被自己喷出来的尘埃和气体整个裹住 —— 除了探测器
       贴到几十公里内，它永远是一团没有细节的亮雾。之前这里贴了一张水星贴图当
       「脏雪球」，屏幕上就是一个带环形山、有晨昏线的石头球悬在正中，跟彗星不搭。
       靠近只会让这团光更大更亮，不会长出表面。 */
    if (R >= 2.2) {
      const distKm = Math.hypot(bd.wx - camPos.x, bd.wy - camPos.y, bd.wz - camPos.z);
      const haloR = Math.min(Math.max(R * 2.8, 30), Math.max(W, H) * 0.90);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      /* 放大到铺满屏幕时别像行星那样变透明：彗发本来就是透的，越近只会越亮 */
      ctx.globalAlpha *= Math.max(0.88, tvGhostAlpha(R, cm.rKm, distKm));
      const halo = ctx.createRadialGradient(q.sx, q.sy, 0, q.sx, q.sy, haloR);
      halo.addColorStop(0.00, 'rgba(255,255,255,' + (0.34 + 0.22 * act).toFixed(3) + ')');
      halo.addColorStop(0.16, 'rgba(240,252,252,' + (0.20 + 0.16 * act).toFixed(3) + ')');
      halo.addColorStop(0.42, 'rgba(170,228,255,' + (0.12 + 0.10 * act).toFixed(3) + ')');
      halo.addColorStop(0.72, 'rgba(132,198,255,' + (0.04 + 0.04 * act).toFixed(3) + ')');
      halo.addColorStop(1.00, 'rgba(110,180,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(q.sx, q.sy, haloR, 0, TV_TAU); ctx.fill();
      ctx.restore();
    }
  }

  /* ---------------- 信息卡 ---------------- */
  /* 卡片显隐统一走这里：顺手把高度量下来，画 HUD 时好把底部让开 */
  function tvInfoShown(on) {
    if (on) {
      infoBox.classList.add('show');
      infoH = infoBox.offsetHeight || 0;
    } else {
      infoBox.classList.remove('show');
      infoH = 0;
    }
  }
  function tvShowInfo(name) {
    /* 英文模式下中文名换成英文名，右侧的拉丁名就不再重复了 */
    const enTag = s => (LANG === 'en' ? '' : '<span class="ti-en">' + s + '</span>');
    if (name === '太阳') {
      infoBox.innerHTML = `
        <div class="ti-head"><span class="ti-name">${t('太阳', 'Sun')}</span>${enTag('SUN')}
          <span class="ti-close" onclick="tvClearFocus()">✕</span></div>
        <div class="ti-row">
          <span>${t('直径', 'Diameter')} <b>${t('139 万公里', '1.39 million km')}</b></span>
          <span>${t('表面', 'Surface')} <b>5,500℃</b></span>
          <span>${t('占比', 'Share')} <b>${t('太阳系质量 99.86%', '99.86% of system mass')}</b></span>
        </div>
        <div class="ti-moons"><span class="ti-mlabel">${t('彗星', 'Comets')} ${TV_COMETS.length} ${t('颗', '')}</span>${TV_COMETS.map(cm => '<span class="ti-moon" onclick="tvGoComet(\'' + cm.n + '\')">' + (LANG === 'en' ? cm.en : cm.sn) + '</span>').join('')}</div>`;
      tvInfoShown(true);
      return;
    }
    /* 彗星卡 */
    const cm = TV_COMET_OF[name];
    if (cm) {
      const day = tvDay();
      const pos = tvCometPos(cm, day);
      const dSun = Math.hypot(pos.x, pos.y, pos.z);
      const earth = PLANETS.find(x => x.name === '地球');
      const ep = earth ? tvPlanetPos(earth, day) : { x: 0, y: 0, z: 0 };
      const dEarth = Math.hypot(pos.x - ep.x, pos.y - ep.y, pos.z - ep.z);
      const rAu = dSun / AU_KM;
      /* 下一次过近日点（长周期彗星太远就不写了） */
      let nxt = '';
      if (cm.P < 400) {
        const k = Math.ceil((day - cm.TpDay) / cm.Pd);
        /* 这里别用 t 当变量名：全局的 t() 是翻译函数 */
        const td = new Date((cm.TpDay + k * cm.Pd + J2000_JD - 2440587.5) * 86400000);
        const p2 = n => ('0' + n).slice(-2);
        nxt = t('约 ', '~') + td.getFullYear() + '-' + p2(td.getMonth() + 1);
      }
      infoBox.innerHTML = `
        <div class="ti-head"><span class="ti-name" style="color:${cm.c}">${t(cm.n, cm.en)}</span>${enTag(cm.en)}
          <span class="ti-close" onclick="tvClearFocus()">✕</span></div>
        <div class="ti-row">
          <span>${t('彗核', 'Nucleus')} <b>${t('约 ', '~')}${(cm.rKm * 2).toFixed(0)} ${t('公里', 'km')}</b></span>
          <span>${t('近日点', 'Perihelion')} <b>${cm.q.toFixed(3)} AU</b></span>
          <span>${t('周期', 'Period')} <b>${cm.P >= 1000 ? Math.round(cm.P).toLocaleString() + t(' 年', ' yr') : cm.P.toFixed(2) + t(' 年', ' yr')}</b></span>
          <span>${t('偏心率', 'e')} <b>${cm.e.toFixed(3)}</b> · ${t('倾角', 'i')} <b>${cm.inc.toFixed(1)}°</b></span>
        </div>
        <div class="ti-row">
          <span>${t('现在距日', 'From Sun')} <b>${tvFmtAU(dSun)}</b>（${tvFmtKm(dSun)}）</span>
          <span>${t('距地球', 'From Earth')} <b>${tvFmtAU(dEarth)}</b></span>
          <span>${nxt ? t('下次近日点', 'Next perihelion') + ' <b>' + nxt + '</b>' : t('上次近日点', 'Last perihelion') + ' <b>' + cm.Tp + '</b>'}</span>
          <span>${rAu < 2.5 ? '<b>' + t('正在活跃期', 'Active now') + '</b>' : t('离太阳还远，彗尾很淡', 'Still far out — faint tail')}</span>
        </div>`;
      tvInfoShown(true);
      return;
    }
    /* 卫星卡 */
    const mi = TV_MOON_OF[name];
    if (mi) {
      const m = mi.m, pr = TV_R[mi.parent];
      const st = tvMoonPos(mi.parent, m, tvDay());
      const period = m.P < 2 ? (m.P * 24).toFixed(1) + t(' 小时', ' h') : m.P.toFixed(2) + t(' 天', ' d');
      infoBox.innerHTML = `
        <div class="ti-head"><span class="ti-name" style="color:${m.c}">${t(m.n, m.e)}</span>${enTag(m.e)}
          <span class="ti-close" onclick="tvClearFocus()">✕</span></div>
        <div class="ti-row">
          <span>${t('直径', 'Diameter')} <b>${tvFmtKm(m.rKm * 2)}</b></span>
          <span>${t('绕', 'Orbits')} ${t(mi.parent, TV_P_EN[mi.parent] || mi.parent)} <b>${tvFmtKm(st.dist)}</b>（${(st.dist / pr).toFixed(1)} ${t('倍行星半径', '× planet radii')}）</span>
          <span>${t('公转', 'Period')} <b>${period}</b>${m.retro ? ' · <b>' + t('逆行', 'retrograde') + '</b>' : ''}</span>
        </div>
        ${String(m.tex || '').indexOf('p_') !== 0 ? '' : '<div class="ti-fact ti-warn">' + t('这颗卫星还没有完整的全球影像（探测器只拍到过部分区域），表面的坑洼是按已知地形特征推演出来的近似。手指拨动可以看各个角度，但看到的细节不是实测。', 'No complete global image exists for this moon — the surface is a procedural approximation from known terrain. You can still spin it, but the details are not real imagery.') + '</div>'}
        ${TV_PARTIAL_MOONS.has(m.n) ? '<div class="ti-fact ti-warn">' + t('这颗卫星目前只有探测器拍到的部分照片，正面清晰区域是真实影像，其余没拍到的部分做了模糊处理。', 'Only partial photos of this moon exist. The clear front is real imagery; the unseen parts are shown blurred.') + '</div>' : ''}`;
      tvInfoShown(true);
      return;
    }

    const p = PLANETS.find(x => x.name === name);
    if (!p) { tvInfoShown(false); return; }
    const pos = tvPlanetPos(p, tvDay());
    const dSun = Math.hypot(pos.x, pos.y, pos.z);
    const moonBtn = m => '<span class="ti-moon" onclick="tvGoMoon(\'' + m.n + '\')">' + t(m.n, m.e) + '</span>';
    infoBox.innerHTML = `
      <div class="ti-head"><span class="ti-name" style="color:${p.color}">${t(p.name, p.en)}</span>${enTag(p.en)}
        <span class="ti-close" onclick="tvClearFocus()">✕</span></div>
      <div class="ti-row">
        <span>${t('直径', 'Diameter')} <b>${p.dia}</b></span>
        <span>${t('距太阳', 'From Sun')} <b>${tvFmtAU(dSun)}</b>（${tvFmtKm(dSun)}）</span>
        <span>${t('光从太阳到达这里', 'Light travel time')} <b>${tvFmtLight(dSun)}</b></span>
      </div>
      ${(TV_MOONS[p.name] || []).length ? '<div class="ti-moons"><span class="ti-mlabel">' + t('卫星', 'Moons') + ' ' + TV_MOONS[p.name].length + t(' 颗', '') + '</span>' + TV_MOONS[p.name].map(moonBtn).join('') + '<span class="ti-moon ti-sys" onclick="tvMoonSys(\'' + p.name + '\')">' + t('看整圈轨道 ›', 'Whole orbit ›') + '</span></div>' : ''}`;
    tvInfoShown(true);
  }
  /* 点击深空天体：显示真实数据 */
  function tvShowDeep(idx) {
    if (typeof DEEP_SKY === 'undefined') return;
    const d = DEEP_SKY[idx];
    const typeName = d.type === 'galaxy' ? t('河外星系', 'Galaxy') :
                     d.type === 'nebula' ? t('星云', 'Nebula') : t('星团', 'Cluster');
    const ly = d.ly >= 10000 ? (d.ly / 10000).toFixed(1) + t(' 万光年', '0k ly') :
               d.ly >= 1000 ? (d.ly / 1000).toFixed(2) + t(' 千光年', 'k ly') :
               Math.round(d.ly) + t(' 光年', ' ly');
    infoBox.innerHTML = `
      <div class="ti-head"><span class="ti-name" style="color:${d.c}">${t(d.n, d.en)}</span>
        <span class="ti-close" onclick="tvClearFocus()">✕</span></div>
      <div class="ti-row">
        <span>${t('编号', 'Catalog')} <b>${d.id}</b> · ${typeName}</span>
        <span>${t('距离', 'Distance')} <b>${ly}</b></span>
        <span>${t('视星等', 'Magnitude')} <b>${d.mag.toFixed(1)}</b></span>
        <span>${t('视直径', 'Apparent size')} <b>${d.size}′</b></span>
      </div>
      <div class="ti-moons"><span class="ti-mlabel">${t(d.fact, d.fact)}</span></div>`;
    tvInfoShown(true);
  }

  /* 点击恒星：从 SKY 索引读出真实数据，显示距离与光行时。
     光行时 = 距离(pc) × 3.26156 光年 —— 我们看到的是它几年前的样子。 */
  function tvShowStar(idx) {
    const pc = SKY.dist ? SKY.dist[idx] : 0;
    const mag = SKY.m[idx];
    const bv = SKY.bv[idx];
    const isBright = idx < SKY.bright;
    /* 目视星等 → 肉眼可见性 */
    const vis = mag <= 6.5 ? (mag <= 2 ? t('夜空中最亮的一批', 'Among the brightest') :
                             mag <= 4 ? t('城市郊区可见', 'Visible from suburbs') :
                             t('暗夜可见', 'Dark-sky visible')) : t('需望远镜', 'Telescope needed');
    /* 色指数 → 表面温度（近似） */
    const bvt = bv < 0 ? t('蓝白 · 高温', 'Blue-white · hot') :
                bv < 0.4 ? t('白色', 'White') :
                bv < 0.8 ? t('黄白', 'Yellow-white') :
                bv < 1.2 ? t('橙黄', 'Orange') : t('橙红 · 低温', 'Orange-red · cool');
    let dLine = '';
    if (pc > 0) {
      const ly = pc * 3.26156;
      dLine = `<span>${t('距离', 'Distance')} <b>${ly >= 1000 ? Math.round(ly).toLocaleString() : ly.toFixed(1)} ${t('光年', 'ly')}</b></span>
               <span>${t('光行时', 'Light travel')} <b>${ly >= 1 ? ly.toFixed(ly >= 100 ? 0 : 1) + t(' 年', ' yr') : (ly * 365.25).toFixed(0) + t(' 天', ' d')}</b></span>`;
    } else {
      dLine = `<span>${t('距离', 'Distance')} <b>${t('尚未精确测定', 'Not precisely measured')}</b></span>`;
    }
    const bin = (typeof BINARY_STARS !== 'undefined') ? BINARY_STARS[idx] : null;
    const binRow = bin ? `
      <div class="ti-moons"><span class="ti-mlabel">${t('这是多星系统', 'Multiple star system')}</span>
        <span class="ti-moon">${t(bin.sys, bin.en)} + ${t(bin.comp, bin.comp)}</span>
        <span class="ti-moon">${t('角距', 'Separation')} ${bin.sep} · ${t('周期', 'Period')} ${bin.per} ${t('年', 'yr')}</span></div>
      <div class="ti-moons"><span class="ti-mlabel">${t(bin.fact, bin.fact)}</span></div>` : '';
    infoBox.innerHTML = `
      <div class="ti-head"><span class="ti-name">${bin ? t(bin.sys, bin.en) : t('恒星', 'Star') + ' #' + (idx + 1)}</span>
        <span class="ti-close" onclick="tvClearFocus()">✕</span></div>
      <div class="ti-row">
        ${dLine}
        <span>${t('视星等', 'Magnitude')} <b>${mag.toFixed(2)}</b> · ${vis}</span>
        <span>${t('色指数 B−V', 'B−V color')} <b>${bv.toFixed(2)}</b> · ${bvt}</span>
        <span>${t('星表', 'Catalog')} <b>${isBright ? t('亮星表（手工精校）', 'Bright Star (curated)') : 'HYG v3.8'}</b></span>
      </div>
      ${binRow}
      ${!bin ? `<div class="ti-moons"><span class="ti-mlabel">${pc > 0 ? t('真实恒星 · 星光走了 ', 'Real star · its light traveled ') + (pc * 3.26156 > 100 ? t('很久才到', 'a long way') : t('一段时间才到', 'for a while')) : t('真实天体 · 坐标来自星表', 'Real star · coordinates from catalog')}</span></div>` : ''}`;
    tvInfoShown(true);
  }

  /* 统一的「飞过去」：把该天体设为注视点、镜头转到向阳面、再拉近到能看清的距离。
     zoom = 镜头距离 / 天体半径。落点要「球占满屏宽又不切边」：
     焦距≈屏高，直径 = 2H/zoom → 行星 4.6 ≈ 0.95 屏宽；太阳更大，取 3.0。 */
  function tvZoomOf(type) {
    return type === 'sun' ? 3.0 : type === 'moon' ? 5.5 : type === 'comet' ? 30 : 4.6;
  }
  /* 当前跟随的卫星是不是「没有真实全球影像」那几颗（火卫二、木卫五、土卫七…）：
     它们的表面是按三轴尺寸 + 已知地形特征程序化推演的，不是实测图。
     这几颗照样能手拨翻转，但翻出来的细节不代表真实地形 —— 得说明白。 */
  function tvNoDataMoon() {
    const mi = focusName && TV_MOON_OF[focusName];
    /* 程序化贴图的 key 一律是 p_ 开头（见文件头的 TV_MOONS 初始化） */
    return !!(mi && String(mi.m.tex || '').indexOf('p_') === 0);
  }
  function tvFlyTo(name, type, rKm, w) {
    /* 世界坐标两种写法都收：卡片里传 {x,y,z}，点选快照里是 {wx,wy,wz} */
    const p = w ? {
      x: w.x !== undefined ? w.x : w.wx,
      y: w.y !== undefined ? w.y : w.wy,
      z: w.z !== undefined ? w.z : w.wz
    } : null;
    focusName = name;
    panOff = { x: 0, y: 0, z: 0 };
    if (p && isFinite(p.x)) {
      camFocusTgt = p;
      if (!(name === '地球' && tvAimUserSide())) tvAimSunward(p);
    }
    if (rKm > 0) camDistTgt = clampDist(rKm * tvZoomOf(type));
    tvShowInfo(name);
  }
  window.tvClearFocus = function () {
    tvInfoShown(false);
    /* 只关闭信息卡，不拽动相机 */
  };
  /* 信息卡里点「看整圈轨道」→ 拉到能装下最外那颗卫星的距离 */
  window.tvMoonSys = function (pn) {
    const ms = TV_MOONS[pn];
    if (!ms || !ms.length) return;
    const outerKm = ms[ms.length - 1].ar * TV_R[pn];
    focusName = pn;
    panOff = { x: 0, y: 0, z: 0 };
    camDistTgt = clampDist(outerKm * 2.6);
  };
  /* 信息卡里点卫星名 → 直接飞过去 */
  window.tvGoMoon = function (nm) {
    const info = TV_MOON_OF[nm];
    if (!info) return;
    const w = tvMoonWorld(nm);
    if (!w) return;
    tvFlyTo(nm, 'moon', info.m.rKm, w);
  };

  /* 直接飞到某颗行星（信息卡、外部调用、回归测试都用这个） */
  window.tvGoPlanet = function (nm) {
    const p = PLANETS.find(x => x.name === nm);
    if (!p) return;
    const w = tvPlanetPos(p, tvDay());
    tvFlyTo(nm, 'planet', TV_R[nm], w);
  };

  /* 信息卡里点彗星名 → 直接飞过去 */
  window.tvGoComet = function (nm) {
    const cm = TV_COMET_OF[nm];
    if (!cm) return;
    const w = tvCometPos(cm, tvDay());
    focusName = nm;
    panOff = { x: 0, y: 0, z: 0 };
    camFocusTgt = { x: w.x, y: w.y, z: w.z };
    camDistTgt = clampDist(Math.max(cm.rKm * 30, 8));
    tvAimSunward(w);
    if (!showComets) { showComets = true; paintChips(); }
    tvShowInfo(nm);
  };

  /* ---------------- 调试 / 自动化测试接口 ---------------- */
  /* 星空自检：屏幕上此刻可见多少颗星、天球转到了哪、是否随地球自转 */
  window.tvSkyInfo = function () {
    return {
      visible: tvSkyVis,
      bandBlobs: tvSkyBandN,
      gmstDeg: tvSkyAngle(tvDay()) * 180 / Math.PI,
      rateDegPerHour: 360.98564736629 / 24,
      spin: true,
      catalog: SKY.bright,
      realStars: SKY.real,
      total: SKY.n
    };
  };
  /* 把镜头对准某个黄道坐标（调试用）：λ、β 单位度 */
  window.tvLookAt = function (lonDeg, latDeg) {
    const lam = lonDeg * Math.PI / 180, bet = latDeg * Math.PI / 180;
    pitch = -bet;
    yaw = lam - Math.PI / 2;
    aimYaw = null;
    lastInteract = Date.now();
    return { yaw: yaw, pitch: pitch };
  };
  window.tvDbg = function () {
    const pk = focusName ? POKE[focusName] : null;
    const camOffKm = Math.hypot(camOff.x, camOff.y, camOff.z);
    return {
      focus: focusName, camDist: camDist, camDistTgt: camDistTgt,
      /* 注视点残差：跟踪运动天体时应该恒为 0（不为 0 就是相机还没锁定目标） */
      camOffKm: camOffKm, camOffPx: camOffKm / Math.max(1, camDist) * focalPx,
      minD: minDist(), yaw: yaw, pitch: pitch, frozen: tvFreezeDay !== null,
      ptr: ptrs.size, spin: focusName && SPIN[focusName] ? SPIN[focusName] : 0,
      auto: true, pokeN: Object.keys(POKE).length,
      pokeY: pk ? +pk.yaw.toFixed(3) : 0, pokeP: pk ? +pk.pitch.toFixed(3) : 0
    };
  };
  window.tvBodies = function () {
    return tvBodiesScreen.map(b => ({ n: b.name, x: b.sx, y: b.sy, R: b.R, t: b.type }));
  };

  /* ---------------- 交互 ----------------
     单指拖动 = 旋转（左右无限、上下可以翻过天顶/天底）
     双指整体拖动 = 转动画面（比单指稳，适合慢慢转着看）
     双指捏合 = 缩放（往外张 = 放大、往里收 = 缩小）
     开了「移动」药丸：单指/双指拖动 = 平移（太阳也可以挪开）
     滚轮 / Shift+拖动 = 桌面端缩放 / 平移
     手指按在画面上时，星球自转暂停；手一抬继续转
     ---------------- */
  let drag = false, pinching = false, lastX = 0, lastY = 0, moved = 0, downT = 0;
  let downX = 0, downY = 0;     // 按下时的位置：点选判定用这个（按住期间画面可能还在动）
  let tapBodies = [];           // 按下那一刻的天体屏幕位置快照
  let tapLabels = [];           // 按下那一刻的名牌矩形快照（点文字也能选中）
  let tvBodiesScreen = [];      // 本帧各天体屏幕位置（供点选）
  const ptrs = new Map();       // pointerId -> {x,y}
  let gMode = null;             // 'rotate' | 'pan' | 'pinch'
  let gCx = 0, gCy = 0, gD = 0; // 双指重心 / 上一帧间距
  let gD0 = 0, gPrevD = 0;      // 原始间距（累加判断用）/ 上一帧原始间距
  let gAccM = 0, gAccD = 0;     // 累计「重心位移」与「有符号间距变化」：用来一次定手势类型
  let gKind = null;             // 'rotate' | 'pan' | 'zoom'：本次双指手势干什么

  canvas.addEventListener('contextmenu', e => e.preventDefault());

  function localPt(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function twoFinger() {
    const a = [], it = ptrs.values();
    let r = it.next();
    while (!r.done) { a.push(r.value); r = it.next(); }
    if (a.length < 2) return null;
    const c = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
    const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
    return { c: c, d: d };
  }

  /* 手指落点下面有没有一颗「够大」的球：有就拨它，没有就转镜头。
     太小（R<16px）的球拨了也看不出变化，不如让位给转镜头。 */
  function pickPokeBody(px, py) {
    let best = null, bd = 1e9;
    tvBodiesScreen.forEach(b => {
      /* 卫星一向很小，门槛太高就永远拨不动（而它们恰恰最需要手拨：
         潮汐锁定 = 自己不会转，不拨就永远只看得到同一面） */
      const minR = b.type === 'moon' ? 5 : 12;
      if (!(b.R >= minR)) return;
      const hit = Math.max(b.R * 1.15 + 6, b.type === 'moon' ? 13 : 16);
      const d = Math.hypot(px - b.sx, py - b.sy);
      if (d < hit && d < bd) { bd = d; best = b; }
    });
    return best ? best.name : null;
  }
  function pokeOf(name) {
    let pk = POKE[name];
    if (!pk) { pk = POKE[name] = { yaw: 0, pitch: 0, at: 0 }; }
    return pk;
  }

  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    if (qList) qList.classList.remove('show');   // 摸画面就收起搜索结果
    const p = localPt(e);
    ptrs.set(e.pointerId, p);
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    lastInteract = Date.now();
    if (ptrs.size === 1) {
      drag = true; pinching = false; poking = false; tvMotion = true;
      gMode = (moveMode || e.button === 2 || e.shiftKey) ? 'pan' : 'rotate';
      /* 按在一颗球上 = 拨这颗球；按在空处 = 转镜头 */
      pokeName = gMode === 'rotate' ? pickPokeBody(p.x, p.y) : null;
      lastX = p.x; lastY = p.y; moved = 0; downT = Date.now();
      downX = p.x; downY = p.y;
      tapBodies = tvBodiesScreen.slice();
      tapLabels = tvLabels.filter(L => L.name && L.hit).map(L => ({
        name: L.name, type: L.type, rKm: L.rKm, hit: L.hit
      }));
    } else {
      drag = false; pinching = true; tvMotion = true;
      gMode = moveMode ? 'pan' : 'rotate';   // 双指：默认转画面，开了「移动」才平移
      const g = twoFinger();
      gKind = null; gAccM = 0; gAccD = 0;
      if (g) { gCx = g.c.x; gCy = g.c.y; gD = g.d; gD0 = g.d; gPrevD = g.d; }
      moved = 99;
    }
  });

  canvas.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    const p = localPt(e);
    ptrs.set(e.pointerId, p);
    lastInteract = Date.now();

    if (ptrs.size >= 2) {
      const g = twoFinger();
      if (!g) return;
      const dx = g.c.x - gCx, dy = g.c.y - gCy;
      const dRaw = g.d;
      /* 手指是一根一根上报的：两指同向拖的时候，两指间距会在「130/142」之间来回跳。
         拿单帧间距判断捏合会一直误判成缩放，把「转画面」整个吃掉。
         所以改成累加判断：重心位移累加 vs 间距变化的有符号累加（同向拖动会自我抵消），
         手势开始 12px 内定下类型，之后整段照这个走，不再摇摆。 */
      gAccM += Math.abs(dx) + Math.abs(dy);
      gAccD += dRaw - (gD0 || dRaw);
      gD0 = dRaw;
      if (!gKind && gAccM + Math.abs(gAccD) > 36) {   // 36px：跨过间距来回跳的那一拍再定性
        gKind = Math.abs(gAccD) > gAccM * 0.9 ? 'zoom' : gMode;
      }
      if (gKind === 'zoom') {
        if (gPrevD > 12 && dRaw > 12) camDistTgt = clampDist(camDistTgt * Math.pow(gPrevD / dRaw, 1.15));
      } else if (gKind === 'pan') {
        tvPan(dx, dy);
      } else if (gKind === 'rotate') {
        /* 双指整体拖动 = 转动画面（两指比单指稳，适合慢慢转着看） */
        aimYaw = null;
        yaw -= dx * 0.0042;
        pitch += dy * 0.0042;
        if (pitch > Math.PI) pitch -= TV_TAU;
        if (pitch < -Math.PI) pitch += TV_TAU;
      }
      gPrevD = dRaw;
      gCx = g.c.x; gCy = g.c.y;
      return;
    }

    if (!drag) return;
    const dx = p.x - lastX, dy = p.y - lastY;
    lastX = p.x; lastY = p.y;
    moved += Math.abs(dx) + Math.abs(dy);
    if (gMode === 'pan') {
      tvPan(dx, dy);
    } else if (pokeName) {
      /* 手指按在这颗球上：左右拨 = 绕自转轴转，上下拨 = 抬头看北极 / 低头看南极。
         只写进 POKE 偏移，不动真实自转相位；松手 1 秒后自动淡回去。 */
      poking = true;
      aimYaw = null;
      const pk = pokeOf(pokeName);
      pk.yaw -= dx * POKE_RATE;
      pk.pitch += dy * POKE_RATE;
      if (pk.pitch > POKE_MAX_PITCH) pk.pitch = POKE_MAX_PITCH;
      if (pk.pitch < -POKE_MAX_PITCH) pk.pitch = -POKE_MAX_PITCH;
      pk.at = Date.now();
    } else {
      aimYaw = null;                       // 用户自己转了，就别再自动对准
      yaw -= dx * 0.0058;                 // 左右：无限旋转
      pitch += dy * 0.0058;               // 上下：可以翻过天顶 / 天底
      if (pitch > Math.PI) pitch -= TV_TAU;   // 只做回卷，不夹紧
      if (pitch < -Math.PI) pitch += TV_TAU;
    }
  });

  function endPointer(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size === 0) {
      /* 点选判定：用手指按下点到抬起点的直线距离，别用累加的移动量
         （触摸屏轻微抖动就会累加到十几像素，星球怎么点都点不中） */
      const tapDist = Math.hypot(lastX - downX, lastY - downY);
      const wasTap = gMode === 'rotate' && drag && tapDist < 16 && Date.now() - downT < 520;
      drag = false; pinching = false; poking = false; pokeName = null; tvMotion = false;
      const px = downX, py = downY;
      lastInteract = Date.now();
      gMode = null;
      if (!wasTap) return;
      /* 点选：① 先点名牌文字（整块文字区都是热区）；② 再扩大球体触摸半径
         行星至少 38px、卫星 22px、彗星 24px —— 真实比例下球体常常只有几像素，
         原来的 26/15 太小，手指几乎点不中。 */
      let best = null, bd = 1e9;
      /* ① 名牌文字命中（后画的优先：数组已按 prio 排序，倒序让小字也能被点到） */
      for (let i = tapLabels.length - 1; i >= 0; i--) {
        const L = tapLabels[i], r = L.hit;
        if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
          best = { name: L.name, type: L.type, rKm: L.rKm }; bd = 0; break;
        }
      }
      /* ② 球体命中：以到球心的距离为优先级，名牌命中时不再覆盖 */
      if (!best) (tapBodies.length ? tapBodies : tvBodiesScreen).forEach(b => {
        const hitR = b.type === 'moon' ? Math.max(b.R * 1.5 + 10, 22)
                   : b.type === 'comet' ? Math.max(b.R * 1.5 + 12, 24)
                   : Math.max(b.R * 1.5 + 18, 38);
        const d = Math.hypot(px - b.sx, py - b.sy);
        if (d < hitR && d < bd) { bd = d; best = b; }
      });
      if (best) {
        /* 点一下 = 认准这颗星球并拉近到能看清 —— 不是只弹个卡片 */
        tvFlyTo(best.name, best.type, best.rKm, best);
      } else {
        /* 先试深空天体（光斑热区大，优先于恒星） */
        let dBest = null, dD = 1e9;
        for (let i = 0; i < tvDeepHits.length; i++) {
          const q = tvDeepHits[i];
          const d = Math.hypot(px - q.sx, py - q.sy);
          if (d < q.r && d < dD) { dD = d; dBest = q; }
        }
        if (dBest) {
          tvShowDeep(dBest.idx);
        } else {
          /* 没点中深空天体 → 试试恒星（点星点弹真实数据卡） */
          let sBest = null, sD = 12;   // 12px 热区
          for (let i = 0; i < tvStarHits.length; i++) {
            const q = tvStarHits[i];
            const d = Math.hypot(px - q.sx, py - q.sy);
            if (d < sD) { sD = d; sBest = q; }
          }
          if (sBest) tvShowStar(sBest.idx);
        }
      }
      /* 点空白处保持原样：以前会把镜头拽回太阳，手一滑就像「跑掉了」 */
    } else {
      const g = twoFinger();
      if (g) { gCx = g.c.x; gCy = g.c.y; gD = g.d; gD0 = g.d; gPrevD = g.d; }
      pinching = ptrs.size >= 2;
      drag = ptrs.size === 1;
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', e => {
    ptrs.delete(e.pointerId);
    if (ptrs.size === 0) { drag = false; pinching = false; gMode = null; poking = false; pokeName = null; tvMotion = false; }
  });

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    /* 滚轮向上（deltaY < 0）= 放大；触控板双指捏合也走这里（带 ctrlKey） */
    const k = e.deltaY < 0 ? 0.87 : 1.15;
    camDistTgt = clampDist(camDistTgt * Math.pow(k, e.ctrlKey ? 0.6 : 1));
    lastInteract = Date.now();
  }, { passive: false });

  /* ---------------- 药丸按钮 ---------------- */
  const chipEls = Array.prototype.slice.call(chipsBox.querySelectorAll('.chip'));
  function chipOn(el, on) {
    el.style.color = on ? '#ffd48a' : '#8fa0b8';
    el.style.background = on ? 'rgba(255,190,90,.16)' : 'transparent';
    el.style.fontWeight = on ? '600' : '400';
  }
  function paintChips() {
    chipEls.forEach(el => {
      const a = el.dataset.act;
      if (a === 'orbit') chipOn(el, showOrbits);
      else if (a === 'names') chipOn(el, showNames);
      else if (a === 'light') chipOn(el, showLight);
      else if (a === 'comet') chipOn(el, showComets);
      else if (a === 'cloud') {
        /* 实时云图：开着的时候把数据日期印在药丸上（「云图 22日」），
           更新中显示省略号 —— 用户得知道屏幕上这片云是哪一天的，不能装作实时 */
        const EL = window.EarthLive;
        const lab = EL ? EL.label() : null;
        chipOn(el, !!(EL && EL.isOn()));
        el.textContent = t('云图', 'Clouds') + (lab ? ' ' + lab : '');
      }
      else if (a === 'time') {
        el.textContent = tvRate === 0 ? t('实时', 'Live')
          : (tvRate >= 86400 ? t('×1 天/秒', '×1d/s')
          : (tvRate >= 3600 ? t('×1 时/秒', '×1h/s') : t('×10 分/秒', '×10m/s')));
        chipOn(el, tvRate > 0);
      }
      else if (a === 'move') chipOn(el, moveMode);
      else chipOn(el, false);
    });
  }
  chipsBox.addEventListener('click', e => {
    let el = e.target;
    while (el && el !== chipsBox && ('' + el.className).indexOf('chip') < 0) el = el.parentNode;
    if (!el || el === chipsBox) return;
    e.stopPropagation();
    const a = el.dataset.act;
    if (a === 'orbit') showOrbits = !showOrbits;
    else if (a === 'names') showNames = !showNames;
    else if (a === 'light') showLight = !showLight;
    else if (a === 'comet') showComets = !showComets;
    else if (a === 'cloud') {
      /* 点下去立刻 paint 一次（药丸变「云图 …」），拉完图后 EarthLive 会再广播一次 */
      if (window.EarthLive) window.EarthLive.toggle();
    }
    else if (a === 'time') {
      tvRate = TV_RATES[(TV_RATES.indexOf(tvRate) + 1) % TV_RATES.length];
      if (!tvRate) tvExtra = 0;          // 回到实时：清掉快进量，位置重新锁到此刻（画面直接跳到「现在」）
    }
    else if (a === 'move') moveMode = !moveMode;
    else if (a === 'home') {
      focusName = null;
      panOff = { x: 0, y: 0, z: 0 };
      camFocusTgt = { x: 0, y: 0, z: 0 };
      camDistTgt = 5.2 * AU_KM;
      tvInfoShown(false);
    }
    paintChips();
  });
  paintChips();
  /* 云图状态由 earthlive.js 广播，两个视图各自刷新药丸文字 */
  document.addEventListener('earthlive', paintChips);

  /* ---------------- 「回到此刻」小圆钮 ----------------
     手指拨过的球现在就停在拨到的角度（真实自转在底下照常走，只是慢到看不出）。
     这个小钮把偏移一次清掉，球面立刻回到「此刻真实该有的朝向」。
     平时很淡，只有真的被拨偏了才亮起来 —— 不抢焦点的星球，就不该有按钮压在那儿。 */
  const liveBtn = document.getElementById('tv-live');
  function pokedNow() {
    if (!focusName) return false;
    const pk = POKE[focusName];
    return !!(pk && (Math.abs(pk.yaw) > 0.012 || Math.abs(pk.pitch) > 0.012));
  }
  function tvBackToNow() {
    const nm = focusName;
    if (!nm) return;
    delete POKE[nm];
    /* 自转被关掉时相位停在关掉那一刻，这里重新锁到「此刻」——
       不然点下去只是回到某个旧时刻，不是「现在」。 */
    const p = PLANETS.find(x => x.name === nm);
    if (p) SPIN[nm] = spinOf(p, tvDay());
    lastInteract = Date.now();
  }
  window.tvBackToNow = tvBackToNow;
  if (liveBtn) {
    liveBtn.addEventListener('pointerdown', e => e.stopPropagation());
    liveBtn.addEventListener('click', e => { e.stopPropagation(); tvBackToNow(); });
  }

  /* ---------------- 搜索：输入名字直接飞过去 ----------------
     索引在打开时建一次（行星 / 卫星 / 彗星 / 太阳，共 40 多项），
     中英文都能搜：输入「火」能出火星、火卫一、火卫二；输入 "europa" 出木卫二。 */
  const TV_INDEX = [{ n: '太阳', en: 'SUN', type: 'sun', rKm: SUN_R_KM, c: '#ffcf6a' }];
  PLANETS.forEach(p => TV_INDEX.push({ n: p.name, en: p.en, type: 'planet', rKm: TV_R[p.name], c: p.color }));
  TV_COMETS.forEach(cm => TV_INDEX.push({ n: cm.n, en: cm.en, alt: cm.sn, type: 'comet', rKm: cm.rKm, c: cm.c }));
  Object.keys(TV_MOON_OF).forEach(nm => {
    const it = TV_MOON_OF[nm];
    TV_INDEX.push({ n: nm, en: it.m.e, type: 'moon', parent: it.parent, rKm: it.m.rKm, c: it.m.c });
  });
  const qEl = document.getElementById('tv-q');
  const qList = document.getElementById('tv-qlist');
  let qHits = [];
  function tvMatches(q) {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const rank = it => {
      const zh = it.n, en = (it.en || '').toLowerCase(), al = (it.alt || '');
      if (zh === s || en === s || al === s) return 0;
      if (zh.indexOf(s) === 0 || en.indexOf(s) === 0 || al.indexOf(s) === 0) return 1;
      if (zh.indexOf(s) >= 0 || en.indexOf(s) >= 0 || al.indexOf(s) >= 0) return 2;
      return 9;
    };
    const out = [];
    TV_INDEX.forEach(it => { const r = rank(it); if (r < 9) out.push({ it: it, r: r, t: it.type === 'moon' ? 0 : 1 }); });
    /* 同分里行星先出（搜「木」先给木星，再给木卫一…），再按名字长短 */
    out.sort((a, b) => a.r - b.r || b.t - a.t || a.it.n.length - b.it.n.length);
    return out.map(o => o.it);
  }
  function tvGoIndex(it) {
    if (it.type === 'planet') window.tvGoPlanet(it.n);
    else if (it.type === 'moon') window.tvGoMoon(it.n);
    else if (it.type === 'comet') window.tvGoComet(it.n);
    else {
      focusName = '太阳';
      panOff = { x: 0, y: 0, z: 0 };
      camFocusTgt = { x: 0, y: 0, z: 0 };
      camDistTgt = clampDist(SUN_R_KM * 3.0);
      tvShowInfo('太阳');
    }
    qList.classList.remove('show');
    qEl.blur();
  }
  function paintQ() {
    const q = qEl.value.trim();
    if (!q) { qList.classList.remove('show'); qHits = []; return; }
    qHits = tvMatches(q).slice(0, 6);
    if (!qHits.length) {
      qList.innerHTML = '<div class="q-none">' + t('没找到匹配的天体', 'No match') + '</div>';
    } else {
      qList.innerHTML = qHits.map((it, i) => {
        const kind = it.type === 'moon' ? t(it.parent + '的卫星', (TV_P_EN[it.parent] || it.parent) + ' moon')
                   : it.type === 'planet' ? t('行星', 'planet')
                   : it.type === 'comet' ? t('彗星', 'comet') : t('恒星', 'star');
        return '<div class="q-item" data-i="' + i + '">'
          + '<i class="q-dot" style="background:' + (it.c || '#9fb3c8') + '"></i>'
          + '<b>' + t(it.n, it.en) + '</b><em>' + kind + '</em></div>';
      }).join('');
    }
    qList.classList.add('show');
  }
  qEl.addEventListener('input', paintQ);
  qEl.addEventListener('focus', () => { if (qEl.value.trim()) paintQ(); });
  qEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') { if (qHits[0]) tvGoIndex(qHits[0]); }
    else if (e.key === 'Escape') { qList.classList.remove('show'); qEl.blur(); }
  });
  qList.addEventListener('click', e => {
    let el = e.target;
    while (el && el !== qList && !(el.dataset && el.dataset.i !== undefined)) el = el.parentNode;
    if (!el || el === qList) return;
    e.stopPropagation();
    const it = qHits[+el.dataset.i];
    if (it) tvGoIndex(it);
  });

  /* ---------------- 全屏（与经典版同一套 CSS 全屏 + App 内原生沉浸） ---------------- */
  const fsBtn = document.getElementById('tv-fs');
  let fsNative = false;
  function tvSysImmersive(on) {
    try {
      if (window.Android && typeof Android.setImmersive === 'function') Android.setImmersive(!!on);
    } catch (_) {}
  }
  function tvIsFs() { return wrap.classList.contains('solar-fs'); }
  /* 全屏 = 横屏：App 里走原生 setRequestedOrientation（WebView 的 screen.orientation.lock 不可靠），
     网页里退而用 Fullscreen API 的方向锁。 */
  function tvSysOrientation(on) {
    try {
      if (window.Android && typeof Android.setOrientation === 'function') {
        Android.setOrientation(on ? 'landscape' : 'portrait');
      }
    } catch (_) {}
    try {
      if (!window.Android && screen.orientation) {
        if (on) {
          if (screen.orientation.lock) {
            const pr = screen.orientation.lock('landscape');
            if (pr && pr.catch) pr.catch(function () {});
          }
        } else if (screen.orientation.unlock) {
          screen.orientation.unlock();
        }
      }
    } catch (_) {}
  }
  function tvSetFs(on) {
    wrap.classList.toggle('solar-fs', on);
    document.body.classList.toggle('solar-fs-on', on);
    if (fsBtn) fsBtn.textContent = on ? t('退出全屏', 'Exit') : t('全屏', 'Full');
    tvSysImmersive(on);
    tvSysOrientation(on);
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
        }
      } catch (_) {}
    }
    /* 尺寸变了要重建画布（fixed 铺满后 clientWidth 会变） */
    setTimeout(resize, 50);
    setTimeout(resize, 320);
  }
  if (fsBtn) fsBtn.addEventListener('click', function () { tvSetFs(!tvIsFs()); });

  /* 语言切换后原地刷新这张卡里的所有文字（不重建画布 —— 视角、缩放、选中都留着） */
  const CHIP_LABEL = {
    orbit: ['轨道', 'Orbits'], names: ['名字', 'Names'],
    light: ['光速圈', 'Light'], comet: ['彗星', 'Comets'], move: ['移动', 'Pan'], home: ['回太阳', 'Sun']
  };
  window.tvRelabel = function () {
    const e1 = document.querySelector('#tv-top .t1');
    const e2 = document.querySelector('#tv-top .t2');
    if (e1) e1.textContent = t('太阳系 · 真实比例', 'Solar System · True Scale');
    if (e2) e2.innerHTML = '<span class="live-dot"></span><b class="live-txt">'
      + t('实时位置', 'Live') + '</b> · ' + t('真透视 · 真实比例', 'true perspective · true scale');
    if (fsBtn) fsBtn.textContent = tvIsFs() ? t('退出全屏', 'Exit') : t('全屏', 'Full');
    chipEls.forEach(el => {
      const l = CHIP_LABEL[el.dataset.act];
      if (l) el.textContent = t(l[0], l[1]);
    });
    paintChips();
    if (infoBox.classList.contains('show') && focusName) tvShowInfo(focusName);
  };
  /* 供 app.js 的返回键调用 */
  window.tvExitFs = function () {
    if (!tvIsFs()) return false;
    tvSetFs(false);
    return true;
  };

  /* 首次进入的整屏文字说明已去掉：一开就是星空，别再糊一屏字 */

  tvCleanup = function () {
    window.removeEventListener('resize', resize);
    window.tvRelabel = null;
    /* 切走时把全屏状态收干净，否则菜单一会被卡在铺满状态 */
    if (tvIsFs()) tvSetFs(false);
    wrap.classList.remove('solar-fs');
    document.body.classList.remove('solar-fs-on');
  };

  /* 安卓返回键：全屏 → 退出全屏；有选中天体 → 退回太阳全景；否则交给系统 */
  window.tvBack = function () {
    if (tvIsFs()) { tvSetFs(false); return true; }
    if (focusName) {
      focusName = null;
      panOff = { x: 0, y: 0, z: 0 };
      camFocusTgt = { x: 0, y: 0, z: 0 };
      camDistTgt = 5.2 * AU_KM;
      tvInfoShown(false);
      return true;
    }
    return false;
  };

  /* ============================================================
     主循环
     ============================================================ */
  let tvLabels = [];
  function draw() {
    if (!document.getElementById('tv-canvas')) { tvAnimId = null; return; }   // 视图已被切走
    resize();
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    /* 两个 dt：
       · dt    —— 钳到 50ms，喂给时间轴/自转。卡一下也不让模拟时间瞬跳（星空会闪）。
       · rawDt —— 真实耗时（钳到 300ms），只喂相机缓动。小卫星第一次飞近要现生成程序化
                  贴图，手机上常有一两百毫秒的卡顿；相机缓动若也用钳过的 dt，这段卡顿
                  会被拉成「慢慢挪」的假运动。 */
    const nowMs = Date.now();
    const rawDt = nowMs - (draw._lt || nowMs);
    const dt = Math.min(50, rawDt);
    draw._lt = nowMs;
    /* UI 缩放：手机竖屏 1.0，桌面宽屏放大到 1.75（画布铺满窗口后 8.5px 的字在 1440 宽下太小） */
    const uiK = Math.max(1, Math.min(1.75, Math.min(W, H) / 460));
    spinT += dt / 1000;
    if (tvRate) tvExtra += (dt / 1000) * tvRate / 86400;   // 倍速：位置与自转一起走
    /* 公转冻结：选中天体后球体放大到一定尺寸，位置一变动就像整个画面在漂，
       角度白调；这里直接把时间冻住，拉远自动恢复真实时间 */
    const liveDay = tvDay();
    const fzR = !focusName ? 0
      : (TV_R[focusName] || (TV_MOON_OF[focusName] && TV_MOON_OF[focusName].m.rKm) || 0);
    /* 公转永不停：不管贴多近、不管开没开倍速，位置和自转都由「当前时刻」现算。
       旧逻辑在贴到 4.5 倍半径以内会把时间冻住并显示「公转已暂停」，
       用户要求「实时画面里公转一直在进行」，整段冻结已去掉。 */
    tvFreezeDay = null;
    const day = liveDay;
    tvSky(day);            // 天球：恒星时由 day 决定（实时模式下就是此刻）
    const movingNow = drag || pinching || (Date.now() - lastInteract < 180);
    if (typeof _sprLowQ !== 'undefined') _sprLowQ = movingNow;

    /* 空闲缓慢自转（有手指在屏幕上时不漂）。
       只在整个太阳系总览时转 —— 一旦盯住某颗行星，镜头必须钉死：
       原先这里无条件每秒转 1.49°，等于把地球的自转放快 357 倍（真实是每小时 15°，
       即每秒 0.00417°）。用户盯着地球看，明暗分界线几秒钟扫过半个球，
       根本不是「现在这一刻」的样子。真正该动的是地表（由 λ_sub 驱动），不是镜头。 */
    /* 空转自拍（原来的 0.000026 rad/s ≈ 5.4°/时）已去掉：
       那是镜头自己在慢慢转，不是天体在动。留着它，屏幕上「星空在飘」就有两个
       来源（真实恒星时 15.041°/时 + 这个假漂移），没法再用一个数字说清楚。
       现在镜头不动就真的不动，动只来自用户拖动。 */
    const idleSpinOK = false;

    /* 行星实时位置（公里） */
    const posKm = PLANETS.map(p => tvPlanetPos(p, day));
    /* 卫星实时位置：真实轨道倍数 × 行星半径，真实相位 */
    tvMoonsNow = [];
    PLANETS.forEach((p, i) => {
      const ms = TV_MOONS[p.name];
      if (!ms) return;
      const pw = posKm[i];
      for (let k = 0; k < ms.length; k++) {
        const m = ms[k];
        const st = tvMoonPos(p.name, m, day);
        tvMoonsNow.push({
          m: m, parent: p.name, pi: i,
          wx: pw.x + st.x, wy: pw.y + st.y, wz: pw.z + st.z,
          dist: st.dist, ang: st.ang
        });
      }
    });
    /* 彗星实时位置：真实轨道要素 + 真实过近日点时刻（位置随时在变，不能缓存） */
    tvCometsNow = [];
    TV_COMETS.forEach(cm => {
      const w = tvCometPos(cm, day);
      tvCometsNow.push({ cm: cm, wx: w.x, wy: w.y, wz: w.z, dSun: Math.hypot(w.x, w.y, w.z) });
    });
    /* 名字 → 世界坐标（注视点跟随、点选跳转都用这张表） */
    const bodyWorld = { '太阳': { x: 0, y: 0, z: 0 } };
    PLANETS.forEach((p, i) => { bodyWorld[p.name] = posKm[i]; });
    tvMoonsNow.forEach(o => { bodyWorld[o.m.n] = { x: o.wx, y: o.wy, z: o.wz }; });
    tvCometsNow.forEach(o => { bodyWorld[o.cm.n] = { x: o.wx, y: o.wy, z: o.wz }; });

    /* 注视点 = 基准点（跟随天体或日心）+ 平移偏移 */
    const fw0 = focusName ? bodyWorld[focusName] : null;
    if (fw0) {
      camFocusTgt = { x: fw0.x + panOff.x, y: fw0.y + panOff.y, z: fw0.z + panOff.z };
    } else {
      camFocusTgt = { x: panOff.x, y: panOff.y, z: panOff.z };
    }
    updateCamera(Math.min(300, rawDt));
    /* 自转：一直转，只有「手指按在画面上」这一瞬间才停（方便看清某个地貌）。
       球变大后照样转 —— 渲染侧有几何缓存，每 0.5° 只重采样一遍，不吃性能。 */
    const touching = ptrs.size > 0;
    if (!touching) {
      /* 真实自转：直接由当前时刻的 IAU 自转角 W 算相位，不再按帧累加一个随便定的速度。
         实时速度下地球 24 小时才转一圈 —— 肉眼看不出动，这是物理正确，不是坏了。
         想看出转动，用「时间」药丸把时间倍速放大。 */
      const spDay = tvDay();
      PLANETS.forEach(p => { SPIN[p.name] = spinOf(p, spDay); });
      tvSunSpin = ((spDay / 25.38) % 1 + 1) % 1;
    }

    /* 手拨过的球：停在拨到的地方，不再自己滚回去。
       以前松手 1 秒后指数衰减回原位，看着像「明明拨了却自己弹回来 / 画面没动」。
       真实自转仍然照常叠加在偏移上（实时档 24 小时才一圈，肉眼无感），
       所以要「停住」和「还在真实自转」两件事同时成立。
       想回到此刻的真实朝向，点右下角那个小圆钮（tvBackToNow）。 */
    let poking2 = touching && Object.keys(POKE).length > 0;
    if (liveBtn) {
      liveBtn.classList.toggle('on', pokedNow());
      liveBtn.classList.toggle('off', !focusName);
    }

    /* --- 轨道线：拆成小段，与天体一起按深度排序，近端才能盖住星球 --- */
    const orbitSegs = [];
    if (showOrbits) {
      const orbits = tvGetOrbits();
      PLANETS.forEach((p, i) => {
        const pts = orbits[i];
        const sel = focusName === p.name;
        const lw = sel ? 1.3 : 0.8;
        const col = sel ? 'rgba(236,226,196,0.8)' : 'rgba(206,198,176,0.24)';
        for (let k = 1; k < pts.length; k++) {
          const qa = tvProj(pts[k-1].x, pts[k-1].y, pts[k-1].z);
          const qb = tvProj(pts[k].x, pts[k].y, pts[k].z);
          if (!qa || !qb) continue;
          orbitSegs.push({ x1:qa.sx, y1:qa.sy, x2:qb.sx, y2:qb.sy,
            z:(qa.z+qb.z)/2, w:lw, c:col });
        }
      });

      /* 卫星轨道：只在镜头贴近母行星时画（远景下它们全叠成一个点，画了只是噪点） */
      PLANETS.forEach((p, i) => {
        const ms = TV_MOONS[p.name];
        if (!ms) return;
        const pw = posKm[i];
        const cd = Math.hypot(pw.x - camPos.x, pw.y - camPos.y, pw.z - camPos.z);
        const outer = ms[ms.length - 1].ar * TV_R[p.name];
        if (cd > outer * 2.8) return;
        const ti = tvMoonTilt(p.name), ci = Math.cos(ti), si = Math.sin(ti);
        ms.forEach(m => {
          const aKm = m.ar * TV_R[p.name];
          const sel = focusName === m.n;
          const lw = sel ? 1.1 : 0.7;
          const col = sel ? 'rgba(170,220,255,0.70)' : 'rgba(168,198,235,0.115)';
          let prev = null;
          for (let k = 0; k <= 48; k++) {
            const ang = k / 48 * TV_TAU;
            const r = aKm * (1 - (m.e2 || 0) * (m.e2 || 0)) / (1 + (m.e2 || 0) * Math.cos(ang - (m.w || 0) * TV_DEG));
            const zo = -Math.sin(ang) * r;
            const q = tvProj(pw.x + Math.cos(ang) * r, pw.y - zo * si, pw.z + zo * ci);
            if (q && prev) orbitSegs.push({ x1:prev.sx, y1:prev.sy, x2:q.sx, y2:q.sy,
              z:(prev.z+q.z)/2, w:lw, c:col });
            prev = q;
          }
        });
      });

      /* 彗星轨道：又扁又斜的长椭圆，和行星的黄道圆盘交叉 */
      if (showComets) {
        tvCometArcs().forEach(a => {
          const sel = focusName === a.cm.n;
          const lw = sel ? 1.2 : 0.75;
          const col = sel ? 'rgba(175,225,255,0.78)' : 'rgba(150,200,250,0.155)';
          a.segs.forEach(pts => {
            let prev = null;
            for (let k = 0; k < pts.length; k++) {
              const q = tvProj(pts[k].x, pts[k].y, pts[k].z);
              if (q && prev) orbitSegs.push({ x1:prev.sx, y1:prev.sy, x2:q.sx, y2:q.sy,
                z:(prev.z+q.z)/2, w:lw, c:col });
              prev = q;
            }
          });
        });
      }
    }
    if (showLight) tvDrawLightRings();

    /* --- 天体收集 + 由远到近排序 --- */
    tvLabels = [];
    tvLabelBoxes = [];
    tvLabelBoxes.push({ x: W - 268, y: 30, w: 268, h: 64 });   // 右上角药丸按钮
    tvLabelBoxes.push({ x: 0, y: 0, w: Math.min(W * 0.70, 300), h: 74 });   // 左上角标题
    tvBodiesScreen = [];

    const list = [];
    const sunQ = tvProj(0, 0, 0);
    if (sunQ) {
      const sunR = focalPx * SUN_R_KM / sunQ.z;
      list.push({ name: '太阳', q: sunQ, R: sunR, rKm: SUN_R_KM, wx: 0, wy: 0, wz: 0, z: sunQ.z, type: 'sun' });
    }
    PLANETS.forEach((p, i) => {
      const w = posKm[i];
      const q = tvProj(w.x, w.y, w.z);
      if (!q) return;
      const R = focalPx * TV_R[p.name] / q.z;
      list.push({ name: p.name, p: p, q: q, R: R, rKm: TV_R[p.name], wx: w.x, wy: w.y, wz: w.z, z: q.z, type: 'planet' });
    });
    /* 卫星：只有和母行星在屏幕上拉开 >2.5px 才单独成体，否则远景会糊成一团亮点 */
    const pq = PLANETS.map((p, i) => tvProj(posKm[i].x, posKm[i].y, posKm[i].z));
    tvMoonsNow.forEach(o => {
      const q = tvProj(o.wx, o.wy, o.wz);
      if (!q) return;
      const cp = pq[o.pi];
      if (cp && Math.hypot(q.sx - cp.sx, q.sy - cp.sy) < 2.5) return;
      if (q.sx < -80 || q.sx > W + 80 || q.sy < -80 || q.sy > H + 80) return;   // 屏幕外不画（省得每帧给看不见的卫星打光）
      const rKm = o.m.rKm;
      const R = focalPx * rKm / q.z;
      const parentR = (cp && cp.z > 1e3) ? focalPx * TV_R[o.parent] / cp.z : 0;
      const gapPar = cp ? Math.hypot(q.sx - cp.sx, q.sy - cp.sy) : 0;
      list.push({
        name: o.m.n, m: o.m, parent: o.parent, q: q, R: R, rKm: rKm, parentR: parentR, gapPar: gapPar,
        wx: o.wx, wy: o.wy, wz: o.wz, z: q.z, type: 'moon', color: o.m.c
      });
    });
    /* 轨道段也参与深度排序：近端盖住星球，远端被星球盖住 */
    orbitSegs.forEach(seg => list.push({ type:'orbitSeg', z:seg.z, seg:seg }));
    list.sort((a, b) => b.z - a.z);      // 远 → 近

    /* 彗星：彗核永远不足 1 像素，所以只按「彗发亮斑」投放，屏幕外的直接跳过 */
    if (showComets) {
      tvCometsNow.forEach(o => {
        const q = tvProj(o.wx, o.wy, o.wz);
        if (!q) return;
        if (q.sx < -140 || q.sx > W + 140 || q.sy < -140 || q.sy > H + 140) return;
        const R = focalPx * o.cm.rKm / q.z;
        list.push({
          name: o.cm.n, cm: o.cm, q: q, R: R, rKm: o.cm.rKm,
          wx: o.wx, wy: o.wy, wz: o.wz, z: q.z, type: 'comet', dSun: o.dSun
        });
      });
      list.sort((a, b) => b.z - a.z);
    }

    /* --- 逐个绘制 --- */
    let ghostNow = false;
    list.forEach(bd => {
      if (bd.type === 'orbitSeg') {
        const sg = bd.seg;
        ctx.beginPath(); ctx.moveTo(sg.x1, sg.y1); ctx.lineTo(sg.x2, sg.y2);
        ctx.lineWidth = sg.w; ctx.strokeStyle = sg.c; ctx.stroke();
        return;
      }
      const p = bd.p;
      const sel = focusName === bd.name;
      const look = bd.type === 'sun' ? null
                 : bd.type === 'moon' ? { tex: bd.m.tex || null, tilt: 0, atmo: null, bright: 1.05 }
                 : (TV_LOOK[bd.name] || { tex: 'mercury', tilt: 0, atmo: null, bright: 1 });

      /* 光照方向 = 天体指向太阳，转到视图坐标（sprite 的 lz 以「朝向观察者」为正） */
      let lx = 0, ly = 0, lz = 1;
      let lrx = 0, lry = 0, lrz = 1;      // 原始光向（不加任何偏置），算晨昏线位置用这个
      if (bd.type !== 'sun') {
        const len = Math.hypot(bd.wx, bd.wy, bd.wz) || 1;
        const Lx = -bd.wx / len, Ly = -bd.wy / len, Lz = -bd.wz / len;
        lrx = Lx * rgt.x + Ly * rgt.y + Lz * rgt.z;
        lry = Lx * upv.x + Ly * upv.y + Lz * upv.z;
        lrz = -(Lx * fwd.x + Ly * fwd.y + Lz * fwd.z);
        const LR = Math.hypot(lrx, lry, lrz) || 1;
        lrx /= LR; lry /= LR; lrz /= LR;
        /* 曾经这里给 lz 加了 0.22 的「地照偏置」，本意是让侧照时球别太暗。
           但那等于把光源往观察者方向硬拽 12.4°：太阳正好在球的侧面（lrz≈0）时，
           加完偏置整个球面 lam>0 —— 晨昏线被推到球的背面，整颗球看着是白天。
           用户凌晨打开地球看到一片亮，根子就在这一行。真实优先，删掉。 */
        lx = lrx; ly = lry; lz = lrz;
      }

      if (bd.type === 'sun') {
        const sdist = Math.hypot(camPos.x, camPos.y, camPos.z);
        const ga = Math.max(0.46, tvGhostAlpha(bd.R, SUN_R_KM, sdist));
        tvDrawSun(bd.q, bd.R, ga);
        if (ga < 0.985) { tvGhostEdge(bd.q, bd.R); ghostNow = true; }
      } else if (bd.type === 'moon') {
        /* 卫星：贴近母行星时才看得见；有贴图的上贴图，没有的画本色小球。
           卫星不做「放大变透明」—— 它们本来就小，透明了只会变成一团黑；
           想透过天体看背后，那是行星的事。 */
        const R = Math.max(0.85, bd.R);
        const ml = bd.m;
        const distKm = Math.hypot(bd.wx - camPos.x, bd.wy - camPos.y, bd.wz - camPos.z);
        ctx.globalAlpha = 1;
        if (R >= 2.4) {
          tvProcNeed(ml, R);   // 程序化贴图还没生成的话现在补一张
          /* 潮汐锁定：自转周期 = 公转周期，永远同一面朝向母行星。
             spin0 是「贴图零点校准」：等距圆柱图的 0° 经线不在图像正中，
             不补这一下，锁定的那一面正好是背对地球的背面（全是环形山）。 */
          const spin = (((ml.L0 + 360 * day / ml.P) * TV_DEG / TV_TAU + (ml.spin0 || 0)) % 1 + 1) % 1;
          /* 卫星是潮汐锁定的（永远同一面朝向母行星），所以「自转」对它们没意义 ——
             想看看背面，只能靠手指拨。手拨偏移叠加在锁定相位上，松手 1 秒淡回。 */
          const mpk = POKE[bd.name];
          const Rs = tvSpriteR(R, ml.tex);
          const spr = sphereSprite({
            tex: ml.tex || null, R: Rs, ss: tvSpriteSS(Rs), lx: lx, ly: ly, lz: lz,
            tilt: (mpk ? mpk.pitch : 0),
            spin: (((spin + (mpk ? mpk.yaw : 0)) % 1) + 1) % 1,
            viewLat: ml.viewLat || 0,
            bright: ml.bright || 1.06, fallback: ml.c, shape: TV_SHAPE[ml.e] || null
          });
          ctx.drawImage(spr, bd.q.sx - R, bd.q.sy - R, R * 2, R * 2);
        } else if (R >= 1.35) {
          const g2 = ctx.createRadialGradient(bd.q.sx - R * 0.32, bd.q.sy - R * 0.32, R * 0.08, bd.q.sx, bd.q.sy, R * 1.02);
          g2.addColorStop(0, '#fffdf6');
          g2.addColorStop(0.42, ml.c);
          g2.addColorStop(1, 'rgba(12,14,20,1)');
          ctx.fillStyle = g2;
          ctx.beginPath(); ctx.arc(bd.q.sx, bd.q.sy, R, 0, TV_TAU); ctx.fill();
        } else {
          /* 光点标记：真实大小远小于 1px，但得能看见它在轨道上跑 */
          const rr = 3.4;
          const g2 = ctx.createRadialGradient(bd.q.sx, bd.q.sy, 0, bd.q.sx, bd.q.sy, rr);
          g2.addColorStop(0.00, 'rgba(255,255,252,1)');
          g2.addColorStop(0.26, hexToRgba(ml.c, 0.92));
          g2.addColorStop(0.55, hexToRgba(ml.c, 0.34));
          g2.addColorStop(1.00, 'rgba(0,0,0,0)');
          ctx.fillStyle = g2;
          ctx.beginPath(); ctx.arc(bd.q.sx, bd.q.sy, rr, 0, TV_TAU); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,250,0.98)';
          ctx.beginPath(); ctx.arc(bd.q.sx, bd.q.sy, 1.15, 0, TV_TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (bd.type === 'comet') {
        /* 彗星：彗发 + 双彗尾；镜头贴近时能看到漆黑的彗核 */
        const distKm = Math.hypot(bd.wx - camPos.x, bd.wy - camPos.y, bd.wz - camPos.z);
        ctx.globalAlpha = tvGhostAlpha(Math.max(bd.R, 2.4), bd.rKm, distKm);
        tvDrawComet(bd, sel);
        ctx.globalAlpha = 1;
      } else if (bd.R >= 1.2) {
        /* 有真实大小可画 */
        const R = Math.max(1.4, bd.R);
        const distKm = Math.hypot(bd.wx - camPos.x, bd.wy - camPos.y, bd.wz - camPos.z);
        const ga = tvGhostAlpha(R, bd.rKm, distKm);
        const sq = Math.abs(fwd.y);       // 视线与黄道夹角（近似环的压扁率）
        ctx.globalAlpha = ga;
        if (look.ring && R >= 7) tvDrawRing(bd.q, R, sq, false);
        if (R >= 6) {
          if (look.atmo) {
            const gR = R * 1.5;
            const ag = ctx.createRadialGradient(bd.q.sx, bd.q.sy, R * 0.92, bd.q.sx, bd.q.sy, gR);
            ag.addColorStop(0, 'rgba(' + look.atmo[0] + ',' + look.atmo[1] + ',' + look.atmo[2] + ',0.16)');
            ag.addColorStop(1, 'rgba(' + look.atmo[0] + ',' + look.atmo[1] + ',' + look.atmo[2] + ',0)');
            ctx.fillStyle = ag;
            ctx.beginPath(); ctx.arc(bd.q.sx, bd.q.sy, gR, 0, TV_TAU); ctx.fill();
          }
          if (R < Math.max(W, H) * 1.3) {
            /* 贴图按档重建，再缩放成屏幕上真实大小（所以能一直放大到糊满屏） */
            const Rs0 = tvSpriteR(R, look.tex);
            /* 连续自转的开销：每换一个自转角都要重画一遍球面。
               转动时把 sprite 画布压到 400px 以内、贴图取样走最近邻（少读 3 次内存），
               一帧只要 5~8ms，转起来才连贯；手指按住（自转暂停）立刻切回满配 + 双线性，
               那会儿看的是细节，要最清楚。手拨星球时和自转一样走低配，否则拖起来会卡。 */
            const spinningFast = !touching || poking || poking2 || (Date.now() - lastInteract < 200);
            const pkv = POKE[bd.name];
            let Rs = Rs0, ss = tvSpriteSS(Rs0);
            if (spinningFast && Rs * 2 * ss > SPIN_CAP_PX) {
              if (Rs * 2 > SPIN_CAP_PX) Rs = SPIN_CAP_PX / 2;
              ss = Math.max(1, SPIN_CAP_PX / (Rs * 2));
            }
            /* 贴图朝向：不能再拿「自转角 / 360」直接当相位了 —— 那只说明球自己转了多少，
               不说明太阳在哪。这里先由 IAU 自转极 + 自转角求出**此刻太阳正对的经度**，
               再让贴图上那条经线落到光向量（lx,ly,lz）所在的位置：
                 spin = 0.5 + (日下点经度 − 光向量在贴图上的经度) / 2π
               0.5 是因为等距圆柱贴图的 u=0 在 180°W，经度 0 落在图幅正中。
               这样晨昏线才会落在真实经度上 —— 成都此刻在夜侧，地球那边就真的是暗的。 */
            const tilt = look.tilt + (pkv ? pkv.pitch : 0);
            const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
            const lonLit = Math.atan2(lrx * cosT - lry * sinT, lrz);
            const ss_ = subsolarOf(p, day, [-bd.wx, -bd.wy, -bd.wz]);
            const spin = ss_
              ? ((((0.5 + (ss_.lam - lonLit) / TV_TAU) + (pkv ? pkv.yaw : 0)) % 1) + 1) % 1
              : ((((SPIN[bd.name] || 0) + (pkv ? pkv.yaw : 0) + ((bd.m && bd.m.spin0) || 0)) % 1) + 1) % 1;
            const spr = sphereSprite({
              tex: look.tex, R: Rs, ss: ss, lx: lx, ly: ly, lz: lz,
              tilt: tilt,
              spin: spin,
              viewLat: look.viewLat || 0,
              nearest: spinningFast,
              atmo: look.atmo || null, cloud: look.cloud || null, cloudAmt: look.cloudAmt,
              night: look.night || null,
              bright: look.bright || 1, fallback: p.color
            });
            ctx.drawImage(spr, bd.q.sx - R, bd.q.sy - R, R * 2, R * 2);
          } else {
            /* 镜头已经在星球内部：整屏铺一层极淡的球体色，保留「在里面」的感觉 */
            ctx.fillStyle = hexToRgba(p.color, 0.12);
            ctx.fillRect(0, 0, W, H);
          }
        } else {
          const gr = Math.max(2.4, R * 2.1);
          const g2 = ctx.createRadialGradient(bd.q.sx, bd.q.sy, 0, bd.q.sx, bd.q.sy, gr);
          g2.addColorStop(0, hexToRgba(p.color, 0.95));
          g2.addColorStop(0.35, hexToRgba(p.color, 0.4));
          g2.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g2;
          ctx.beginPath(); ctx.arc(bd.q.sx, bd.q.sy, gr, 0, TV_TAU); ctx.fill();
          ctx.fillStyle = 'rgba(255,250,238,0.7)';
          ctx.beginPath(); ctx.arc(bd.q.sx, bd.q.sy, Math.max(0.7, R * 0.5), 0, TV_TAU); ctx.fill();
        }
        if (look.ring && R >= 7) tvDrawRing(bd.q, R, sq, true);
        ctx.globalAlpha = 1;
        if (ga < 0.985) { tvGhostEdge(bd.q, R); ghostNow = true; }

      } else {
        /* 不足 1.2 像素：光点标记（HUD 有说明：实际大小比这还小） */
        const gr = 2.6;
        const g2 = ctx.createRadialGradient(bd.q.sx, bd.q.sy, 0, bd.q.sx, bd.q.sy, gr);
        g2.addColorStop(0, hexToRgba(p.color, 0.95));
        g2.addColorStop(0.4, hexToRgba(p.color, 0.35));
        g2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g2;
        ctx.beginPath(); ctx.arc(bd.q.sx, bd.q.sy, gr, 0, TV_TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,252,244,0.9)';
        ctx.beginPath(); ctx.arc(bd.q.sx, bd.q.sy, 0.8, 0, TV_TAU); ctx.fill();
      }

      /* 选中标记：原来在天体四角画四道斜线，会跟着球体一起放大、糊在表面上，去掉 */

      tvBodiesScreen.push({ name: bd.name, type: bd.type, parent: bd.parent, sx: bd.q.sx, sy: bd.q.sy, R: bd.R, rKm: bd.rKm, wx: bd.wx, wy: bd.wy, wz: bd.wz });

      /* 标签（天体大到占掉屏幕三分之一就不标了，字会飘到屏幕边上） */
      if (showNames && bd.R < H * 0.30) {
        if (bd.type === 'comet') {
          /* 彗星名：只在靠近太阳（有彗尾）、离得近或选中时才标，免得 12 个名字糊满屏 */
          const act = Math.min(1, 1.25 / (bd.dSun / AU_KM + 0.18));
          if (sel || act > 0.25 || bd.R > 5) {
            tvLabels.push({
              sx: bd.q.sx, sy: bd.q.sy, R: Math.max(bd.R, 3),
              text: t(bd.cm.n, bd.cm.en),
              sub: sel ? (t('距日', 'From Sun') + ' ' + tvFmtAU(bd.dSun) + ' · ' + tvFmtLight(bd.dSun))
                       : (bd.R > 10 && LANG !== 'en' ? bd.cm.en : null),
              fs: 8.5, sel: sel, prio: 4, tint: '150,215,255',
              name: bd.name, type: bd.type, rKm: bd.rKm
            });
          }
        } else if (bd.type === 'moon') {
          /* 卫星名字：太小就不标（免得一圈小字糊在行星上），选中时一定标 */
          if ((bd.R >= 1.5 || (bd.parentR > 7) || sel) && (sel || bd.gapPar > 30)) {
            const par = bd.m ? bd.m : null;
            const pw = bodyWorld[bd.parent] || { x: bd.wx, y: bd.wy, z: bd.wz };
            const md = Math.hypot(bd.wx - pw.x, bd.wy - pw.y, bd.wz - pw.z);
            const sub = sel
              ? (t('绕', 'Orbits') + t(bd.parent, TV_P_EN[bd.parent] || bd.parent) + ' ' + tvFmtKm(md) + ' · '
                 + (par.P < 2 ? (par.P * 24).toFixed(1) + t(' 小时', ' h') : par.P.toFixed(1) + t(' 天', ' d')))
              : (bd.R > 22 && LANG !== 'en' ? par.e : null);
            tvLabels.push({
              sx: bd.q.sx, sy: bd.q.sy, R: Math.max(bd.R, 1.5),
              text: t(bd.name, par.e), sub: sub,
              fs: 8.5, sel: sel, prio: 3,
              name: bd.name, type: bd.type, rKm: bd.rKm
            });
          }
        } else {
          const dSun = Math.hypot(bd.wx, bd.wy, bd.wz);
          /* 太阳没有 p 对象，这里不能直接读 p.en */
          const enName = bd.type === 'sun' ? 'SUN' : ((bd.p && bd.p.en) || bd.name);
          const sub = sel
            ? (bd.type === 'sun' ? t('恒星', 'Star') : t('距日', 'From Sun') + ' ' + tvFmtAU(dSun) + ' · ' + tvFmtLight(dSun))
            : (bd.R > 26 && LANG !== 'en' ? enName : null);
          tvLabels.push({
            sx: bd.q.sx, sy: bd.q.sy, R: Math.max(bd.R, 2),
            text: (LANG === 'en' ? enName : bd.name).toUpperCase(), sub: sub,
            fs: bd.R > 26 ? 10 : 9, sel: sel,
            prio: (bd.name === '地球' ? -1 : (bd.R > 14 ? 0 : 2)),
            name: bd.name, type: bd.type, rKm: bd.rKm
          });
        }
      }
    });

    /* --- 名牌统一绘制（先大后小，避让不叠字） --- */
    tvLabels.sort((a, b) => (a.prio - b.prio) || (b.fs - a.fs));
    const mono = 'ui-monospace, Menlo, monospace';
    tvLabels.forEach(L => {
      const fsz = L.fs * uiK;
      const tw = Math.max(L.text.length * fsz * 0.66, L.sub ? L.sub.length * 8.5 * uiK * 0.6 : 0);
      const cands = [
        [L.sx + L.R + 6, L.sy - L.R + 2],
        [L.sx - L.R - 6 - tw, L.sy - L.R + 2],
        [L.sx - tw / 2, L.sy - L.R - 8 * uiK],
        [L.sx + L.R + 6, L.sy + L.R + fsz]
      ];
      const boxH = L.sub ? fsz + 14 * uiK : fsz + 3;          // 副标题也占位，否则会压到别的名字上
      for (let c = 0; c < cands.length; c++) {
        if (!tvCanLabel(cands[c][0], cands[c][1] - fsz, tw, boxH)) continue;
        ctx.font = (L.sel ? '600 ' : '') + fsz.toFixed(1) + 'px ' + mono;
        ctx.fillStyle = L.tint ? 'rgba(' + L.tint + ',' + (L.sel ? 0.94 : 0.52) + ')'
          : (L.sel ? 'rgba(190,232,255,0.95)' : 'rgba(198,212,238,0.62)');
        ctx.fillText(L.text, cands[c][0], cands[c][1]);
        if (L.sub) {
          ctx.font = (8.5 * uiK).toFixed(1) + 'px ' + mono;
          ctx.fillStyle = 'rgba(170,188,220,0.45)';
          ctx.fillText(L.sub, cands[c][0], cands[c][1] + 11 * uiK);
        }
        /* 记录名牌实际屏幕矩形，点文字也能选中这颗星（含副标题，四周放宽 4px 好点） */
        if (L.name) L.hit = { x: cands[c][0] - 4, y: cands[c][1] - fsz - 4,
                              w: tw + 8, h: boxH + 8 };
        break;
      }
    });

    /* --- HUD ---
       底部有 DOM 覆盖层（信息卡 / 微调面板），canvas 的 HUD 会被它们盖住；
       先算出可用的底边，把整条 HUD 往上摞，别在半透明卡片底下透出一行花字 */
    const infoPad = tvHudPad > 0 ? 50 : 10;
    const cardTopY = infoH > 0 ? (H - infoH - infoPad - 12) : 1e9;
    const hudBot = Math.min(cardTopY, H);
    const yLegend = hudBot < H ? (hudBot - 8) : (H - tvHudPad - 9);
    const yTime = yLegend - 13 * uiK;
    const padL = 12 * uiK;
    ctx.textAlign = 'left';
    const sd = new Date((day + J2000_JD - 2440587.5) * 86400000);
    const p2 = n => ('0' + n).slice(-2);
    ctx.font = (8.5 * uiK).toFixed(1) + 'px ui-monospace, Menlo, monospace';
    ctx.fillStyle = 'rgba(130,215,175,0.55)';
    ctx.fillText(p2(sd.getMonth() + 1) + '-' + p2(sd.getDate()) + ' ' + p2(sd.getHours()) + ':' + p2(sd.getMinutes()) + ' · ' + t('实时', 'LIVE'), padL, yTime);
    ctx.fillStyle = 'rgba(150,190,235,0.32)';
    /* 把天文学上真正在动的那个量写出来：恒星时 15.041°/时 */
    ctx.fillText(t('真透视 · 真实大小 · 真实距离 · 天球 15.041°/时（恒星时）',
                   'true perspective · true size · true distance · sky 15.041°/h sidereal'), padL, yLegend);

    /* 动态比例尺：按注视点深度换算每像素多少公里 */
    const focusZ = Math.hypot(camFocus.x - camPos.x, camFocus.y - camPos.y, camFocus.z - camPos.z);
    const kmPerPx = focusZ / focalPx;
    const candidates = [1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, AU_KM / 5, AU_KM / 2, AU_KM, AU_KM * 2, AU_KM * 5, AU_KM * 10, AU_KM * 20];
    let bar = candidates[0];
    for (let i = 0; i < candidates.length; i++) {
      if (candidates[i] / kmPerPx <= 150) bar = candidates[i];
    }
    const barPx = bar / kmPerPx;
    const y0 = yLegend - 34 * uiK;
    /* 贴到脸上时关掉比例尺：那会儿整屏都是星球表面，一条横线会像是划痕 */
    const veryClose = fzR > 0 && camDist < fzR * 12;
    if (!veryClose) {
      const tk = 3 * uiK;
      ctx.strokeStyle = 'rgba(160,190,230,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, y0); ctx.lineTo(padL + barPx, y0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(padL, y0 - tk); ctx.lineTo(padL, y0 + tk); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(padL + barPx, y0 - tk); ctx.lineTo(padL + barPx, y0 + tk); ctx.stroke();
      ctx.fillStyle = 'rgba(150,185,225,0.38)';
      ctx.fillText(bar >= AU_KM ? tvFmtAU(bar) : tvFmtKm(bar), padL, y0 - 6 * uiK);
    }

    ctx.textAlign = 'right';
    /* 和左边那行图例错开上下两行：同一行会叠成一团 */
    ctx.fillStyle = 'rgba(150,185,225,0.42)';
    ctx.fillText(t('镜头距注视点 ', 'Camera ') + tvFmtKm(focusZ)
      + (focusName ? t(' · 跟随 ', ' · following ') + t(focusName, TV_P_EN[focusName] || focusName) : '')
      , W - padL, yTime);
    if (ghostNow) {
      ctx.fillStyle = 'rgba(150,210,255,0.55)';
      ctx.fillText(t('已放大到透明 · 可透过它看到背后', 'Zoomed translucent — you can see through it'), W - padL, yTime - 13 * uiK);
    }
    /* 没认准任何天体时给一句操作提示 —— 「点一下星球就飞过去」是这个视图最
       容易被忽略的用法。认准之后就不啰嗦了。 */
    ctx.textAlign = 'center';
    if (!focusName) {
      const pulse = 0.58 + 0.12 * Math.sin(Date.now() / 780);
      ctx.font = (10.5 * uiK).toFixed(1) + 'px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = 'rgba(200,222,248,' + pulse.toFixed(2) + ')';
      ctx.fillText(t('点一下星球就会放大飞过去 · 按住星球拖动可以翻转看背面',
                     'Tap a planet to fly in · press & drag a body to spin it around'), W / 2, y0 - 26 * uiK);
    }
    /* 数据不全的卫星：模型和贴图都是推演出来的，翻转看到的细节不可当真 */
    if (tvNoDataMoon()) {
      ctx.font = (9.5 * uiK).toFixed(1) + 'px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = 'rgba(255,196,120,0.62)';
      ctx.fillText(t('该卫星探测数据不全 · 表面为程序化推演，非实测影像',
                     'Incomplete survey data — surface is procedural, not real imagery'), W / 2, y0 - 40 * uiK);
    }
    ctx.textAlign = 'left';

    tvAnimId = requestAnimationFrame(draw);
  }

  /* 土星环带、海王星云带的原始贴图对比度太低，先提一道 */
  tvBoostTex('saturn', 'contrast(1.45) brightness(0.99)');
  tvBoostTex('neptune', 'contrast(1.30)');
  tvBoostTex('jupiter', 'contrast(1.06)');

  draw();
}

/* 关闭真实比例视图（切回菜单一时调用） */
function stopTrueView() {
  if (tvAnimId) { cancelAnimationFrame(tvAnimId); tvAnimId = null; }
  if (tvCleanup) { try { tvCleanup(); } catch (_) {} tvCleanup = null; }
}
