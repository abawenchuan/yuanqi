/* ============ 第五层：能量弦（理论推论，未证实） ============ */
/* 层级：元素 → 原子 → 原子核 → 质子/中子 → 能量弦（点夸克直接进入） */

function startStringView(el, isProton, quarkIdx) {
  currentLevel = 'string';
  const qNames = isProton ? [t('上夸克 up','Up quark'),t('上夸克 up','Up quark'),t('下夸克 down','Down quark')] : [t('上夸克 up','Up quark'),t('下夸克 down','Down quark'),t('下夸克 down','Down quark')];
  const quarkName = qNames[quarkIdx];
  const sc = LANG==='en' ? LAYER_SCIENCE_EN.string : LAYER_SCIENCE.string;

  const zv = document.getElementById('zoom-view');
  zv.innerHTML = `
    <div class="zoom-top">
      <div class="back-btn" onclick="goBack()">‹</div>
      <div class="zoom-title">
        <div class="t1">${t('一维能量弦','One-dimensional energy string')}</div>
        <div class="t2">${quarkName} ${t('的最深处','deepest layer')}</div>
      </div>
    </div>
    <div class="disclaimer">⚠ ${t('理论推论 · 尚未证实','Theoretical conjecture · not yet confirmed')}</div>
    <div id="canvas-wrap"><canvas id="anim-canvas"></canvas></div>
    <div class="info-card">
      <div class="sci-title">${t('能量弦','Energy string')}<span class="badge">${t('第 5 层 · 最深处','Layer 5 · deepest')}</span></div>
      <div class="plain">${sc.plain}</div>
      <div class="detail">${t('不同的振动方式，就「变」出不同的粒子——就像一根弦弹不同音符。','Different vibration modes "become" different particles — like a string playing different notes.')}</div>
      <div class="warn">⚠ ${sc.warn}</div>
    </div>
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

  // 多条弦，不同振动模式（开弦/闭弦）
  const strings = [];
  const modeColors = ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#4dabf7', '#9775fa', '#f783ac'];
  for (let i=0;i<7;i++) {
    strings.push({
      open: i%2===0,
      mode: i+1,
      amp: 30 + i*8,
      len: 80 + i*10,
      speed: 1.5 + i*0.4,
      color: modeColors[i],
      phase: Math.random()*Math.PI*2
    });
  }

  const totalH = strings.length * 90;
  const startY = cy - totalH/2 + 40;

  function draw() {
    ctx.clearRect(0,0,canvas.width,canvas.height);

    const bg = ctx.createRadialGradient(cx,cy,0,cx,cy,Math.min(canvas.width,canvas.height)*0.5);
    bg.addColorStop(0,'rgba(120,80,255,0.15)');
    bg.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0,0,canvas.width,canvas.height);

    const time = Date.now()/1000;

    strings.forEach((s, i) => {
      const y = startY + i*90;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      const steps = 120;
      for (let k=0;k<=steps;k++) {
        const t = k/steps;
        let x, yy;
        if (s.open) {
          x = cx - s.len + t*s.len*2;
          const env = Math.sin(Math.PI*t);
          yy = y + Math.sin(t*s.mode*Math.PI*2 + time*s.speed*2 + s.phase) * s.amp * env;
        } else {
          const ang = t*Math.PI*2;
          const r = s.len + Math.sin(s.mode*ang + time*s.speed*3 + s.phase)*s.amp*0.4;
          x = cx + Math.cos(ang)*r;
          yy = y + Math.sin(ang)*r*0.6;
        }
        if (k===0) ctx.moveTo(x,yy);
        else ctx.lineTo(x,yy);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    });

    requestAnimationFrame(draw);
  }

  draw();
}
