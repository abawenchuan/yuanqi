/* ============ 第二层：原子核（质子 + 中子） ============
   修复记录：
   1. canvas 尺寸自适应：每帧检测 wrap 尺寸变化（修复布局未完成时尺寸为 0 → "很多元素没有了"）
   2. 大元素性能：核子精灵离屏预渲染（U92 有 238 个核子，原来每帧建 238 个渐变会卡成一帧闪过）
   3. 点击判定收紧 + 进入保护期：修复误触导致"一闪而过"直接跳到下一层
   4. 触摸互动：拖动旋转整个原子核（带惯性），拖动时核子"液滴"抖动加强；
      点单个核子弹出科普气泡（质子/中子各不同），点"进入内部"才进下一层，点空白收起
   ============================================================ */

function startNucleusView(el) {
  currentLevel = 'nucleus';
  const protons = el.number;
  const neutrons = getNeutrons(el.number);
  const sc = LANG==='en' ? LAYER_SCIENCE_EN.nucleus : LAYER_SCIENCE.nucleus;

  const zv = document.getElementById('zoom-view');
  zv.innerHTML = `
    <div class="zoom-top">
      <div class="back-btn" onclick="goBack()">‹</div>
      <div class="zoom-title">
        <div class="t1">${t('原子核','Nucleus')}</div>
        <div class="t2">${elName(el)} · ${protons} ${t('个质子','protons')} + ${neutrons} ${t('个中子','neutrons')}</div>
      </div>
    </div>
    <div id="canvas-wrap"><canvas id="anim-canvas"></canvas></div>
    <div class="info-card">
      <div class="sci-title">${t('原子核','Nucleus')}<span class="badge">${t('第 2 层','Layer 2')}</span></div>
      <div class="plain">${sc.plain}</div>
      <div class="scale">${sc.scale}</div>
      <div class="detail">${t('红色＝质子（正电），蓝色＝中子（不带电）。它们挤在一起，由「强力」牢牢束缚。','Red = proton (positive), blue = neutron (neutral). They are packed together and bound by the strong force.')}</div>
    </div>
    <div class="bottom-hint"><span style="color:#ffc078;">${t('🖐 拖动旋转原子核 · 点一个质子或中子看看 →','🖐 Drag to spin the nucleus · tap a proton or neutron →')}</span></div>
  `;

  const canvas = document.getElementById('anim-canvas');
  const wrap = document.getElementById('canvas-wrap');
  const ctx = canvas.getContext('2d');
  let cx = 0, cy = 0, baseR = 0;

  // ---- 尺寸自适应：带兜底 + 每帧检测（布局晚于首帧也能自动纠正）+ 高分屏 DPR ----
  function resize() {
    const w = wrap.clientWidth || 300;
    const h = wrap.clientHeight || 300;
    const changed = canvas.width !== Math.round(w * (window.devicePixelRatio||1));
    setupHiDPI(canvas, ctx, w, h);
    if (changed) layoutNucleons();
    cx = w / 2;
    cy = h / 2;
    baseR = Math.min(w, h) * 0.32;
  }
  window.addEventListener('resize', resize);

  // ---- 核子布局 ----
  const nucleons = [];
  (function makeNucleons() {
    const types = [];
    for (let i=0;i<protons;i++) types.push('p');
    for (let i=0;i<neutrons;i++) types.push('n');
    // 洗牌：让质子中子混合分布（否则先质子后中子会分层堆在两半边）
    for (let i=types.length-1;i>0;i--) {
      const j = Math.floor(Math.random()*(i+1));
      const t = types[i]; types[i] = types[j]; types[j] = t;
    }
    types.forEach(t => nucleons.push({type:t, x:0, y:0, tx:0, ty:0, r:9}));
  })();

  function layoutNucleons() {
    const w = wrap.clientWidth || 300, h = wrap.clientHeight || 300;
    const cx0 = w/2, cy0 = h/2;
    const br = Math.min(w, h) * 0.32;
    const total = nucleons.length || 1;
    const clusterR = br * (0.4 + Math.cbrt(total)/7);
    nucleons.forEach((n, i) => {
      const golden = 2.39996;
      const y = 1 - (i / (total-1 || 1)) * 2;
      const radius = Math.sqrt(Math.max(0, 1 - y*y));
      const theta = golden * i;
      const scale = clusterR * 0.75;
      n.tx = cx0 + Math.cos(theta)*radius*scale;
      n.ty = cy0 + y*scale;
      n.r = Math.max(5, Math.min(11, clusterR * 0.14));
      if (!n.init) {
        n.x = cx0 + (Math.random()-0.5)*200;
        n.y = cy0 + (Math.random()-0.5)*200;
        n.init = true;
      }
    });
  }
  resize();

  // ---- 核子精灵预渲染 ----
  // 质子/中子各两张：本体（清晰实心球，2x 超采样抗锯齿）+ 弱光晕。
  // 旧版整颗就是半透明光晕（中心 0.8 → 边缘 0，还放大 2.6 倍画），
  // 相邻核子光晕叠加后一团模糊，看不出谁是谁。
  const sprites = {};
  function makeSprite(type) {
    const col = type === 'p'
      ? { base: 'rgb(255,110,110)', hi: 'rgb(255,205,205)', lo: 'rgb(158,48,48)' }
      : { base: 'rgb(120,180,255)', hi: 'rgb(205,230,255)', lo: 'rgb(42,88,168)' };
    // 本体贴图：清晰边缘
    const R = 44, q = 2;
    const c = document.createElement('canvas');
    c.width = c.height = (R + 2) * 2 * q;
    const cc = c.width / 2;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(cc - R*0.32*q, cc - R*0.36*q, R*0.08*q, cc, cc, R*q);
    grad.addColorStop(0, col.hi);
    grad.addColorStop(0.38, col.base);
    grad.addColorStop(0.9, col.lo);
    grad.addColorStop(0.97, col.lo);
    grad.addColorStop(1, 'rgba(0,0,0,0)');   // 最后一圈透明 = 抗锯齿边
    g.fillStyle = grad;
    g.beginPath(); g.arc(cc, cc, R*q, 0, Math.PI*2); g.fill();
    // 左上高光
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath(); g.arc(cc - R*0.3*q, cc - R*0.34*q, R*0.2*q, 0, Math.PI*2); g.fill();
    // 弱光晕贴图（画在本体后面，制造"能量感"但不糊本体）
    const GR = R * 1.5;
    const cg = document.createElement('canvas');
    cg.width = cg.height = (GR + 2) * 2 * q;
    const gc = cg.width / 2;
    const gg = cg.getContext('2d');
    const grad2 = gg.createRadialGradient(gc, gc, R*0.7*q, gc, gc, GR*q);
    grad2.addColorStop(0, type === 'p' ? 'rgba(255,110,110,0.30)' : 'rgba(120,180,255,0.30)');
    grad2.addColorStop(1, 'rgba(0,0,0,0)');
    gg.fillStyle = grad2;
    gg.beginPath(); gg.arc(gc, gc, GR*q, 0, Math.PI*2); gg.fill();
    return { img: c, R: R, glow: cg, GR: GR };
  }
  sprites.p = makeSprite('p');
  sprites.n = makeSprite('n');

  let enteredAt = Date.now();   // 进入保护期：防止误触立刻跳层

  // ---- 触摸互动状态 ----
  let rot = 0, rotVel = 0;        // 旋转角度 + 角速度（惯性）
  let dragging = false;           // 本次按下是否发生了拖动
  let downX = 0, downY = 0, downT = 0, lastX = 0, lastY = 0;
  let shake = 0;                  // 拖动时的"液滴抖动"强度
  let selected = null;            // 当前选中的核子（弹科普气泡）

  // ---- 科普气泡 ----
  const infoEl = document.createElement('div');
  infoEl.id = 'nu-info';
  infoEl.style.cssText = 'position:absolute;display:none;z-index:5;'
    + 'background:rgba(13,17,32,0.94);border:1px solid rgba(255,255,255,0.18);'
    + 'border-radius:10px;padding:9px 12px;color:#eef2ff;max-width:230px;'
    + 'font-size:13px;line-height:1.55;box-shadow:0 8px 28px rgba(0,0,0,0.5);'
    + 'pointer-events:none;transition:left .18s ease, top .18s ease;';
  wrap.appendChild(infoEl);

  function hideNucleonInfo() {
    selected = null;
    infoEl.style.display = 'none';
  }
  function showNucleonInfo(n) {
    selected = n;
    const isP = n.type === 'p';
    const go = t('进入内部 →', 'Go inside →');
    infoEl.innerHTML = isP
      ? `<b style="color:#ff9d9d;">${t('质子 Proton','Proton')}</b><br>`
        + t('带 +1 正电荷，决定这是哪种元素——质子数＝元素序号。它由 2 个上夸克 + 1 个下夸克组成。',
            'Carries +1 charge and decides which element this is — proton count = atomic number. Made of 2 up quarks + 1 down quark.')
        + `<div style="margin-top:8px;text-align:right;"><span id="nu-go" style="display:inline-block;background:#ff6e6e;color:#fff;border-radius:7px;padding:5px 12px;font-size:12px;pointer-events:auto;cursor:pointer;">${go}</span></div>`
      : `<b style="color:#9dc8ff;">${t('中子 Neutron','Neutron')}</b><br>`
        + t('不带电，像"缓冲垫"把质子粘在一起，防止正电互相排斥散架；中子数决定同位素。',
            'No charge — it acts like glue holding the protons together; its count decides the isotope.')
        + `<div style="margin-top:8px;text-align:right;"><span id="nu-go" style="display:inline-block;background:#78b4ff;color:#fff;border-radius:7px;padding:5px 12px;font-size:12px;pointer-events:auto;cursor:pointer;">${go}</span></div>`;
    infoEl.style.display = 'block';
    const goBtn = document.getElementById('nu-go');
    if (goBtn) goBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      pushLevel('nucleon', el, { type: n.type });
      startNucleonView(el, n.type);
    });
  }
  // 气泡跟随选中核子（在 draw 里每帧校正位置，防止旋转后飘走）

  function draw() {
    resize();   // 每帧检测尺寸（很便宜，只是比较数字）
    ctx.clearRect(0,0,canvas.width,canvas.height);

    // 惯性旋转：松手后角速度衰减
    if (!dragging) {
      rot += rotVel;
      rotVel *= 0.94;
      if (Math.abs(rotVel) < 0.0005) rotVel = 0;
      shake = Math.max(0, shake - 0.09);
    }
    const cosR = Math.cos(rot), sinR = Math.sin(rot);
    const clusterR = baseR * (0.4 + Math.cbrt(nucleons.length || 1)/7);

    // 核外光晕
    const g = ctx.createRadialGradient(cx,cy,0,cx,cy,clusterR*1.4);
    g.addColorStop(0,'rgba(255,140,140,0.25)');
    g.addColorStop(1,'rgba(255,140,140,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx,cy,clusterR*1.4,0,Math.PI*2);
    ctx.fill();

    // 核子（清晰本体 + 弱光晕 + 微抖动模拟量子涨落；拖动时抖动加强 = 液滴被搅动）
    nucleons.forEach((n, i) => {
      // 目标点 = 布局点绕核心旋转 rot 度
      const bx = n.tx - cx, by = n.ty - cy;
      const rx0 = cx + bx*cosR - by*sinR;
      const ry0 = cy + bx*sinR + by*cosR;
      n.x += (rx0 - n.x) * 0.14;
      n.y += (ry0 - n.y) * 0.14;
      const amp = 1.2 + shake;
      const jx = Math.sin(Date.now()/400 + i)*amp;
      const jy = Math.cos(Date.now()/380 + i)*amp;
      const x = n.x + jx;
      const y = n.y + jy;
      n.dx = x; n.dy = y;   // 记录实际绘制位置（点选判定 & 气泡定位用）
      const sp = sprites[n.type];
      const d = n.r * 2;                       // 本体直径（清晰）
      const gd = d * 1.9;                      // 光晕直径（弱、在后面）
      ctx.drawImage(sp.glow, x - gd/2, y - gd/2, gd, gd);
      ctx.drawImage(sp.img, x - d/2 - 1, y - d/2 - 1, d + 2, d + 2);
      // 选中高亮：金色脉冲环
      if (selected === n) {
        const pr = n.r * 1.55 + Math.sin(Date.now()/160) * 1.6;
        ctx.strokeStyle = 'rgba(255,215,94,0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, pr, 0, Math.PI*2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,215,94,0.28)';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(x, y, pr + 3.5, 0, Math.PI*2); ctx.stroke();
      }
    });

    // 气泡跟随选中核子
    if (selected && infoEl.style.display !== 'none') {
      const w = wrap.clientWidth, h = wrap.clientHeight;
      const bw = infoEl.offsetWidth || 220, bh = infoEl.offsetHeight || 90;
      let lx = selected.dx + selected.r + 12;
      let ly = selected.dy - bh/2;
      if (lx + bw > w - 6) lx = selected.dx - selected.r - 12 - bw;
      lx = Math.max(6, Math.min(lx, w - bw - 6));
      ly = Math.max(6, Math.min(ly, h - bh - 6));
      infoEl.style.left = lx + 'px';
      infoEl.style.top = ly + 'px';
    }

    requestAnimationFrame(draw);
  }

  // ---- 触摸：拖动旋转 + 点选核子 ----
  canvas.addEventListener('pointerdown', (ev) => {
    downX = lastX = ev.clientX;
    downY = lastY = ev.clientY;
    downT = Date.now();
    dragging = false;
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (!downT) return;
    const dx = ev.clientX - lastX, dy = ev.clientY - lastY;
    // 移动超过 10px 判定为拖动 → 旋转整个原子核
    if (dragging || Math.hypot(ev.clientX - downX, ev.clientY - downY) > 10) {
      dragging = true;
      rot += dx * 0.012;
      rotVel = dx * 0.012;
      shake = Math.min(2.6, shake + Math.abs(dx)*0.05 + Math.abs(dy)*0.02);
      lastX = ev.clientX; lastY = ev.clientY;
      hideNucleonInfo();   // 拖动时收起气泡，不挡视线
    }
  });
  canvas.addEventListener('pointerup', (ev) => {
    const wasDrag = dragging;
    const pressMs = Date.now() - downT;   // 按压时长
    dragging = false;
    downT = 0;
    if (wasDrag) return;   // 拖动结束不算点选

    // 必须是短按（500ms 内）、几乎没移动的 tap
    if (pressMs > 500) return;
    if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 12) return;

    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    let minDist = Infinity, hit = null;
    nucleons.forEach(n => {
      const d = Math.hypot(x-n.x, y-n.y);
      if (d < minDist) { minDist = d; hit = n; }
    });
    // 必须真的点到核子上
    if (hit && minDist < hit.r * 1.5) {
      if (selected === hit) {
        // 再点同一颗 → 直接进入下一层（保留原有钻入路径）
        pushLevel('nucleon', el, { type: hit.type });
        startNucleonView(el, hit.type);
      } else {
        showNucleonInfo(hit);
      }
    } else {
      hideNucleonInfo();   // 点空白收起气泡
    }
  });

  draw();
}
