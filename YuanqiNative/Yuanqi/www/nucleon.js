/* ============ 第三层：单个核子（质子/中子 → 夸克） ============ */

function startNucleonView(el, type) {
  currentLevel = 'nucleon';
  const isProton = type === 'p';
  const label = isProton ? t('质子','Proton') : t('中子','Neutron');
  const charge = isProton ? (LANG==='en' ? '+1 (positive)' : '+1（正电）') : (LANG==='en' ? '0 (neutral)' : '0（不带电）');
  // 质子 = uud，中子 = udd
  const quarks = isProton ? [t('上夸克 u','Up quark u'), t('上夸克 u','Up quark u'), t('下夸克 d','Down quark d')] : [t('上夸克 u','Up quark u'), t('下夸克 d','Down quark d'), t('下夸克 d','Down quark d')];
  const qShort = isProton ? ['u','u','d'] : ['u','d','d'];
  const qColors = isProton ? ['#ff6b6b','#ff6b6b','#5c9df5'] : ['#ff6b6b','#5c9df5','#5c9df5'];
  const sc = LANG==='en' ? LAYER_SCIENCE_EN.nucleon : LAYER_SCIENCE.nucleon;

  const zv = document.getElementById('zoom-view');
  zv.innerHTML = `
    <div class="zoom-top">
      <div class="back-btn" onclick="goBack()">‹</div>
      <div class="zoom-title">
        <div class="t1">${label}</div>
        <div class="t2">${elName(el)} ${t('核内','nucleus')} · ${t('电荷','charge')} ${charge}</div>
      </div>
    </div>
    <div id="canvas-wrap"><canvas id="anim-canvas"></canvas></div>
    <div class="info-card">
      <div class="sci-title">${label}<span class="badge">${t('第 3 层','Layer 3')}</span></div>
      <div class="plain">${sc.plain}</div>
      <div class="detail">${sc.detail}</div>
      <div class="scale">
        ${LANG==='en' ? 'This' : '这个'}${label}${t('由 3 个夸克组成',' is made of 3 quarks')}：<br>
        ${quarks.map((q,i)=>`<span style="color:${qColors[i]};font-weight:600">${q}</span>`).join(' + ')}
      </div>
    </div>
    <div class="bottom-hint"><span style="color:#ffc078;">${t('点一个夸克，进入最深处 →','Tap a quark to reach the deepest layer →')}</span></div>
  `;

  const canvas = document.getElementById('anim-canvas');
  const wrap = document.getElementById('canvas-wrap');
  const ctx = canvas.getContext('2d');
  let cx, cy;

  function resize() {
    const w = wrap.clientWidth || 300;
    const h = wrap.clientHeight || 300;
    setupHiDPI(canvas, ctx, w, h);
    cx = w/2;
    cy = h/2;
  }
  resize();
  window.addEventListener('resize', resize);

  const R = Math.min(canvas.clientWidth || wrap.clientWidth || 300, canvas.clientHeight || wrap.clientHeight || 300) * 0.28;

  // 三个夸克位置（正三角形）
  const qPos = [
    { x: 0, y: -R },
    { x: R*Math.cos(Math.PI/6), y: R*Math.sin(Math.PI/6) },
    { x: -R*Math.cos(Math.PI/6), y: R*Math.sin(Math.PI/6) },
  ];

  function draw() {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const t = Date.now();

    // 胶子连接线（强力场，带脉动）
    for (let i=0;i<3;i++) {
      for (let j=i+1;j<3;j++) {
        const x1 = cx+qPos[i].x, y1 = cy+qPos[i].y;
        const x2 = cx+qPos[j].x, y2 = cy+qPos[j].y;
        const g = ctx.createLinearGradient(x1,y1,x2,y2);
        g.addColorStop(0,'rgba(255,200,80,0.6)');
        g.addColorStop(1,'rgba(255,200,80,0.6)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 3 + Math.sin(t/300 + i+j)*0.8;
        ctx.beginPath();
        ctx.moveTo(x1,y1);
        ctx.lineTo(x2,y2);
        ctx.stroke();
        // 胶子粒子流动（双向多个）
        for (let m=0;m<2;m++) {
          const flow = ((t/600 + m*0.5) % 1);
          const fx = x1 + (x2-x1)*flow;
          const fy = y1 + (y2-y1)*flow;
          ctx.fillStyle = '#ffe08a';
          ctx.beginPath();
          ctx.arc(fx,fy,3,0,Math.PI*2);
          ctx.fill();
        }
      }
    }

    // 夸克本体（带脉动）
    qPos.forEach((p, i) => {
      const x = cx+p.x, y = cy+p.y;
      const pulse = 1 + Math.sin(t/350 + i*1.5) * 0.12;
      const qr = R * 0.22 * pulse;
      const g = ctx.createRadialGradient(x,y,0,x,y,qr*1.5);
      const col = qColors[i];
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x,y,qr*1.5,0,Math.PI*2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x,y,qr,0,Math.PI*2);
      ctx.fill();
      // 标注上/下夸克字母
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.font = `bold ${Math.max(11, qr*0.9)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(qShort[i], x, y);
    });

    requestAnimationFrame(draw);
  }

  canvas.addEventListener('click', (ev) => {
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    qPos.forEach((p, i) => {
      const d = Math.hypot(x-(cx+p.x), y-(cy+p.y));
      if (d < R*0.35) {
        // 直接进入能量弦层（跳过单个夸克层）
        pushLevel('string', el, { isProton, quarkIdx: i });
        startStringView(el, isProton, i);
      }
    });
  });

  draw();
}
