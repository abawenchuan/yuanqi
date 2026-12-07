/* ============ 实时云图（NASA GIBS 极轨真彩）============
   每 2 小时拉一次「当前可用的最新」全球真彩色卫星影像，逐像素拼成一张无缺口的
   地球日面贴图，顶替 earth_day。晨昏线、夜面灯光、大气散射全部沿用原逻辑。

   为什么用极轨而不是静止卫星：
     GIBS 上的 GOES / Himawari 图层是云顶温度伪彩（蓝绿黄红的花斑），当云量灰度用
     会变成彩色噪点；而且单颗静止星只能覆盖一个半球。极轨真彩是真正的彩色影像，
     5 颗星叠起来九成以上，剩下的用前一天补、再缺用离线贴图补。

   时效必须说清楚：
     极轨卫星每天固定时刻过境（Terra 上午、Aqua 下午），GIBS 按日打包，
     T+数小时才铺满全球。所以「每 2 小时更新」更新的是最近可用的最新一张，
     不是「此刻头顶的云」。数据时刻写在药丸和 HUD 上，不谎称实时。
*/
(function () {
  'use strict';

  const W = 2048, H = 1024;
  const WMS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi'
    + '?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&STYLES=&FORMAT=image/jpeg'
    + '&WIDTH=' + W + '&HEIGHT=' + H + '&CRS=EPSG:4326&BBOX=-90,-180,90,180';

  /* 只用三颗 VIIRS。
     MODIS（Terra/Aqua）覆盖更高，但单张图整体压得暗、还带几十条斜向扫描缺口，
     叠进来以后球面上是一格一格的方块和斜带 —— 覆盖率 +8%，观感掉一半，不划算。
     VIIRS 刈幅宽、拼接连续，三颗叠起来 82% 覆盖，剩下的交给前一天和离线贴图。 */
  const LAYERS = [
    'VIIRS_SNPP_CorrectedReflectance_TrueColor',
    'VIIRS_NOAA20_CorrectedReflectance_TrueColor',
    'VIIRS_NOAA21_CorrectedReflectance_TrueColor'
  ];

  const REFRESH_MS = 2 * 3600 * 1000;   // 两小时
  const COVER_OK = 0.92;                // 当天铺到 92% 就不再翻前一天的图
  const CACHE_KEY = 'earthLiveCloudV1';

  /* 离线原图先存下来：一旦被实时图顶替，SOLAR_TEXTURES.earth_day 就变了，
     关掉开关时要能还原，所以这份必须留在闭包里。 */
  const BASE_URI = (typeof SOLAR_TEXTURES !== 'undefined' && SOLAR_TEXTURES.earth_day) || '';
  /* 离线贴图的显示亮度（1.12）是给那张偏暗的精修图配的；真彩图本来就亮，
     再乘 1.12 会整颗过曝成白球，所以开着云图时用 1.0。 */
  const BASE_BRIGHT = 1.12;

  const st = {
    on: false, busy: false, at: 0, day: '', cover: 0,
    note: '', timer: 0, pending: null
  };

  const subs = [];                       // 状态变化回调（两个视图的 UI 都挂在这里）
  function emit() {
    document.dispatchEvent(new CustomEvent('earthlive'));
    subs.forEach(f => { try { f(st); } catch (e) {} });
  }

  function ymd(d) { return d.toISOString().slice(0, 10); }
  function dayOf(off) { return ymd(new Date(Date.now() + off * 86400000)); }

  /* ---------------- 取图 ---------------- */
  function loadSrc(uri) {
    return new Promise(resolve => {
      if (!uri) return resolve(null);
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = uri;
    });
  }
  function grab(layer, day) {
    return loadSrc(WMS + '&LAYERS=' + layer + '&TIME=' + day);
  }
  function canvasOf() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    return c;
  }
  function pixelsOf(img) {
    try {
      const g = canvasOf().getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, W, H);
      return g.getImageData(0, 0, W, H).data;
    } catch (e) {
      return null;                     // 跨域污染 / 解码失败：跳过这颗星
    }
  }

  /* ---------------- 调色 ----------------
     GIBS 给的是大气校正后的原始反射率，海洋是灰蓝（R.198 G.224 B.264），
     app 里那张精修贴图的海洋是深蓝（R.144 G.247 B.419）。直接拼上去，
     一眼就能看出「一块灰白一块深蓝」，尤其接缝压在太平洋上时。
     所以按「暗部（海洋、陆地）对齐到原贴图，亮部（云）保持不动」来做：
       · 统计实拍像素里 lum < 0.40 的那部分，算出逐通道均值差；
       · 这个差值只按亮度加权施加 —— lum 越低越足，逼近 0.92（云）时衰减到 0；
       · 饱和度同样只抬暗部，云不能被染色。
     基准均值是从离线 earth_day 上量出来的常量（这张图不会变），省一次全图统计。 */
  const REF_DARK = [0.1436, 0.2465, 0.4186];
  const DARK_T = 0.40, GRADE_SAT = 1.22, GRADE_CON = 1.00;

  /* 判断一个像素是不是「有效观测」。
     极轨单张图里到处是没扫到的黑边（MODIS 更夸张，整条整条的斜向缺口）。
     这些黑边在 JPEG 里会带一圈红色振铃（R 几十、G/B 接近 0），
     只按“够不够亮”判会把它当成实测像素吃进去，球面上就出现一片片红绿斑。 */
  function blankPx(r, g, b) {
    if (r + g + b < 66) return true;                         // 黑边 / 极夜
    const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
    if ((mx - mn) > 90) return true;                         // 单通道独大 = 坏像元
    /* 缺测像元在 GIBS 里被填成饱和的洋红/红（每张图 0.03%~0.12%，
       面积虽小但一片一片很扎眼）。沙漠的红土不会同时满足这三条。 */
    return (r > 90 && r > g * 1.7 && r > b * 1.5);
  }

  /* 单张影像的逐通道偏移：把它自己的暗部（海洋、陆地）拉齐到 REF_DARK。
     每张图各自校色是必须的 —— 五颗星过境时刻不同、大气条件不同，整体偏色也不同。 */
  function tileShift(src, total) {
    let sr = 0, sg = 0, sb = 0, sn = 0;
    for (let p = 0, i = 0; p < total; p++, i += 4) {
      const r = src[i], g = src[i + 1], b = src[i + 2];
      if (blankPx(r, g, b)) continue;
      if (0.299 * r + 0.587 * g + 0.114 * b >= DARK_T * 255) continue;
      sr += r; sg += g; sb += b; sn++;
    }
    if (!sn) return [0, 0, 0];
    return [REF_DARK[0] * 255 - sr / sn, REF_DARK[1] * 255 - sg / sn, REF_DARK[2] * 255 - sb / sn];
  }
  /* 调一个像素：对比度 → 按亮度加权抬饱和（云那儿权重为 0，保持白） */
  function gradeAt(v, d) {
    let x = (v + d) / 255;
    x = 0.5 + (x - 0.5) * GRADE_CON;
    return x;
  }

  /* 当天各图累加（重叠区取均值，硬拼接缝就是这么化掉的） */
  function accTile(src, acc, cnt, total) {
    const sh = tileShift(src, total);
    let add = 0;
    for (let p = 0, i = 0; p < total; p++, i += 4) {
      const r0 = src[i], g0 = src[i + 1], b0 = src[i + 2];
      if (blankPx(r0, g0, b0)) continue;
      const r = gradeAt(r0, sh[0]), g = gradeAt(g0, sh[1]), b = gradeAt(b0, sh[2]);
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      let w = (0.92 - l) / 0.72;
      if (w < 0) w = 0; else if (w > 1) w = 1;
      const k = 1 + (GRADE_SAT - 1) * w;
      acc[p] += (l + (r - l) * k) * 255;
      acc[total + p] += (l + (g - l) * k) * 255;
      acc[total * 2 + p] += (l + (b - l) * k) * 255;
      cnt[p]++; add++;
    }
    return add;
  }

  /* 前一天的图：只补当天没有的像素 */
  function fillTile(src, out, shot, total) {
    const sh = tileShift(src, total);
    let add = 0;
    for (let p = 0, i = 0; p < total; p++, i += 4) {
      if (shot[p]) continue;
      const r0 = src[i], g0 = src[i + 1], b0 = src[i + 2];
      if (blankPx(r0, g0, b0)) continue;
      const r = gradeAt(r0, sh[0]), g = gradeAt(g0, sh[1]), b = gradeAt(b0, sh[2]);
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      let w = (0.92 - l) / 0.72;
      if (w < 0) w = 0; else if (w > 1) w = 1;
      const k = 1 + (GRADE_SAT - 1) * w;
      out[i] = (l + (r - l) * k) * 255;
      out[i + 1] = (l + (g - l) * k) * 255;
      out[i + 2] = (l + (b - l) * k) * 255;
      shot[p] = 1; add++;
    }
    return add;
  }

  /* ---------------- 合成 ----------------
     分层：当天 5 颗（重叠区平均）→ 前一天 5 颗（只补当天没有的）→ 离线贴图。
     层内平均是为了把卫星过境的硬边界化掉；跨层不平均，否则前一天的云会糊进当天。
     每批并发拉（串行拉 10 张要 20 多秒，并发只等最慢的那张）。 */
  async function compose(onStep) {
    const base = await loadSrc(BASE_URI);
    if (!base) throw new Error('no base');
    const cv = canvasOf();
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(base, 0, 0, W, H);
    const img = g.getImageData(0, 0, W, H);
    const out = img.data;
    const total = W * H;
    const basePx = new Uint8ClampedArray(out);       // 底图副本：最后补红点用
    const shot = new Uint8Array(total);              // 已经有实拍像素
    const acc = new Uint16Array(total * 3);          // 当天的累加器（重叠区靠它平均）
    const cnt = new Uint8Array(total);
    let live = 0;

    const days = [dayOf(0), dayOf(-1)];
    const dayLive = [0, 0];

    /* 第一层：当天，累加后取均值 */
    if (onStep) onStep('下载今日影像');
    let imgs = await Promise.all(LAYERS.map(l => grab(l, days[0])));
    if (onStep) onStep('拼合今日影像');
    for (let li = 0; li < imgs.length; li++) {
      if (!imgs[li]) continue;
      const src = pixelsOf(imgs[li]);
      if (!src) continue;
      dayLive[0] += accTile(src, acc, cnt, total);
    }
    for (let p = 0, i = 0; p < total; p++, i += 4) {
      const n = cnt[p];
      if (!n) continue;
      out[i] = acc[p] / n;
      out[i + 1] = acc[total + p] / n;
      out[i + 2] = acc[total * 2 + p] / n;
      shot[p] = 1; live++;
    }

    /* 第二层：前一天，只填当天没扫到的空洞（不平均，不糊） */
    if (live / total < COVER_OK) {
      if (onStep) onStep('下载昨日影像补齐');
      imgs = await Promise.all(LAYERS.map(l => grab(l, days[1])));
      if (onStep) onStep('补齐缺口');
      for (let li = 0; li < imgs.length; li++) {
        if (!imgs[li]) continue;
        const src = pixelsOf(imgs[li]);
        if (!src) continue;
        dayLive[1] += fillTile(src, out, shot, total);
      }
      live = 0;
      for (let p = 0; p < total; p++) if (shot[p]) live++;
    }

    /* 最后一道：把残留的饱和洋红点按底图补掉。
       源图里这类点已经滤过一遍，剩下的少量是调色时被推出来的 —— 但只要还在，
       JPEG 的色度子采样就会在其周围再炸出一圈（实测同一张图 PNG 458 个、JPEG 3039 个），
       球面上正好落在澳洲北边那一片碎云里，很难看。 */
    let fixed = 0;
    for (let p = 0, i = 0; p < total; p++, i += 4) {
      const r = out[i], g = out[i + 1], b = out[i + 2];
      if (!(r > 90 && r > g * 1.7 && r > b * 1.5)) continue;
      out[i] = basePx[i]; out[i + 1] = basePx[i + 1]; out[i + 2] = basePx[i + 2];
      fixed++;
    }

    /* 调色已经在拼合时逐图做完了；离线底图那块本身是原贴图的色，不能再动 */
    g.putImageData(img, 0, 0);
    /* 大部分像素来自哪天，就标哪天：早上当天只扫了 20% 时，屏幕上主要还是前一天的云，
       药丸上写今天的日期就是骗人。 */
    const mainDay = dayLive[1] > dayLive[0] ? days[1] : days[0];
    return { uri: cv.toDataURL('image/jpeg', 0.88), cover: live / total, mainDay: mainDay, fixed: fixed };
  }

  /* ---------------- 缓存 ----------------
     存 localStorage 而不是 IndexedDB：APK 是从 file:// 加载的，
     IndexedDB 在 file:// 下直接抛 SecurityError，localStorage 反而能用。 */
  function saveCache(o) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(o)); } catch (e) {}
  }
  function readCache() {
    try {
      const s = localStorage.getItem(CACHE_KEY);
      if (!s) return null;
      const o = JSON.parse(s);
      if (!o || !o.uri || !o.at) return null;
      return o;
    } catch (e) { return null; }
  }

  /* ---------------- 套用到画面 ---------------- */
  function apply(uri) {
    SOLAR_TEXTURES.earth_day = uri;
    if (typeof _solarTexStore !== 'undefined') delete _solarTexStore.earth_day;
    if (typeof _sprCache !== 'undefined') _sprCache.clear();
    /* 真彩图本身带云，再叠灰度云层会变成两层云：这儿把云层摘掉，
       关掉开关时再挂回去。 */
    if (typeof TV_LOOK !== 'undefined' && TV_LOOK['地球']) {
      TV_LOOK['地球'].cloud = null;
      TV_LOOK['地球'].bright = 1.0;
    }
    if (window.__SOLAR_LOOK && window.__SOLAR_LOOK['地球']) {
      window.__SOLAR_LOOK['地球'].cloud = null;
      window.__SOLAR_LOOK['地球'].bright = 1.0;
    }
    if (typeof _solarTexRedraw === 'function') { try { _solarTexRedraw(); } catch (e) {} }
  }
  function restore() {
    if (!BASE_URI) return;
    SOLAR_TEXTURES.earth_day = BASE_URI;
    if (typeof _solarTexStore !== 'undefined') delete _solarTexStore.earth_day;
    if (typeof _sprCache !== 'undefined') _sprCache.clear();
    if (typeof TV_LOOK !== 'undefined' && TV_LOOK['地球']) {
      TV_LOOK['地球'].cloud = 'earth_clouds';
      TV_LOOK['地球'].bright = BASE_BRIGHT;
    }
    if (window.__SOLAR_LOOK && window.__SOLAR_LOOK['地球']) {
      window.__SOLAR_LOOK['地球'].cloud = 'earth_clouds';
      window.__SOLAR_LOOK['地球'].bright = BASE_BRIGHT;
    }
    if (typeof _solarTexRedraw === 'function') { try { _solarTexRedraw(); } catch (e) {} }
  }

  /* ---------------- 刷新 ---------------- */
  function fresh() { return st.at && (Date.now() - st.at) < REFRESH_MS; }

  async function refresh(force) {
    if (st.busy) return st.pending || null;
    if (!force && fresh() && st.uriReady()) return;
    st.busy = true; st.note = '更新中'; emit();
    const p = (async () => {
      try {
        const r = await compose(function (msg) { st.note = msg; emit(); });
        /* 一张图都没拿到（断网、或 file:// 下取不到跨域像素）：
           这时候合成结果就是离线贴图本身，套上去只会让人以为「云图已更新」。 */
        if (r.cover < 0.2) throw new Error('no imagery');
        st.at = Date.now();
        st.day = r.mainDay;
        st.cover = r.cover;
        st.uri = r;
        st.note = '';
        apply(r.uri);
        saveCache({ at: st.at, day: r.mainDay, cover: r.cover, uri: r.uri });
        /* cover 偏低说明当天的图还没铺满（早上正常），已由 mainDay 体现在药丸日期上，
           这里不再占用 note —— note 是留给「失败」的。 */
      } catch (e) {
        st.note = '更新失败';
      }
      st.busy = false; st.pending = null;
      emit();
    })();
    st.pending = p;
    return p;
  }

  /* ---------------- 对外 ---------------- */
  const api = {
    isOn() { return st.on; },
    isBusy() { return st.busy; },
    status() {
      return { on: st.on, busy: st.busy, day: st.day, cover: st.cover, at: st.at, note: st.note };
    },
    /* 药丸上的字：关 = 「云图」，开 = 「云图 22日」，更新中 = 「云图…」，失败 = 「云图!」 */
    label() {
      if (!st.on) return null;
      if (st.busy) return '…';
      if (st.note) return '!';
      if (!st.day) return '';
      return (+st.day.slice(8, 10)) + '日';
    },
    on(fn) { subs.push(fn); return fn; },
    async enable() {
      st.on = true; emit();
      const c = readCache();
      if (c && (Date.now() - c.at) < REFRESH_MS) {
        st.at = c.at; st.day = c.day; st.cover = c.cover; st.uri = c;
        apply(c.uri); emit();
        return;
      }
      if (c) {                            // 缓存过期：先挂旧的，再去拉新的
        st.at = c.at; st.day = c.day; st.cover = c.cover; st.uri = c;
        apply(c.uri); emit();
      }
      await refresh(true);
    },
    disable() {
      st.on = false;
      restore();
      emit();
    },
    toggle() { return st.on ? api.disable() : api.enable(); },
    refresh() { return refresh(true); },
    /* 经典版每次重建都会重新定义自己的 LOOK 表（cloud 又挂回 earth_clouds），
       切视图回来时要再套一次 */
    reapply() { if (st.on && st.uri && st.uri.uri) apply(st.uri.uri); },
    _compose: compose                     // 自测用
  };

  /* 有个隐患：缓存里读回来的 uri 是旧图，st.uriReady 要能判断 */
  st.uriReady = function () { return !!(st.uri && st.uri.uri); };

  window.EarthLive = api;

  /* 每两小时自动刷一次（只在开着的时候；页面在后台就不折腾流量了） */
  setInterval(function () {
    if (!st.on || st.busy) return;
    if (document.hidden) return;
    if (!fresh()) refresh(false);
  }, 30 * 1000);

  /* 切回前台：过期的立刻补一次 */
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && st.on && !fresh() && !st.busy) refresh(false);
  });
})();
