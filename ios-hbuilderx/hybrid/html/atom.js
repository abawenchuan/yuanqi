/* ============ 第一层：原子（3D 电子云模型，可旋转缩放） ============
   3D 原理：每个电子的轨道是一个倾斜平面上的圆，用旋转矩阵投影到屏幕画椭圆。
   坐标约定：轨道半径用归一化比例（0.27=0.27R），投影时统一乘 S=R*zoom，只乘一次！
   单指拖动旋转视角，双指缩放，静置自动缓慢旋转。
   纯 Canvas 2D，无 WebGL 依赖。
   ============================================================ */

let atomAnim = null;

function startAtomView(el) {
  currentLevel = 'atom';
  const zv = document.getElementById('zoom-view');
  const neutrons = getNeutrons(el.number);
  const shells = getShells(el.number);
  const shellText = LANG==='en'
    ? shells.map((n,i)=>`${n} (shell ${i+1})`).join(', ')
    : shells.map((n,i)=>`第${i+1}层${n}个`).join('、');
  const fun = elFun(el);
  const sc = LANG==='en' ? LAYER_SCIENCE_EN.atom : LAYER_SCIENCE.atom;
  zv.innerHTML = `
    <div class="zoom-top">
      <div class="back-btn" onclick="goBack()">‹</div>
      <div class="zoom-title">
        <div class="t1">${elName(el)} · ${el.symbol}</div>
        <div class="t2">${LANG==='en' ? 'Element No.' : '第'} ${el.number} ${LANG==='en' ? '' : '号元素'}</div>
      </div>
      <div class="model-toggle" id="model-toggle">
        <span class="mt-opt on" data-model="bohr">${t('玻尔模型','Bohr model')}</span>
        <span class="mt-opt" data-model="cloud">${t('电子云','Electron cloud')}</span>
      </div>
      <div class="pt-btn" onclick="togglePeriodicTable()">${t('周期表','Periodic Table')}</div>
    </div>
    <div id="canvas-wrap"><canvas id="anim-canvas"></canvas></div>
    <div class="info-card">
      <div class="sci-title">${elName(el)}（${el.symbol}）<span class="badge">${t('元素','Element')}</span></div>
      <div class="plain">${fun.use ? fun.use : t('一种化学元素，是构成物质的基本材料之一。','A chemical element, one of the basic building blocks of matter.')}</div>
      ${fun.origin ? `<div class="detail">${t('名字来源','Name origin')}：${fun.origin}</div>` : ''}
      <div class="scale">
        ${t('质子','Protons')} ${el.number} · ${t('中子','Neutrons')} ${neutrons} (${t('最稳定同位素','most stable isotope')})<br>
        ${t('电子','Electrons')} ${el.number}：${shellText}
      </div>
      <div class="scale">${sc.scale}</div>
    </div>
    <div class="bottom-hint">${t('单指拖动旋转 · 双指缩放放大 · ','Drag to rotate · pinch to zoom · ')}<span style="color:#ffc078;">${t('点原子核看下一层 →','tap the nucleus to go deeper →')}</span></div>
  `;

  const canvas = document.getElementById('anim-canvas');
  const wrap = document.getElementById('canvas-wrap');
  const ctx = canvas.getContext('2d');

  // ---- 状态 ----
  let cx, cy, R;
  let rotX = 0.35, rotY = 0.5;   // 初始 3D 视角
  let zoom = 1;
  let autoRotate = true;
  let lastInteract = 0;
  let atomModel = 'bohr';  // 'bohr' 玻尔模型 | 'cloud' 电子云模型

  // 模型切换按钮
  const toggleEl = document.getElementById('model-toggle');
  if (toggleEl) {
    toggleEl.querySelectorAll('.mt-opt').forEach(opt => {
      opt.addEventListener('click', () => {
        atomModel = opt.dataset.model;
        toggleEl.querySelectorAll('.mt-opt').forEach(o => o.classList.toggle('on', o === opt));
      });
    });
  }

  function resize() {
    const w = wrap.clientWidth || 300;
    const h = wrap.clientHeight || 300;
    setupHiDPI(canvas, ctx, w, h);
    cx = w / 2;
    cy = h / 2;
    R = Math.min(w, h) * 0.34;
  }
  resize();
  window.addEventListener('resize', resize);

  // ---- 电子：每个分配一个倾斜轨道平面（轨道半径为归一化比例）----
  // 注意：电子必须和它所在层的轨道用完全相同的倾斜参数，否则电子会"不在轨道上"！
  const electrons = [];
  shells.forEach((count, idx) => {
    const orbitN = 0.27 + idx * 0.17;          // 归一化轨道半径（×S 得像素）
    const tiltX = (idx * 0.9 + 0.3) * (idx % 2 ? 1 : -1);
    const tiltY = idx * 0.7 + 0.2;
    for (let i=0;i<count;i++) {
      electrons.push({
        orbitN,
        angle: (i / count) * Math.PI * 2 + idx * 0.9,
        speed: (0.02 + Math.random()*0.012) / (idx+1),
        size: 3.0 - idx*0.27,        // 电子缩小约 1/3
        planeX: tiltX,               // 与轨道完全一致
        planeY: tiltY
      });
    }
  });

  const nucleusR = Math.max(13, R * 0.11);

  // ---- 3D 旋转工具（输入输出都是归一化坐标） ----
  function rot3d(x, y, z) {
    // 绕 Y 轴
    const x1 = x*Math.cos(rotY) + z*Math.sin(rotY);
    const z1 = -x*Math.sin(rotY) + z*Math.cos(rotY);
    // 绕 X 轴
    const y2 = y*Math.cos(rotX) - z1*Math.sin(rotX);
    const z2 = y*Math.sin(rotX) + z1*Math.cos(rotX);
    return { x: x1, y: y2, z: z2 };
  }

  // ---- 交互：单指旋转 + 双指缩放 ----
  let dragging=false, lastX=0, lastY=0, pinchD=0;
  let tapStart=0, tapMoved=0;

  canvas.addEventListener('pointerdown', e => {
    dragging=true; lastX=e.clientX; lastY=e.clientY;
    autoRotate=false; tapStart=Date.now(); tapMoved=0;
    try { canvas.setPointerCapture(e.pointerId); } catch(_){}
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx=e.clientX-lastX, dy=e.clientY-lastY;
    tapMoved += Math.abs(dx)+Math.abs(dy);
    rotY += dx*0.011;
    rotX += dy*0.011;
    if (rotX>1.4) rotX=1.4; if (rotX<-1.4) rotX=-1.4;
    lastX=e.clientX; lastY=e.clientY;
    lastInteract=Date.now();
  });
  canvas.addEventListener('pointerup', e => {
    dragging=false; lastInteract=Date.now();
    // 轻点（几乎没拖动）且点在原子核上 → 进入下一层
    if (tapMoved < 8 && Date.now()-tapStart < 400) {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      const dist = Math.hypot(px-cx, py-cy);
      if (dist < nucleusR*zoom*1.8 + 10) {
        pushLevel('nucleus', el);
        startNucleusView(el);
      }
    }
  });
  canvas.addEventListener('pointercancel', ()=>{ dragging=false; });
  canvas.addEventListener('touchstart', e => {
    if (e.touches.length===2) {
      pinchD = Math.hypot(e.touches[0].clientX-e.touches[1].clientX, e.touches[0].clientY-e.touches[1].clientY);
    }
  }, {passive:true});
  canvas.addEventListener('touchmove', e => {
    if (e.touches.length===2) {
      const d = Math.hypot(e.touches[0].clientX-e.touches[1].clientX, e.touches[0].clientY-e.touches[1].clientY);
      if (pinchD>0) zoom = Math.max(0.5, Math.min(8, zoom * d/pinchD));
      pinchD = d;
      lastInteract = Date.now();
    }
  }, {passive:true});

  // ---- 渲染 ----
  // 电子云模型：预生成概率密度点（确定性随机，避免每帧闪烁）
  const cloudPoints = [];
  (function buildCloud() {
    let seed = 42;
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    shells.forEach((count, idx) => {
      // 每层生成若干云点，点数随层电子数增加
      const nCloud = Math.min(260, 60 + count * 22);
      const orbitN = 0.27 + idx * 0.17;
      for (let i=0;i<nCloud;i++) {
        // 球壳内随机：半径在轨道附近呈高斯分布（概率密度）
        const g = (rnd()+rnd()+rnd())/3;  // 近似正态，集中在中部
        const rr = orbitN * (0.55 + g * 0.9);
        const theta = rnd() * Math.PI * 2;
        const phi = Math.acos(2*rnd() - 1);
        const px = Math.sin(phi)*Math.cos(theta)*rr;
        const py = Math.sin(phi)*Math.sin(theta)*rr;
        const pz = Math.cos(phi)*rr;
        cloudPoints.push({ x:px, y:py, z:pz, layer:idx, a: 0.10 + rnd()*0.22 });
      }
    });
  })();

  function drawElectronCloud() {
    const S = R * zoom;
    // 旋转并投影所有云点
    const proj = cloudPoints.map(p => {
      const q = rot3d(p.x, p.y, p.z);
      return { sx: cx + q.x*S, sy: cy - q.y*S, depth: q.z, layer: p.layer, a: p.a };
    });
    // 分层：核后的云先画，核前的后画
    const back = proj.filter(p => p.depth < 0).sort((a,b)=>a.depth-b.depth);
    const front = proj.filter(p => p.depth >= 0).sort((a,b)=>b.depth-a.depth);

    // 云的半透明光晕（用大半径低透明度圆，叠加出概率云效果）
    function paintCloud(list) {
      list.forEach(p => {
        const cloudR = (p.layer === 0 ? 9 : 7) * zoom;
        const g = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, cloudR);
        g.addColorStop(0, `rgba(120,190,255,${p.a})`);
        g.addColorStop(1, 'rgba(120,190,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.sx, p.sy, cloudR, 0, Math.PI*2); ctx.fill();
      });
    }

    paintCloud(back);

    // 原子核
    const nr = nucleusR * zoom;
    const ng = ctx.createRadialGradient(cx,cy,0,cx,cy,nr*1.3);
    ng.addColorStop(0,'rgba(245,87,108,0.75)');
    ng.addColorStop(0.6,'rgba(200,60,80,0.35)');
    ng.addColorStop(1,'rgba(200,60,80,0)');
    ctx.fillStyle = ng;
    ctx.beginPath(); ctx.arc(cx,cy,nr*1.3,0,Math.PI*2); ctx.fill();
    const ncore = ctx.createRadialGradient(cx,cy,0,cx,cy,nr);
    ncore.addColorStop(0,'rgba(190,70,90,0.85)');
    ncore.addColorStop(1,'rgba(140,50,65,0.6)');
    ctx.fillStyle = ncore;
    ctx.beginPath(); ctx.arc(cx,cy,nr,0,Math.PI*2); ctx.fill();
    drawNucleons3D(ctx, cx, cy, nr, el.number, getNeutrons(el.number), rotX, rotY, zoom);

    paintCloud(front);
  }

  function draw() {
    ctx.clearRect(0,0,canvas.width,canvas.height);

    if (autoRotate && Date.now()-lastInteract > 2500) rotY += 0.005;

    const S = R * zoom;  // 归一化坐标 → 像素的唯一缩放点

    // 讲课同步：老师端上报视角；学生端跟随老师视角
    if (window.__syncRole === 'teacher') {
      window.__viewInfo = { rotX, rotY, zoom };
    } else if (window.__syncRole === 'student' && window.__applyView) {
      rotX = window.__applyView.rotX;
      rotY = window.__applyView.rotY;
      zoom = window.__applyView.zoom;
    }

    // ============ 电子云模型（概率密度云）============
    if (atomModel === 'cloud') {
      drawElectronCloud();
      requestAnimationFrame(draw);
      return;
    }

    // ---- 预计算：轨道投影点（带深度）----
    const orbitPaths = shells.map((_, idx) => {
      const orbitN = 0.27 + idx * 0.17;
      const tiltX = (idx*0.9+0.3) * (idx%2?1:-1);
      const tiltY = idx*0.7+0.2;
      const pts = [];
      const N = 72;
      for (let k=0;k<=N;k++) {
        const a = k/N*Math.PI*2;
        const px = Math.cos(a)*orbitN;
        const py = Math.sin(a)*orbitN;
        const y1 = py*Math.cos(tiltX);
        const z1 = py*Math.sin(tiltX);
        const x2 = px*Math.cos(tiltY) + z1*Math.sin(tiltY);
        const z2 = -px*Math.sin(tiltY) + z1*Math.cos(tiltY);
        const p = rot3d(x2, y1, z2);
        pts.push({ sx: cx + p.x*S, sy: cy - p.y*S, d: p.z });
      }
      return { pts, alpha: 0.42 + idx*0.04 };
    });

    // ---- 预计算：电子投影（带深度）----
    const proj = electrons.map(e => {
      e.angle += e.speed;
      const a = e.angle;
      const px = Math.cos(a)*e.orbitN;
      const py = Math.sin(a)*e.orbitN;
      const y1 = py*Math.cos(e.planeX);
      const z1 = py*Math.sin(e.planeX);
      const x2 = px*Math.cos(e.planeY) + z1*Math.sin(e.planeY);
      const z2 = -px*Math.sin(e.planeY) + z1*Math.cos(e.planeY);
      const p = rot3d(x2, y1, z2);
      return {
        sx: cx + p.x*S,
        sy: cy - p.y*S,
        depth: p.z,
        size: e.size
      };
    });

    // 分层绘制工具：按"线段"归属画半圈（两端深度同号才归一边；
    // 跨越深度零面的穿越段两边都画 → 半圆衔接处没有缺口）
    function strokeOrbitHalf(path, front) {
      ctx.strokeStyle = `rgba(140,180,255,${path.alpha})`;
      ctx.lineWidth = 1.2;
      const pts = path.pts;
      ctx.beginPath();
      let drawing = false;
      for (let k=1;k<pts.length;k++) {
        const d1 = pts[k-1].d, d2 = pts[k].d;
        const ok = front ? (d1 >= 0 || d2 >= 0) : (d1 < 0 || d2 < 0);
        if (ok) {
          if (!drawing) { ctx.moveTo(pts[k-1].sx, pts[k-1].sy); drawing = true; }
          ctx.lineTo(pts[k].sx, pts[k].sy);
        } else {
          drawing = false;
        }
      }
      ctx.stroke();
    }

    function drawElectronList(list) {
      list.sort((a,b)=>a.depth-b.depth);
      list.forEach(p => {
        const g = ctx.createRadialGradient(p.sx,p.sy,0,p.sx,p.sy,p.size*3);
        g.addColorStop(0,'rgba(120,200,255,0.9)');
        g.addColorStop(1,'rgba(120,200,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.sx,p.sy,p.size*3,0,Math.PI*2);
        ctx.fill();
        const depthFade = 0.6 + 0.4*Math.max(0, Math.min(1, 1-(p.depth+1)/2));
        ctx.fillStyle = `rgba(207,232,255,${depthFade})`;
        ctx.beginPath();
        ctx.arc(p.sx,p.sy,p.size,0,Math.PI*2);
        ctx.fill();
      });
    }

    const backE = proj.filter(p => p.depth < 0);
    const frontE = proj.filter(p => p.depth >= 0);

    // 1) 轨道：核后半圈
    orbitPaths.forEach(path => strokeOrbitHalf(path, false));
    // 2) 核后面的电子
    drawElectronList(backE);
    // 3) 原子核（会自然挡住后排电子和轨道）
    const nr = nucleusR * zoom;
    const ng = ctx.createRadialGradient(cx,cy,0,cx,cy,nr*1.3);
    ng.addColorStop(0,'rgba(245,87,108,0.75)');
    ng.addColorStop(0.6,'rgba(200,60,80,0.35)');
    ng.addColorStop(1,'rgba(200,60,80,0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(cx,cy,nr*1.3,0,Math.PI*2);
    ctx.fill();

    const ncore = ctx.createRadialGradient(cx,cy,0,cx,cy,nr);
    ncore.addColorStop(0,'rgba(190,70,90,0.85)');
    ncore.addColorStop(1,'rgba(140,50,65,0.6)');
    ctx.fillStyle = ncore;
    ctx.beginPath();
    ctx.arc(cx,cy,nr,0,Math.PI*2);
    ctx.fill();

    drawNucleons3D(ctx, cx, cy, nr, el.number, getNeutrons(el.number), rotX, rotY, zoom);

    // 4) 轨道：核前半圈（画在核上面，能看见轨道从核前穿过）
    orbitPaths.forEach(path => strokeOrbitHalf(path, true));
    // 5) 核前面的电子（从核前经过时盖住核）
    drawElectronList(frontE);

    requestAnimationFrame(draw);
  }

  draw();
}

// 3D 排布的核子点：Fibonacci 球分布，投影后按深度排序绘制
function drawNucleons3D(ctx, cx, cy, nr, protons, neutrons, rotX, rotY, zoom) {
  const total = protons + neutrons;
  if (total === 0) return;

  const points = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i=0;i<total;i++) {
    const y = 1 - (i / Math.max(1,total-1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y*y));
    const theta = golden * i;
    const rr = 0.72 * Math.cbrt((i+0.5)/total);
    points.push({
      x: Math.cos(theta)*radius*rr,
      y: y*rr,
      z: Math.sin(theta)*radius*rr,
      isProton: i < protons
    });
  }

  const cyr = Math.cos(rotY), syr = Math.sin(rotY);
  const cxr = Math.cos(rotX), sxr = Math.sin(rotX);
  const projected = points.map(p => {
    const x1 = p.x*cyr + p.z*syr;
    const z1 = -p.x*syr + p.z*cyr;
    const y2 = p.y*cxr - z1*sxr;
    const z2 = p.y*sxr + z1*cxr;
    return { sx: cx + x1*nr, sy: cy - y2*nr, depth: z2, isProton: p.isProton };
  });
  projected.sort((a,b)=>a.depth-b.depth);

  const dotR = Math.max(1.6, nr * 0.13);
  projected.forEach(p => {
    const fade = 0.6 + 0.4*Math.max(0, Math.min(1, 1-(p.depth+1)/2));
    // 放大时核子点颜色更饱和、更亮，便于一颗一颗看清
    const sat = Math.min(1, 0.7 + (zoom-1)*0.15);
    ctx.fillStyle = p.isProton
      ? `rgba(${Math.round(255)},${Math.round(120*sat + 60*(1-sat))},${Math.round(110*sat + 90*(1-sat))},${fade})`
      : `rgba(${Math.round(110*sat + 160*(1-sat))},${Math.round(180)},${Math.round(250)},${fade})`;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, dotR, 0, Math.PI*2);
    ctx.fill();
    // 放大后给每颗核子加细描边，颗粒分明
    if (zoom > 2) {
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  });
}

function exitAtom() {
  if (atomAnim) cancelAnimationFrame(atomAnim);
}
