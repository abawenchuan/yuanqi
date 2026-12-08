/* ============ 分子 3D 球棍模型渲染器（Canvas 2D 手写投影，不依赖 WebGL） ============
   原理：旋转矩阵把 3D 坐标转到相机空间 → 透视投影到 2D → 画家算法按深度排序
   → 画化学键（线段/双线/三线）→ 画原子球（径向渐变模拟光照高光）
   性能：每个分子原子数 < 40，每帧排序+绘制毫无压力，60fps 轻松。
   ============================================================ */

// 元素 → 颜色（CPK 配色）
const ATOM_COLORS = {
  H:'#f5f7fa', C:'#4a4a52', N:'#4a6cf7', O:'#ff4d4d', F:'#8ee04e',
  Cl:'#3ddc5a', Br:'#b5651d', I:'#a020c0', S:'#ffe135', P:'#ff8c1a',
  Na:'#b06cf5', K:'#8f5ad4', Ca:'#5ad65a', Mg:'#a8e04a', Fe:'#e07040',
  Cu:'#d08a3a', Zn:'#8a90c0', Ag:'#c8c8d0', Ba:'#3ab86a', Al:'#c0a8a0',
  Si:'#e0c8a0', Mn:'#a07ad0', Ti:'#c0c5cc', Co:'#f090a8', Cr:'#8a99d0',
  B:'#ffb8b8', He:'#d0f8f8', Ne:'#b8e8f8', Ar:'#88d8e8', Kr:'#60c0d8', Xe:'#48a8c0'
};

// 元素 → 相对原子半径（视觉）
const ATOM_RADII = {
  H:0.30, C:0.42, N:0.40, O:0.38, F:0.36, Cl:0.54, Br:0.62, I:0.72,
  S:0.56, P:0.56, Na:0.62, K:0.74, Ca:0.64, Mg:0.56, Fe:0.58, Cu:0.58,
  Zn:0.58, Ag:0.64, Ba:0.76, Al:0.56, Si:0.56, Mn:0.58, Ti:0.62, Co:0.56,
  Cr:0.58, B:0.44, He:0.34, Ne:0.36, Ar:0.44, Kr:0.50, Xe:0.58
};

let moleculeScene = null;
let molViewMode = 'mol'; // 'mol' 球棍模型 | 'crystal' 晶体排列 | '2d' 2D结构式（保留元素符号）
let molDrawMode = '3d';  // '3d' 立体投影 | '2d' 平面结构式；与 molViewMode 一起决定画什么

function atomColor(el) { return ATOM_COLORS[el] || '#b8bcc4'; }
function atomRadius(el) { return ATOM_RADII[el] || 0.44; }

/* ============ 2D 结构式渲染（保留元素符号） ============
   把分子的 3D 坐标压到 2D：默认取 xy 平面（多数有机分子本身是平面布局）；
   若 xy 投影导致原子标记大量重叠，则自动在 xy / xz / yz 三个投影里
   选"标记间距最大"的一个，保证结构式清晰。
   与键线式不同：这里保留每个元素符号（含 H），更好懂。 */
function pick2DProjection(atoms) {
  const planes = [['x','y'],['x','z'],['y','z']];
  let best = planes[0], bestScore = -1;
  for (const [ax, ay] of planes) {
    let minD = 1e9, n = atoms.length;
    for (let i = 0; i < n; i++) for (let j = i+1; j < n; j++) {
      const d = Math.hypot(atoms[i][ax]-atoms[j][ax], atoms[i][ay]-atoms[j][ay]);
      if (d < minD) minD = d;
    }
    if (minD > bestScore) { bestScore = minD; best = [ax, ay]; }
  }
  return best;
}

function drawMol2D(st, ctx) {
  if (!st.atoms.length || st.w < 10) return;
  const ccx = st.w/2, ccy = st.h/2;
  const [ax, ay] = st.proj2d || ['x','y'];

  // 投影 + 自适应缩放（按投影后的实际跨度铺满画布）
  const raw = st.atoms.map(a => ({ el:a.el, color:a.color, x:a[ax], y:a[ay] }));
  let minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9;
  raw.forEach(p => { minX=Math.min(minX,p.x); maxX=Math.max(maxX,p.x); minY=Math.min(minY,p.y); maxY=Math.max(maxY,p.y); });
  const spanX = Math.max(maxX-minX, 0.1), spanY = Math.max(maxY-minY, 0.1);
  const fit = Math.min((st.w*0.82)/spanX, (st.h*0.68)/spanY);
  const labelFont = Math.max(11, Math.min(16, fit * 0.16));
  const rLabel = Math.max(9, labelFont * 0.80);
  const pts = raw.map(p => ({ ...p, sx: ccx + (p.x-(minX+maxX)/2)*fit, sy: ccy - (p.y-(minY+maxY)/2)*fit }));

  // 画键（单/双/三键），从标签圆边缘出发，不压住元素符号
  st.bonds.forEach(b => {
    const p1 = pts[b[0]], p2 = pts[b[1]];
    if (!p1 || !p2) return;
    const dx = p2.sx-p1.sx, dy = p2.sy-p1.sy;
    const len = Math.hypot(dx,dy) || 1;
    const ux = dx/len, uy = dy/len;
    const ox = -uy, oy = ux;
    const x1 = p1.sx + ux*(rLabel+1), y1 = p1.sy + uy*(rLabel+1);
    const x2 = p2.sx - ux*(rLabel+1), y2 = p2.sy - uy*(rLabel+1);
    const order = Math.min(b[2]||1, 3);
    ctx.save();
    if (b[3]==='dash') ctx.setLineDash([3,3]);
    ctx.strokeStyle = 'rgba(160,170,190,0.95)';
    ctx.lineWidth = Math.max(1.4, Math.min(2.6, fit*0.013));
    ctx.lineCap = 'round';
    const gap = Math.max(2.5, Math.min(5, fit*0.022));
    const offsets = order===1 ? [0] : order===2 ? [-gap/2, gap/2] : [-gap, 0, gap];
    offsets.forEach(off => {
      ctx.beginPath();
      ctx.moveTo(x1+ox*off, y1+oy*off);
      ctx.lineTo(x2+ox*off, y2+oy*off);
      ctx.stroke();
    });
    ctx.restore();
  });

  // 画元素符号：CPK 配色实心圆 + 高对比文字
  pts.forEach(p => {
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, rLabel, 0, Math.PI*2);
    ctx.fillStyle = p.color || '#b8bcc4';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.stroke();
    const [rr,gg,bb] = hexRGB(p.color || '#b8bcc4');
    const lum = rr*0.299 + gg*0.587 + bb*0.114;
    ctx.fillStyle = lum > 150 ? '#161a22' : '#ffffff';
    ctx.font = `600 ${labelFont}px -apple-system, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.el, p.sx, p.sy + 0.5);
  });

  // 画布底部标注结构简式
  if (st.condensed) {
    ctx.save();
    ctx.font = '500 13px -apple-system, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const label = t('结构简式','Condensed') + '  ' + st.condensed;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(10,16,30,0.55)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(ccx-tw/2-10, st.h-32, tw+20, 24, 12);
    else ctx.rect(ccx-tw/2-10, st.h-32, tw+20, 24);
    ctx.fill();
    ctx.fillStyle = '#9fd8ff';
    ctx.fillText(label, ccx, st.h-14);
    ctx.restore();
  }
}

/* 生成结构简式（如 CH₃CH₂OH）。
   优先：若分子式本身已是结构简式写法（如 CH₃COOH、C₂H₅OH、Ca(OH)₂），直接展示。
   否则：以重原子为节点建图，找最长链；每个原子的 H 数用「化合价 − 已连重原子数」
   推算（而非数模型里的 H——模型常是省略氢的示意，直接数会偏少）；支链入括号。
   环状/单原子/离子晶体回退到分子式。 */
function molCondensedFormula(mol) {
  const formula = mol.formula || '';
  const atoms = mol.atoms || [];
  const bonds = mol.bonds || [];
  const n = atoms.length;
  if (!n) return formula;

  // 1) 分子式本身已是结构简式（含括号/·，或同一元素重复出现）→ 直接展示
  const subChars = '₀₁₂₃₄₅₆₇₈₉';
  const tokens = formula.replace(/[₀-₉n]/g, '').match(/[A-Z][a-z]?/g) || [];
  const elemCount = {};
  tokens.forEach(e => elemCount[e] = (elemCount[e]||0)+1);
  // 分子式本身就是结构简式，或过于简单（≤3原子）无需再推：直接展示，避免算法误判
  const singleElement = Object.keys(elemCount).length === 1;
  const alreadyStructural = formula.includes('(') || formula.includes('·') ||
    Object.values(elemCount).some(c => c >= 2) || singleElement || n <= 3;
  if (alreadyStructural) return formula;

  // 2) 建重原子图，统计每个原子已连接的重原子数
  const heavyAdj = Array.from({length:n}, () => []);
  const bondValence = new Array(n).fill(0); // 已用化合价（按键级累加）
  const hSeenCount = new Array(n).fill(0);  // 模型里已画出的 H 数
  bonds.forEach(b => {
    const i=b[0], j=b[1], order=Math.min(b[2]||1,3);
    if (i<0||j<0||i>=n||j>=n) return;
    if (atoms[i].el==='H') { hSeenCount[j] += order; bondValence[j] += order; return; }
    if (atoms[j].el==='H') { hSeenCount[i] += order; bondValence[i] += order; return; }
    heavyAdj[i].push(j); heavyAdj[j].push(i);
    bondValence[i] += order; bondValence[j] += order;
  });
  const valence = { C:4, N:3, O:2, S:2, P:3, B:3, Si:4, F:1, Cl:1, Br:1, I:1 };
  const sub = d => subChars[d] !== undefined ? subChars[d] : String(d);
  const subNum = k => String(k).split('').map(c=>sub(+c)).join('');
  // H 数 = 常见化合价 − 已连重原子数；不在表内的元素（离子/金属）不算 H
  const hOf = i => {
    const v = valence[atoms[i].el];
    if (v === undefined) return 0;
    // 模型里若已画出 H，直接数（示意模型通常画全了 H）；否则按剩余化合价推算
    if (hSeenCount[i] > 0) return hSeenCount[i];
    return Math.max(0, v - bondValence[i]);
  };
  const atomStr = i => atoms[i].el + (hOf(i)>0 ? 'H'+(hOf(i)>1?subNum(hOf(i)):'') : '');
  const heavy = i => atoms[i].el !== 'H';
  const heavyIdx = [];
  for (let i=0;i<n;i++) if (heavy(i)) heavyIdx.push(i);
  if (!heavyIdx.length) return formula;
  if (heavyIdx.length===1 && heavyAdj[heavyIdx[0]].length===0) return atomStr(heavyIdx[0])||formula;

  // 3) 找最长重原子链
  let chain = [];
  const dfs = (start) => {
    const seen = new Set([start]);
    const walk = (cur, path) => {
      if (path.length > chain.length) chain = path.slice();
      heavyAdj[cur].forEach(nb => { if (heavy(nb) && !seen.has(nb)) { seen.add(nb); walk(nb, [...path, nb]); seen.delete(nb); } });
    };
    walk(start, [start]);
  };
  heavyIdx.forEach(dfs);
  if (!chain.length) return formula;
  const head=chain[0], tail=chain[chain.length-1];
  // 环状 → 回退分子式（避免把环画成链）
  if (chain.length>2 && heavyAdj[head].includes(tail)) return formula;
  const inChain = new Set(chain);
  let out = '';
  chain.forEach(i => {
    out += atomStr(i);
    heavyAdj[i].forEach(nb => { if (!inChain.has(nb)) out += '('+atomStr(nb)+')'; });
  });
  if (!out) return formula;
  // 安全阀：若生成结果与分子式的元素总数对不上（示意模型省略了原子），
  // 回退到分子式，绝不展示一个化学上错误的结构简式。
  const countOf = str => {
    const c = {};
    const re = /([A-Z][a-z]?)([₀-₉]*)/g;
    let m;
    while ((m = re.exec(str))) {
      const e = m[1];
      const digits = m[2];
      let k = 1;
      if (digits) k = parseInt(digits.split('').map(d => '₀₁₂₃₄₅₆₇₈₉'.indexOf(d)).join(''), 10) || 1;
      c[e] = (c[e]||0) + k;
    }
    return c;
  };
  const want = countOf(formula), got = countOf(out);
  for (const e of Object.keys(want)) if ((got[e]||0) !== want[e]) return formula;
  for (const e of Object.keys(got)) if ((want[e]||0) !== got[e]) return formula;
  return out;
}

// 把一组原子（+可选的晶胞框）居中并归一化，载入当前场景
function loadMolScene(st, mode) {
  const mol = st.mol;
  let atoms, bonds, box = null, motion = 0;
  if (mode === 'crystal' && typeof buildCrystalScene === 'function') {
    const cs = buildCrystalScene(mol);
    atoms = cs.atoms; bonds = cs.bonds; box = cs.box; motion = cs.motion || 0;
    st.crystalInfo = cs;
  } else {
    atoms = mol.atoms; bonds = mol.bonds || [];
    st.crystalInfo = null;
  }
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
  const scan = (x, y, z) => {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  };
  atoms.forEach(a => scan(a.x, a.y, a.z));
  if (box) box.forEach(p => scan(p[0], p[1], p[2]));
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.4);
  st.atoms = atoms.map((a, i) => ({
    el: a.el,
    x: (a.x - cx) / span, y: (a.y - cy) / span, z: (a.z - cz) / span,
    ph: (i * 2.399963) % 6.283,
    r: atomRadius(a.el), color: atomColor(a.el)
  }));
  st.bonds = bonds;
  st.box = box ? box.map(p => [(p[0] - cx) / span, (p[1] - cy) / span, (p[2] - cz) / span]) : null;
  st.motion = motion;
  st.atomScale = (st.atoms.length > 70) ? 0.52 : ((st.atoms.length > 30) ? 0.68 : 0.85);
  st.zoom = 1;
  // 2D 结构式：选最佳投影平面 + 生成结构简式（晶体视图不生成）
  if (st.atoms.length && mode !== 'crystal') {
    st.proj2d = pick2DProjection(st.atoms);
    st.condensed = molCondensedFormula(mol);
  } else { st.proj2d = ['x','y']; st.condensed = ''; }
}

// 底部说明卡：两种视图各一套内容
function renderMolInfo(mol, mode) {
  const boxEl = document.getElementById('mol-info');
  if (!boxEl) return;
  if (mode === 'crystal' && moleculeScene && moleculeScene.crystalInfo) {
    const cs = moleculeScene.crystalInfo;
    boxEl.innerHTML = `
      <div class="sci-title">${molName(mol)}<span class="badge">${cs.title}</span></div>
      <div class="plain">${t('排列方式','Packing')}：<b>${cs.title}</b>　·　${t('示意原子数','Atoms shown')}：${cs.atoms.length}</div>
      <div class="detail">${cs.desc}</div>
      ${cs.extra ? `<div class="scale">${cs.extra}</div>` : ''}
      <div class="facts">${t('图中是这种物质内部原子（或分子）真实排列方式的示意，虚线表示氢键等非共价作用，外框表示一个晶胞。',
                            'A schematic of how the atoms or molecules are really arranged inside this substance. Dashed lines are non-covalent links such as hydrogen bonds; the frame marks one unit cell.')}</div>
    `;
  } else {
    boxEl.innerHTML = `
      <div class="sci-title">${molName(mol)}<span class="badge">${t('分子','Molecule')}</span></div>
      <div class="plain">${t('分子式','Formula')}：<b>${mol.formula}</b>　·　${t('分类','Category')}：${molCat(mol.cat)}</div>
      ${molDrawMode==='2d' ? `<div class="plain">${t('结构简式','Condensed')}：<b>${molCondensedFormula(mol)}</b></div>` : ''}
      ${moleculeImgHTML(mol)}
      <div class="detail">${describeMolecule(mol)}</div>
      <div class="facts">💡 ${t('点上方「晶体排列」，可以看到这种物质内部原子（或分子）是怎么整齐堆在一起的，比如金刚石的网状结构。',
                              'Tap “Crystal” above to see how the atoms or molecules stack together inside this substance — e.g. the diamond network.')}</div>
    `;
  }
}

// 启动分子 3D 视图（可切到"晶体排列"视图）
function startMoleculeView(mol, mode) {
  if (mode) molViewMode = mode;
  // 每次进入分子视图默认回到 3D，避免上一个分子的 2D 状态残留
  if (mode !== '2d') molDrawMode = '3d';
  else molDrawMode = '2d';
  const zv = document.getElementById('zoom-view');
  zv.innerHTML = `
    <div class="zoom-top">
      <div class="zoom-title">
        <div class="t1">${molName(mol)}</div>
        <div class="t2 formula-tag">${mol.formula}</div>
      </div>
      <div class="model-toggle" id="mol-view-toggle">
        <div class="mt-opt${molDrawMode === '2d' ? ' on' : ''}" data-mode="2d">${t('2D结构','2D')}</div>
        <div class="mt-opt${molDrawMode === '3d' && molViewMode === 'mol' ? ' on' : ''}" data-mode="mol">${t('3D球棍','3D')}</div>
        <div class="mt-opt${molDrawMode === '3d' && molViewMode === 'crystal' ? ' on' : ''}" data-mode="crystal">${t('晶体排列','Crystal')}</div>
      </div>
    </div>
    <div id="canvas-wrap"><canvas id="mol-canvas"></canvas></div>
    <div class="info-card" id="mol-info"></div>
    <div class="bottom-hint">${t('单指拖动旋转 · 双指缩放','Drag to rotate · pinch to zoom')}</div>
  `;

  const canvas = document.getElementById('mol-canvas');
  const wrap = document.getElementById('canvas-wrap');

  // ---------- 状态 ----------
  const st = {
    canvas, ctx: canvas.getContext('2d'),
    mol, mode: (molDrawMode === '2d') ? 'mol' : molViewMode,
    rotX: 0.35, rotY: 0.65,   // 初始视角
    zoom: 1,
    auto: true,
    lastTouch: 0,
    rafId: 0,
    w: 0, h: 0,
    atoms: [], bonds: [], box: null, motion: 0, atomScale: 0.95
  };
  moleculeScene = st;

  loadMolScene(st, molViewMode);
  renderMolInfo(mol, molViewMode);

  // 顶部切换按钮
  const tg = document.getElementById('mol-view-toggle');
  if (tg) {
    tg.querySelectorAll('.mt-opt').forEach(opt => {
      opt.addEventListener('click', () => {
        const m = opt.dataset.mode; // '2d' | 'mol' | 'crystal'
        if (m === '2d') {
          molDrawMode = '2d';
        } else {
          molDrawMode = '3d';
          molViewMode = m;
        }
        st.mode = (m === '2d') ? 'mol' : m;
        tg.querySelectorAll('.mt-opt').forEach(o => o.classList.toggle('on', o.dataset.mode === m));
        loadMolScene(st, st.mode);
        renderMolInfo(mol, st.mode);
        const hint = document.querySelector('#zoom-view .bottom-hint');
        if (hint) hint.textContent = (molDrawMode === '2d')
          ? t('双指缩放 · 保留元素符号，键线表示单/双/三键','Pinch to zoom · symbols kept, lines show bond order')
          : t('单指拖动旋转 · 双指缩放','Drag to rotate · pinch to zoom');
      });
    });
  }

  function resize() {
    const w = wrap.clientWidth || 300;
    const h = wrap.clientHeight || 300;
    setupHiDPI(st.canvas, st.ctx, w, h);
    st.w = w;
    st.h = h;
  }
  resize();
  st._onResize = resize;
  window.addEventListener('resize', resize);

  // ---------- 交互 ----------
  let dragging=false, lastX=0, lastY=0, pinchD=0;
  canvas.addEventListener('pointerdown', e => {
    dragging=true; lastX=e.clientX; lastY=e.clientY; st.auto=false;
    try { canvas.setPointerCapture(e.pointerId); } catch(_){}
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging) return;
    st.rotY += (e.clientX-lastX)*0.011;
    st.rotX += (e.clientY-lastY)*0.011;
    if (st.rotX>1.4) st.rotX=1.4; if (st.rotX<-1.4) st.rotX=-1.4;
    lastX=e.clientX; lastY=e.clientY;
    st.lastTouch = Date.now();
  });
  canvas.addEventListener('pointerup', ()=>{ dragging=false; st.lastTouch=Date.now(); });
  canvas.addEventListener('pointercancel', ()=>{ dragging=false; });
  canvas.addEventListener('touchstart', e => {
    if (e.touches.length===2) {
      pinchD = Math.hypot(e.touches[0].clientX-e.touches[1].clientX, e.touches[0].clientY-e.touches[1].clientY);
    }
  }, {passive:true});
  canvas.addEventListener('touchmove', e => {
    if (e.touches.length===2) {
      const d = Math.hypot(e.touches[0].clientX-e.touches[1].clientX, e.touches[0].clientY-e.touches[1].clientY);
      if (pinchD>0) {
        st.zoom = Math.max(0.5, Math.min(3.2, st.zoom * d/pinchD));
      }
      pinchD = d;
      st.lastTouch = Date.now();
    }
  }, {passive:true});

  // ---------- 渲染循环 ----------
  function draw() {
    st.rafId = requestAnimationFrame(draw);
    const ctx = st.ctx;
    if (!ctx || st.w<10) return;

    // 讲课同步：老师端上报视角；学生端跟随老师视角
    if (window.__syncRole === 'teacher') {
      window.__viewInfo = { rotX: st.rotX, rotY: st.rotY, zoom: st.zoom };
    } else if (window.__syncRole === 'student' && window.__applyView) {
      st.rotX = window.__applyView.rotX;
      st.rotY = window.__applyView.rotY;
      st.zoom = window.__applyView.zoom;
    }

    if (st.auto && Date.now()-st.lastTouch > 2500) st.rotY += 0.007;

    ctx.clearRect(0,0,st.w,st.h);

    // 2D 结构式：画平面结构，跳过 3D 旋转与动画
    if (molDrawMode === '2d') {
      drawMol2D(st, ctx);
      return;
    }

    // 中心 + 投影尺度
    const ccx = st.w/2, ccy = st.h/2;
    const S = Math.min(st.w, st.h) * 0.34 * st.zoom;
    const FOV = 3.6; // 透视相机距离（越大越接近正交）

    // 旋转矩阵（先绕Y再绕X）
    const sy=Math.sin(st.rotY), cy_=Math.cos(st.rotY);
    const sx=Math.sin(st.rotX), cx_=Math.cos(st.rotX);

    // 热运动（气体 / 液体才打开）。注意：只抖 x/y（屏幕平面内），
    // 不抖 z —— z 抖动会让原子深度反复穿越、遮挡关系每秒翻转多次，
    // 视觉上就是"闪一下、变色"。z 固定后前后关系永远稳定。
    const tNow = Date.now() * 0.001;
    const amp = st.motion || 0;

    function proj(x, y, z) {
      let X = x*cy_ + z*sy;
      let Z = -x*sy + z*cy_;
      const y2 = y*cx_ - Z*sx;
      const z2 = y*sx + Z*cx_;
      const depth = z2 + FOV;
      const persp = FOV / Math.max(depth, 0.1);
      return { sx: ccx + X*S*persp, sy: ccy - y2*S*persp, depth: depth, scale: persp };
    }

    // 晶胞线框（晶体视图）
    if (st.box && st.box.length === 8 && typeof XT_BOX_EDGES !== 'undefined') {
      const bp = st.box.map(p => proj(p[0], p[1], p[2]));
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(126,200,255,0.28)';
      ctx.lineWidth = 1;
      for (const e of XT_BOX_EDGES) {
        ctx.beginPath();
        ctx.moveTo(bp[e[0]].sx, bp[e[0]].sy);
        ctx.lineTo(bp[e[1]].sx, bp[e[1]].sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 投影所有原子
    const pts = st.atoms.map(a => {
      let x = a.x, y = a.y, z = a.z;
      if (amp > 0) {
        x += Math.sin(tNow * 0.9 + a.ph) * amp;
        y += Math.cos(tNow * 0.75 + a.ph * 1.7) * amp;
      }
      const p = proj(x, y, z);
      const baseR = a.r * S * p.scale;
      p.r = (st.mode === 'crystal')
        ? Math.min(baseR * 0.55, 0.13 * S * p.scale)
        : baseR * 0.95;
      p.color = a.color;
      p.el = a.el;
      return p;
    });

    // 画化学键（先画键再画球，球盖住键端）
    const ctxB = ctx;
    st.bonds.forEach(b => {
      const p1 = pts[b[0]], p2 = pts[b[1]];
      if (!p1 || !p2) return;
      const order = Math.min(b[2]||1, 3);

      // 深度感：远处键更暗
      const avgD = (p1.depth+p2.depth)/2;
      const alpha = Math.max(0.35, Math.min(1, 1.6 - (avgD-FOV)*0.9));
      const dashed = (b[3] === 'dash');

      function drawLine(off) {
        // 计算垂直偏移方向（屏幕空间）
        const dx = p2.sx-p1.sx, dy = p2.sy-p1.sy;
        const len = Math.hypot(dx,dy) || 1;
        const ox = -dy/len*off, oy = dx/len*off;
        ctxB.strokeStyle = `rgba(150,158,175,${alpha})`;
        ctxB.lineWidth = Math.max(1.5, 0.11*S*perspMid(p1,p2));
        ctxB.lineCap = 'round';
        ctxB.beginPath();
        ctxB.moveTo(p1.sx+ox, p1.sy+oy);
        ctxB.lineTo(p2.sx+ox, p2.sy+oy);
        ctxB.stroke();
      }
      function perspMid(a,b){ return (a.scale+b.scale)/2; }

      if (dashed) { ctxB.save(); ctxB.setLineDash([3, 4]); }
      if (order===1) drawLine(0);
      else {
        const w = Math.max(3, 0.055*S*perspMid(p1,p2));
        for (let k=0;k<order;k++) {
          drawLine((k-(order-1)/2)*w*1.6);
        }
      }
      if (dashed) ctxB.restore();
    });

    // 画家算法：远的先画
    const order = pts.map((p,i)=>i).sort((a,b)=>pts[b].depth-pts[a].depth);
    for (const i of order) {
      const p = pts[i];
      if (p.r<=0) continue;
      // 球体：预渲染贴图（径向渐变模拟左上光源，已含轮廓微光）
      const spr = getBallSprite(p.color, p.r);
      ctx.drawImage(spr.c, p.sx - spr.R, p.sy - spr.R, spr.R * 2, spr.R * 2);
    }
  }
  draw();
}

// 颜色工具：变亮/变暗
function lighten(hex, f) {
  const [r,g,b] = hexRGB(hex);
  return `rgb(${Math.round(r+(255-r)*f)},${Math.round(g+(255-g)*f)},${Math.round(b+(255-b)*f)})`;
}
function darken(hex, f) {
  const [r,g,b] = hexRGB(hex);
  return `rgb(${Math.round(r*(1-f))},${Math.round(g*(1-f))},${Math.round(b*(1-f))})`;
}
function hexRGB(hex) {
  const h = hex.replace('#','');
  return [parseInt(h.substr(0,2),16), parseInt(h.substr(2,2),16), parseInt(h.substr(4,2),16)];
}

// ---------- 球体贴图缓存 ----------
// 之前每帧为每个原子 createRadialGradient + arc + fill + stroke，
// 晶体模式上百个原子时是低端机掉帧（视觉"跳动"）的元凶。
// 改为按（颜色, 半径）缓存离屏贴图，每帧只 drawImage。
const _ballCache = new Map();
function getBallSprite(color, r) {
  const R = Math.max(1, Math.ceil(r));
  const key = color + '|' + R;
  let spr = _ballCache.get(key);
  if (!spr) {
    const q = 2; // 2x 超采样，缩放绘制时保持边缘清晰
    const c = document.createElement('canvas');
    c.width = c.height = (R + 1) * 2 * q;
    const cc = c.width / 2;
    const g2 = c.getContext('2d');
    const g = g2.createRadialGradient(
      cc - R * 0.35 * q, cc - R * 0.4 * q, R * 0.1 * q,
      cc, cc, R * 1.05 * q
    );
    g.addColorStop(0, lighten(color, 0.55));
    g.addColorStop(0.55, color);
    g.addColorStop(1, darken(color, 0.45));
    g2.fillStyle = g;
    g2.beginPath();
    g2.arc(cc, cc, R * q, 0, Math.PI * 2);
    g2.fill();
    // 轮廓微光（并入贴图，省掉每球一次 stroke）
    g2.strokeStyle = 'rgba(255,255,255,0.08)';
    g2.lineWidth = q;
    g2.stroke();
    spr = { c, R };
    if (_ballCache.size > 400) _ballCache.clear(); // 防止无限增长
    _ballCache.set(key, spr);
  }
  return spr;
}

// 分子实物图（生活中的样子）：有图就展示，无图返回空
function moleculeImgHTML(mol) {
  const info = MOLECULE_IMG && MOLECULE_IMG[mol.name];
  if (!info) return '';
  const cap = LANG==='en' ? (MOLECULE_IMG_CAP_EN[mol.name] || info.cap || '') : (info.cap || '');
  return `
    <div class="mol-img">
      <img src="${info.url}" loading="lazy" onerror="this.parentElement.style.display='none'">
      <div class="mol-img-cap">${cap}</div>
    </div>`;
}

// 描述分子：优先用手工撰写的详细科普描述，缺失时回退自动生成
function describeMolecule(mol) {
  const manual = LANG==='en' ? (MOLECULE_DESC_EN[mol.name] || MOLECULE_DESC[mol.name]) : MOLECULE_DESC[mol.name];
  if (manual) return manual;
  const atoms = mol.atoms;
  const count = {};
  atoms.forEach(a => { count[a.el] = (count[a.el]||0)+1; });
  const parts = Object.entries(count).map(([el,n]) => LANG==='en' ? `${el} × ${n}` : `${el} ${n} 个`).join(LANG==='en' ? ', ' : '、');
  if (atoms.length === 1) return LANG==='en' ? 'A monatomic molecule (noble gas), made of a single atom.' : '单原子分子（惰性气体），由 1 个原子构成。';
  return LANG==='en' ? `Total ${atoms.length} atoms: ${parts}.` : `共 ${atoms.length} 个原子：${parts}。`;
}

// 销毁场景
function destroyMoleculeScene() {
  if (!moleculeScene) return;
  if (moleculeScene.rafId) cancelAnimationFrame(moleculeScene.rafId);
  if (moleculeScene._onResize) window.removeEventListener('resize', moleculeScene._onResize);
  moleculeScene = null;
}
