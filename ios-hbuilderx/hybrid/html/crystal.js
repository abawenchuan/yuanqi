/* ============ 物质的原子排列（晶体 / 聚集态）3D 结构库 ============
   与 molecule3d.js 的"单个分子球棍模型"不同，这里展示的是：
   大量原子（或分子）在空间中按什么规律堆在一起。
     金刚石 → 三维共价网状；石墨 → 蜂巢层状；食盐 → 离子立方点阵；
     石英 → 硅氧四面体空间网；冰 → 六方氢键网；塑料 → 高分子链；
     气体 → 分子自由飞散；液体 → 密堆但无序；分子晶体 → 整齐排布……
   坐标单位用埃（Å），尽量采用真实晶格常数与键长，渲染时自动归一化。
   生成方式：晶胞基元 basis（分数坐标）+ 基矢 vecs + 超胞重复 rep → 原子坐标，
   再按"距离阈值 + 允许的元素对"自动建键。
   ============================================================ */

/* ---------------- 通用小工具 ---------------- */

// 确定性随机：同一物质每次生成的结构一致，避免来回切换时闪变
function xtRand(seed) {
  let s = 7;
  const str = String(seed || 'x');
  for (let i = 0; i < str.length; i++) s = (s * 31 + str.charCodeAt(i)) % 2147483647;
  if (s <= 0) s = 12345;
  return function () { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

// 由基元 + 基矢 + 重复次数生成原子云
function xtLattice(basis, vecs, rep) {
  const atoms = [];
  for (let i = 0; i < rep[0]; i++)
    for (let j = 0; j < rep[1]; j++)
      for (let k = 0; k < rep[2]; k++)
        for (const b of basis) {
          const f = b.f;
          atoms.push({
            el: b.el,
            x: (f[0] + i) * vecs[0][0] + (f[1] + j) * vecs[1][0] + (f[2] + k) * vecs[2][0],
            y: (f[0] + i) * vecs[0][1] + (f[1] + j) * vecs[1][1] + (f[2] + k) * vecs[2][1],
            z: (f[0] + i) * vecs[0][2] + (f[1] + j) * vecs[1][2] + (f[2] + k) * vecs[2][2]
          });
        }
  return atoms;
}

function xtDist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }

// 自动建键：距离 <= max 且元素对被允许（allow 为空则不限）
function xtBond(atoms, max, allow) {
  const bonds = [];
  const okPair = (e1, e2) => {
    if (!allow) return true;
    for (const p of allow) if ((p[0] === e1 && p[1] === e2) || (p[0] === e2 && p[1] === e1)) return true;
    return false;
  };
  for (let i = 0; i < atoms.length; i++)
    for (let j = i + 1; j < atoms.length; j++)
      if (xtDist(atoms[i], atoms[j]) <= max && okPair(atoms[i].el, atoms[j].el)) bonds.push([i, j, 1]);
  return bonds;
}

// 超胞外框的 8 个角（用于画晶胞线框）
function xtBox(vecs, rep) {
  const c = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++)
    c.push([
      i * rep[0] * vecs[0][0] + j * rep[1] * vecs[1][0] + k * rep[2] * vecs[2][0],
      i * rep[0] * vecs[0][1] + j * rep[1] * vecs[1][1] + k * rep[2] * vecs[2][1],
      i * rep[0] * vecs[0][2] + j * rep[1] * vecs[1][2] + k * rep[2] * vecs[2][2]
    ]);
  return c;
}
// 角点编号 i*4+j*2+k，汉明距离 1 的点对即 12 条棱
const XT_BOX_EDGES = [[0,1],[0,2],[0,4],[1,3],[1,5],[2,3],[2,6],[3,7],[4,5],[4,6],[5,7],[6,7]];

// 旋转矩阵（行主序 3x3）
function xtRot(rnd) {
  const a = rnd() * 6.2832, b = rnd() * 6.2832, c = rnd() * 6.2832;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  return [
    cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa,
    sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa,
    -sb, cb * sa, cb * ca
  ];
}
function xtRotApply(m, v) {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
  ];
}

/* ---------------- 常见晶格基元 ---------------- */
const XT_FCC4 = [[0,0,0],[0,0.5,0.5],[0.5,0,0.5],[0.5,0.5,0]];
const XT_TETRA8 = [[0.25,0.25,0.25],[0.25,0.25,0.75],[0.25,0.75,0.25],[0.25,0.75,0.75],
                   [0.75,0.25,0.25],[0.75,0.25,0.75],[0.75,0.75,0.25],[0.75,0.75,0.75]];
const XT_TETRA4 = [[0.25,0.25,0.25],[0.25,0.75,0.75],[0.75,0.25,0.75],[0.75,0.75,0.25]];

// 六方基矢
function xtHexVecs(a, c) { return [[a,0,0],[-a/2, a*0.8660254, 0],[0,0,c]]; }

/* ---------------- 原子基团（含氧酸根等） ---------------- */
const XT_DIRS = {
  tetra: [[0.5774,0.5774,0.5774],[0.5774,-0.5774,-0.5774],[-0.5774,0.5774,-0.5774],[-0.5774,-0.5774,0.5774]],
  tri:   [[1,0,0],[-0.5,0.8660,0],[-0.5,-0.8660,0]],
  pyr:   [[0.8165,0,-0.5774],[-0.4082,0.7071,-0.5774],[-0.4082,-0.7071,-0.5774]],
  lin:   [[0,0,1]]
};
const XT_GROUP = {
  SO4:  {c:'S',  out:['O','O','O','O'], geo:'tetra', d:1.49},
  PO4:  {c:'P',  out:['O','O','O','O'], geo:'tetra', d:1.54},
  SiO4: {c:'Si', out:['O','O','O','O'], geo:'tetra', d:1.62},
  MnO4: {c:'Mn', out:['O','O','O','O'], geo:'tetra', d:1.63},
  CrO4: {c:'Cr', out:['O','O','O','O'], geo:'tetra', d:1.66},
  NH4:  {c:'N',  out:['H','H','H','H'], geo:'tetra', d:1.03},
  CO3:  {c:'C',  out:['O','O','O'], geo:'tri', d:1.28},
  NO3:  {c:'N',  out:['O','O','O'], geo:'tri', d:1.24},
  NO2:  {c:'N',  out:['O','O'], geo:'tri', d:1.24},
  ClO3: {c:'Cl', out:['O','O','O'], geo:'pyr', d:1.49},
  ClO:  {c:'Cl', out:['O'], geo:'lin', d:1.69},
  OH:   {c:'O',  out:['H'], geo:'lin', d:0.96},
  CN:   {c:'C',  out:['N'], geo:'lin', d:1.17},
  C2:   {c:'C',  out:['C'], geo:'lin', d:1.20},
  O2:   {c:'O',  out:['O'], geo:'lin', d:1.49},
  HCO3: {c:'C',  out:['O','O','O'], geo:'tri', d:1.28, h:1},
  HPO4: {c:'P',  out:['O','O','O','O'], geo:'tetra', d:1.54, h:1},
  H2PO4:{c:'P',  out:['O','O','O','O'], geo:'tetra', d:1.54, h:2}
};

// 在 (cx,cy,cz) 放一个基团，返回中心原子索引
function xtPlaceGroup(atoms, bonds, gname, p, rnd, noRot) {
  const g = XT_GROUP[gname];
  if (!g) return atoms.push({ el: 'O', x: p[0], y: p[1], z: p[2] }) - 1;
  const R = noRot ? [1,0,0,0,1,0,0,0,1] : xtRot(rnd);
  const ci = atoms.push({ el: g.c, x: p[0], y: p[1], z: p[2] }) - 1;
  const outs = [];
  for (let k = 0; k < g.out.length; k++) {
    const v = xtRotApply(R, XT_DIRS[g.geo][Math.min(k, XT_DIRS[g.geo].length - 1)]);
    const j = atoms.push({ el: g.out[k], x: p[0] + v[0] * g.d, y: p[1] + v[1] * g.d, z: p[2] + v[2] * g.d }) - 1;
    bonds.push([ci, j, 1]);
    outs.push(j);
  }
  // 酸式根的氢：接在端氧外侧
  if (g.h) {
    for (let k = 0; k < g.h && k < outs.length; k++) {
      const o = atoms[outs[k]];
      const dx = o.x - p[0], dy = o.y - p[1], dz = o.z - p[2];
      const L = Math.hypot(dx, dy, dz) || 1;
      const j = atoms.push({ el: 'H', x: o.x + dx / L * 0.96, y: o.y + dy / L * 0.96, z: o.z + dz / L * 0.96 }) - 1;
      bonds.push([outs[k], j, 1]);
    }
  }
  return ci;
}

// 冰的 O 位置与 4 配位邻居关系（手工建键，避免有限超胞截断导致缺键）
function xtIceBonds(atoms, rep) {
  const nb = 4, R0 = rep[0], R1 = rep[1], R2 = rep[2];
  const idx = (i, j, k, b) => {
    if (i < 0 || j < 0 || k < 0 || i >= R0 || j >= R1 || k >= R2) return -1;
    return i * (R1 * R2 * nb) + j * (R2 * nb) + k * nb + b;
  };
  const bonds = [];
  for (let i = 0; i < R0; i++) for (let j = 0; j < R1; j++) for (let k = 0; k < R2; k++) {
    const A = idx(i, j, k, 0), B = idx(i, j, k, 1), C = idx(i, j, k, 2), D = idx(i, j, k, 3);
    if (A >= 0 && B >= 0) bonds.push([A, B]);
    if (C >= 0 && D >= 0) bonds.push([C, D]);
    const d1 = idx(i, j, k - 1, 3), d2 = idx(i, j + 1, k - 1, 3), d3 = idx(i - 1, j, k - 1, 3);
    if (A >= 0) { if (d1 >= 0) bonds.push([A, d1]); if (d2 >= 0) bonds.push([A, d2]); if (d3 >= 0) bonds.push([A, d3]); }
    const c1 = idx(i, j, k, 2), c2 = idx(i, j + 1, k, 2), c3 = idx(i - 1, j, k, 2);
    if (B >= 0) { if (c1 >= 0) bonds.push([B, c1]); if (c2 >= 0) bonds.push([B, c2]); if (c3 >= 0) bonds.push([B, c3]); }
  }
  return bonds;
}

/* ---------------- 结构生成器 ---------------- */
const XT_GEN = {

  // 金刚石型共价网络（C / Si / Ge）
  diamond(c) {
    const a = c.a || 3.567, el = c.el || 'C';
    const basis = XT_FCC4.concat(XT_TETRA4).map(f => ({ el: el, f: f }));
    const atoms = xtLattice(basis, [[a,0,0],[0,a,0],[0,0,a]], [2,2,2]);
    return { atoms: atoms, bonds: xtBond(atoms, a * 0.433 * 1.06, [[el, el]]),
             box: xtBox([[a,0,0],[0,a,0],[0,0,a]], [2,2,2]) };
  },

  // 石墨 / 石墨烯：蜂巢六角层，AB 堆叠
  graphite() {
    const a = 2.46, d = 1.42, h = 3.35;
    const vecs = [[a,0,0],[a/2, a*0.8660254, 0],[0,0,2*h]];
    const basis = [
      { el:'C', f:[0,0,0] }, { el:'C', f:[0, d/a, 0] },
      { el:'C', f:[0, d/a, 0.5] }, { el:'C', f:[0, 2*d/a, 0.5] }
    ];
    const atoms = xtLattice(basis, vecs, [4,3,1]);
    return { atoms: atoms, bonds: xtBond(atoms, 1.55, [['C','C']]), box: xtBox(vecs, [4,3,1]) };
  },

  // 石英 / 二氧化硅：硅在金刚石位，氧在 Si–Si 中点（方石英示意）
  quartz(c) {
    const a = c.a || 7.16;
    const basis = XT_FCC4.concat(XT_TETRA4).map(f => ({ el: 'Si', f: f }));
    const rep = [2,2,1];
    const si = xtLattice(basis, [[a,0,0],[0,a,0],[0,0,a]], rep);
    const maxD = a * 0.433 * 1.06;
    const pairs = [];
    for (let i = 0; i < si.length; i++)
      for (let j = i + 1; j < si.length; j++)
        if (xtDist(si[i], si[j]) <= maxD) pairs.push([i, j]);
    const atoms = si.slice();
    const bonds = [];
    for (const pr of pairs) {
      const A = si[pr[0]], B = si[pr[1]];
      const oi = atoms.push({ el:'O', x:(A.x+B.x)/2, y:(A.y+B.y)/2, z:(A.z+B.z)/2 }) - 1;
      bonds.push([pr[0], oi, 1]);
      bonds.push([oi, pr[1], 1]);
    }
    return { atoms: atoms, bonds: bonds, box: xtBox([[a,0,0],[0,a,0],[0,0,a]], rep) };
  },

  // 岩盐型（NaCl / MgO / CaO / CoO / KCl / KI…）
  nacl(c) {
    const a = c.a || 5.64, A = c.A || 'Na', B = c.B || 'Cl';
    const basis = XT_FCC4.map(f => ({ el: A, f: f }))
      .concat([[0.5,0,0],[0,0.5,0],[0,0,0.5],[0.5,0.5,0.5]].map(f => ({ el: B, f: f })));
    const vecs = [[a,0,0],[0,a,0],[0,0,a]], rep = [2,2,2];
    const atoms = xtLattice(basis, vecs, rep);
    return { atoms: atoms, bonds: xtBond(atoms, a * 0.5 * 1.06, [[A, B]]), box: xtBox(vecs, rep) };
  },

  // CsCl 型（8:8 配位）
  cscl(c) {
    const a = c.a || 4.12, A = c.A || 'Cs', B = c.B || 'Cl';
    const basis = [{ el: A, f: [0,0,0] }, { el: B, f: [0.5,0.5,0.5] }];
    const vecs = [[a,0,0],[0,a,0],[0,0,a]], rep = [3,3,3];
    const atoms = xtLattice(basis, vecs, rep);
    return { atoms: atoms, bonds: xtBond(atoms, a * 0.866 * 1.06, [[A, B]]), box: xtBox(vecs, rep) };
  },

  // 萤石型 CaF2（阳离子 fcc，阴离子填全部四面体空隙）
  fluorite(c) {
    const a = c.a || 5.46, A = c.A || 'Ca', B = c.B || 'F';
    const basis = XT_FCC4.map(f => ({ el: A, f: f })).concat(XT_TETRA8.map(f => ({ el: B, f: f })));
    const vecs = [[a,0,0],[0,a,0],[0,0,a]], rep = [2,2,1];
    const atoms = xtLattice(basis, vecs, rep);
    return { atoms: atoms, bonds: xtBond(atoms, a * 0.433 * 1.06, [[A, B]]), box: xtBox(vecs, rep) };
  },

  // 闪锌矿型（ZnS）：类金刚石，两种元素各占一套四面体格
  zincblende(c) {
    const a = c.a || 5.41, A = c.A || 'Zn', B = c.B || 'S';
    const basis = XT_FCC4.map(f => ({ el: A, f: f })).concat(XT_TETRA4.map(f => ({ el: B, f: f })));
    const vecs = [[a,0,0],[0,a,0],[0,0,a]], rep = [2,2,2];
    const atoms = xtLattice(basis, vecs, rep);
    return { atoms: atoms, bonds: xtBond(atoms, a * 0.433 * 1.06, [[A, B]]), box: xtBox(vecs, rep) };
  },

  // 纤锌矿型（六方 ZnS / ZnO）
  wurtzite(c) {
    const a = c.a || 3.25, cc = c.c || 5.21, A = c.A || 'Zn', B = c.B || 'O', u = 0.382, d = c.d || 2.0;
    const basis = [
      { el: A, f: [1/3, 2/3, 0] }, { el: A, f: [2/3, 1/3, 0.5] },
      { el: B, f: [1/3, 2/3, u] }, { el: B, f: [2/3, 1/3, 0.5 + u] }
    ];
    const vecs = xtHexVecs(a, cc), rep = [2,2,2];
    const atoms = xtLattice(basis, vecs, rep);
    return { atoms: atoms, bonds: xtBond(atoms, d * 1.1, [[A, B]]), box: xtBox(vecs, rep) };
  },

  // 金红石型（TiO2 / MnO2 / CaCl2 型）
  rutile(c) {
    const a = c.a || 4.59, cc = c.c || 2.96, M = c.M || 'Ti', X = c.X || 'O', u = 0.305, d = c.d || 2.0;
    const basis = [
      { el: M, f: [0,0,0] }, { el: M, f: [0.5,0.5,0.5] },
      { el: X, f: [u,u,0] }, { el: X, f: [-u,-u,0] },
      { el: X, f: [0.5+u, 0.5-u, 0.5] }, { el: X, f: [0.5-u, 0.5+u, 0.5] }
    ];
    const vecs = [[a,0,0],[0,a,0],[0,0,cc]], rep = [2,2,2];
    const atoms = xtLattice(basis, vecs, rep);
    return { atoms: atoms, bonds: xtBond(atoms, d * 1.12, [[M, X]]), box: xtBox(vecs, rep) };
  },

  // 刚玉型（Al2O3 / Fe2O3 / Cr2O3）：氧近似六方密堆，金属占 2/3 八面体空隙
  corundum(c) {
    const a = c.a || 4.76, cc = c.c || 12.99, M = c.M || 'Al', d = c.d || 2.0;
    const vecs = xtHexVecs(a, cc), rep = [3,2,1];
    const O = xtLattice([{ el:'O', f:[1/3,2/3,0.25] }, { el:'O', f:[2/3,1/3,0.75] }], vecs, rep);
    const Mcand = xtLattice([{ el: M, f:[0,0,0.25] }, { el: M, f:[0,0,0.75] }], vecs, rep);
    const keep = [];
    for (let i = 0; i < Mcand.length; i++) if (i % 3 !== 0) keep.push(Mcand[i]);
    const atoms = O.concat(keep);
    return { atoms: atoms, bonds: xtBond(atoms, d * 1.12, [[M,'O']]), box: xtBox(vecs, rep) };
  },

  // 六方冰 Ih：氧构成四面体骨架，氢沿 O–O 键无序分布（氢键网）
  ice() {
    const a = 4.52, cc = 7.36;
    const basis = [
      { el:'O', f:[1/3, 2/3, 0] }, { el:'O', f:[1/3, 2/3, 3/8] },
      { el:'O', f:[2/3, 1/3, 1/2] }, { el:'O', f:[2/3, 1/3, 7/8] }
    ];
    const vecs = xtHexVecs(a, cc), rep = [2, 2, 2];
    const O = xtLattice(basis, vecs, rep);
    const atoms = O.slice();
    const bonds = [];
    const rnd = xtRand('ice');
    for (const [i, j] of xtIceBonds(atoms, rep)) {
      const A = atoms[i], B = atoms[j];
      const near = rnd() < 0.5 ? i : j, far = near === i ? j : i;
      const P = atoms[near], Q = atoms[far];
      const hi = atoms.push({ el:'H',
        x: P.x + (Q.x - P.x) * 0.36,
        y: P.y + (Q.y - P.y) * 0.36,
        z: P.z + (Q.z - P.z) * 0.36 }) - 1;
      bonds.push([near, hi, 1]);
      bonds.push([hi, far, 1, 'dash']);
    }
    return { atoms: atoms, bonds: bonds, box: xtBox(vecs, rep), motion: 0 };
  },

  // 方解石型（CaCO3）：Ca 与平面三角形 CO3 交替排列
  calcite(c) {
    const a = c.a || 5.0;
    const rnd = xtRand('calcite');
    const atoms = [], bonds = [];
    const caSites = xtLattice(XT_FCC4.map(f => ({ el:'Ca', f:f })), [[a,0,0],[0,a,0],[0,0,a]], [2,1,1]);
    const co3Sites = xtLattice([[0.5,0,0],[0,0.5,0],[0,0,0.5],[0.5,0.5,0.5]].map(f => ({ el:'C', f:f })),
                                [[a,0,0],[0,a,0],[0,0,a]], [2,1,1]);
    for (const s of caSites) atoms.push({ el:'Ca', x:s.x, y:s.y, z:s.z });
    for (const s of co3Sites) xtPlaceGroup(atoms, bonds, 'CO3', [s.x, s.y, s.z], rnd, false);
    return { atoms: atoms, bonds: bonds, box: xtBox([[a,0,0],[0,a,0],[0,0,a]], [2,1,1]) };
  },

  // 链状硅酸盐（水玻璃 / 辉石式单链）
  silicate() {
    const atoms = [], bonds = [];
    const d = 1.62, pitch = 3.2;
    for (let ch = 0; ch < 2; ch++) {
      const ox = ch * 7.0;
      for (let s = 0; s < 6; s++) {
        const z0 = s * pitch;
        const si = atoms.push({ el:'Si', x: ox, y: 0, z: z0 }) - 1;
        const br1 = atoms.push({ el:'O', x: ox, y: 0, z: z0 + d }) - 1;
        const br2 = atoms.push({ el:'O', x: ox, y: 0, z: z0 - d }) - 1;
        const nb1 = atoms.push({ el:'O', x: ox + 1.5, y: 0.6, z: z0 - 0.54 }) - 1;
        const nb2 = atoms.push({ el:'O', x: ox - 1.5, y: -0.6, z: z0 + 0.54 }) - 1;
        bonds.push([si, br1, 1], [si, br2, 1], [si, nb1, 1], [si, nb2, 1]);
      }
      // 链间钠离子
      for (let s = 0; s < 5; s++) atoms.push({ el:'Na', x: ox + 3.5, y: 2.4, z: s * pitch + pitch / 2 });
    }
    return { atoms: atoms, bonds: bonds, box: null, motion: 0 };
  },

  // 层状硅酸盐（膨润土 / 黏土，2:1 型：两层硅氧四面体夹一层铝氧八面体）
  clay() {
    const atoms = [], bonds = [];
    const a = 5.2, hx = xtHexVecs(a, 0);
    const sheet = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++)
      for (const f of [[0,0],[1/3,2/3]]) {
        sheet.push([
          (f[0] + i) * hx[0][0] + (f[1] + j) * hx[1][0],
          (f[0] + i) * hx[0][1] + (f[1] + j) * hx[1][1], 0
        ]);
      }
    // 上下两片硅氧四面体网
    [1, -1].forEach(sgn => {
      const zTop = sgn * 2.2;
      const siIdx = [];
      for (const p of sheet) {
        const i = atoms.push({ el:'Si', x:p[0], y:p[1], z: zTop }) - 1;
        siIdx.push(i);
        const o1 = atoms.push({ el:'O', x:p[0] + sgn * 0.9, y:p[1] + 0.5, z: zTop + sgn * 1.3 }) - 1;
        const o2 = atoms.push({ el:'O', x:p[0] - sgn * 0.9, y:p[1] - 0.5, z: zTop + sgn * 1.3 }) - 1;
        const o3 = atoms.push({ el:'O', x:p[0], y:p[1], z: zTop - sgn * 1.5 }) - 1;
        bonds.push([i, o1, 1], [i, o2, 1], [i, o3, 1]);
      }
      // 桥氧（片内 Si–O–Si）
      for (let i = 0; i < siIdx.length; i++)
        for (let j = i + 1; j < siIdx.length; j++) {
          const A = atoms[siIdx[i]], B = atoms[siIdx[j]];
          if (Math.hypot(A.x - B.x, A.y - B.y) < 3.2) {
            const oi = atoms.push({ el:'O', x:(A.x+B.x)/2, y:(A.y+B.y)/2, z: zTop }) - 1;
            bonds.push([siIdx[i], oi, 1], [oi, siIdx[j], 1]);
          }
        }
    });
    // 中间八面体层（Al）
    for (const p of sheet) atoms.push({ el:'Al', x: p[0] + 0.9, y: p[1] + 0.5, z: 0 });
    return { atoms: atoms, bonds: bonds, box: null };
  },

  // 层状离子晶体（CdCl2 / CdI2 型：MgCl2、FeCl3 示意）
  ionicLayer(c) {
    const a = c.a || 3.6, M = c.M || 'Mg', X = c.X || 'Cl', d = c.d || 2.5;
    const atoms = [], bonds = [];
    const mIdx = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = i * a + j * a / 2, y = j * a * 0.8660254;
      mIdx.push(atoms.push({ el: M, x: x, y: y, z: 0 }) - 1);
    }
    [1, -1].forEach(sgn => {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const x = i * a + j * a / 2 + a / 2, y = j * a * 0.8660254 + a * 0.2887;
        atoms.push({ el: X, x: x, y: y, z: sgn * 1.5 });
      }
    });
    const bs = xtBond(atoms, d * 1.1, [[M, X]]);
    return { atoms: atoms, bonds: bs, box: null };
  },

  // 无定形网络（玻璃 / 硅胶）：规则网络加随机扭曲
  amorphous(c) {
    const base = XT_GEN.quartz({ a: 7.16 });
    const rnd = xtRand(c && c.seed || 'glass');
    for (const at of base.atoms) {
      at.x += (rnd() - 0.5) * 1.1;
      at.y += (rnd() - 0.5) * 1.1;
      at.z += (rnd() - 0.5) * 1.1;
    }
    base.box = null;
    return base;
  },

  // 高分子链：若干条链平行排列（结晶区）+ 一条卷曲链（无定形区）
  polymer(c) {
    const sideEl = (c && c.side) || 'H', sideD = (c && c.sideD) || 1.09;
    const every = (c && c.every) || 1;
    const atomList = [], bonds = [];
    const nC = 8, pitch = 1.26, amp = 0.44;
    for (let ch = 0; ch < 3; ch++) {
      const oy = (ch - 1) * 4.6;
      const curly = (ch === 2);
      const cIdx = [];
      for (let i = 0; i < nC; i++) {
        const z = (i - (nC - 1) / 2) * pitch;
        const x = (i % 2 === 0 ? amp : -amp) + (curly ? Math.sin(i * 0.9) * 0.9 : 0);
        const y = oy + (curly ? Math.cos(i * 0.9) * 0.6 : 0);
        cIdx.push(atomList.push({ el:'C', x:x, y:y, z:z }) - 1);
      }
      for (let i = 0; i < nC; i++) {
        const A = atomList[cIdx[i]];
        const prev = i > 0 ? atomList[cIdx[i-1]] : null;
        const next = i < nC - 1 ? atomList[cIdx[i+1]] : null;
        if (next) bonds.push([cIdx[i], cIdx[i+1], 1]);
        // 侧基方向：与两个 C–C 键夹角的外角平分线
        let sx = 0, sy = 0, sz = 0;
        if (prev) { const L = Math.hypot(A.x-prev.x, A.y-prev.y, A.z-prev.z); sx -= (A.x-prev.x)/L; sy -= (A.y-prev.y)/L; sz -= (A.z-prev.z)/L; }
        if (next) { const L = Math.hypot(next.x-A.x, next.y-A.y, next.z-A.z); sx -= (next.x-A.x)/L; sy -= (next.y-A.y)/L; sz -= (next.z-A.z)/L; }
        const L2 = Math.hypot(sx, sy, sz) || 1;
        sx /= L2; sy /= L2; sz /= L2;
        // 垂直方向（取与链轴 z 叉乘）
        let px = -sy, py = sx, pz = 0;
        const L3 = Math.hypot(px, py, pz) || 1;
        px /= L3; py /= L3;
        for (const sgn of [1, -1]) {
          const el = (every > 1 && i % every === 0) ? sideEl : 'H';
          const dd = (el === 'H') ? 1.09 : sideD;
          const j = atomList.push({ el: el,
            x: A.x + sx * 0.36 + px * sgn * (dd * 0.945),
            y: A.y + sy * 0.36 + py * sgn * (dd * 0.945),
            z: A.z + sz * 0.36 + pz * sgn * (dd * 0.945) }) - 1;
          bonds.push([cIdx[i], j, 1]);
        }
      }
    }
    return { atoms: atomList, bonds: bonds, box: null, motion: 0 };
  },

  // 多糖 / 生物大分子链：螺旋链（淀粉）或直链（纤维素）
  biopolymer(c) {
    const helix = !(c && c.straight);
    const atoms = [], bonds = [];
    const n = 10, r = 2.6, rise = 1.6, twist = helix ? 0.9 : 0.12;
    for (let ch = 0; ch < 2; ch++) {
      const ox = (ch - 0.5) * 8.0;
      const chain = [];
      for (let i = 0; i < n; i++) {
        const ang = i * twist;
        const el = (i % 3 === 2) ? 'O' : 'C';
        const idx = atoms.push({ el: el,
          x: ox + Math.cos(ang) * r,
          y: Math.sin(ang) * r,
          z: (i - n / 2) * rise }) - 1;
        chain.push(idx);
        // 侧基（羟基）
        const A = atoms[idx];
        const j = atoms.push({ el:'O', x: A.x * 1.25 + 0.4, y: A.y * 1.25, z: A.z }) - 1;
        bonds.push([idx, j, 1]);
        const k = atoms.push({ el:'H', x: atoms[j].x + 0.5, y: atoms[j].y + 0.5, z: A.z }) - 1;
        bonds.push([j, k, 1]);
      }
      for (let i = 0; i < n - 1; i++) bonds.push([chain[i], chain[i+1], 1]);
    }
    return { atoms: atoms, bonds: bonds, box: null, motion: 0 };
  },

  // 离子晶体（可带含氧酸根等原子团）
  ionPack(c) {
    const a = c.a || 5.0, catEl = c.catEl || 'Na', catG = c.cat || null;
    const anEl = c.anEl || 'Cl', anG = c.an || null;
    const style = c.style || 'nacl';
    const rnd = xtRand(c.seed || (String(catG || catEl) + String(anG || anEl) + style));
    let catSites, anSites, rep;
    if (style === 'cscl') { catSites = [[0,0,0]]; anSites = [[0.5,0.5,0.5]]; rep = [2,2,2]; }
    else if (style === 'fluorite') { catSites = XT_FCC4; anSites = XT_TETRA8; rep = [2,1,1]; }
    else if (style === 'antifluorite') { catSites = XT_TETRA8; anSites = XT_FCC4; rep = [2,1,1]; }
    else if (style === 'partial') { catSites = XT_FCC4; anSites = XT_TETRA8.filter((_, i) => i % 3 !== 0); rep = [2,1,1]; }
    else { catSites = XT_FCC4; anSites = [[0.5,0,0],[0,0.5,0],[0,0,0.5],[0.5,0.5,0.5]]; rep = [2,2,1]; }
    const vecs = [[a,0,0],[0,a,0],[0,0,a]];
    const catPos = xtLattice(catSites.map(f => ({ el: catEl, f: f })), vecs, rep);
    const anPos = xtLattice(anSites.map(f => ({ el: anEl, f: f })), vecs, rep);
    const atoms = [], bonds = [], catRec = [], anRec = [];
    for (const p of catPos) {
      const st = atoms.length;
      const ci = catG ? xtPlaceGroup(atoms, bonds, catG, [p.x, p.y, p.z], rnd, false)
                      : atoms.push({ el: catEl, x: p.x, y: p.y, z: p.z }) - 1;
      catRec.push({ c: ci, from: st, to: atoms.length });
    }
    for (const p of anPos) {
      const st = atoms.length;
      const ci = anG ? xtPlaceGroup(atoms, bonds, anG, [p.x, p.y, p.z], rnd, !!c.fixRot)
                     : atoms.push({ el: anEl, x: p.x, y: p.y, z: p.z }) - 1;
      anRec.push({ c: ci, from: st, to: atoms.length });
    }
    // 离子键：每个阳离子连上最近的若干个阴离子（连到原子团里靠得最近的那个原子）
    const cutoff = a * (style === 'cscl' ? 0.95 : 0.58);
    const maxPer = (style === 'cscl') ? 8 : 6;
    for (const ct of catRec) {
      const cand = [];
      for (const an of anRec) {
        const d = xtDist(atoms[ct.c], atoms[an.c]);
        if (d <= cutoff) cand.push({ an: an, d: d });
      }
      cand.sort((x, y) => x.d - y.d);
      for (let k = 0; k < Math.min(maxPer, cand.length); k++) {
        const an = cand[k].an;
        let bj = an.c, bd = 1e9;
        for (let j = an.from; j < an.to; j++) {
          const d = xtDist(atoms[ct.c], atoms[j]);
          if (d < bd) { bd = d; bj = j; }
        }
        let bi = ct.c, bd2 = 1e9;
        for (let i = ct.from; i < ct.to; i++) {
          const d = xtDist(atoms[i], atoms[bj]);
          if (d < bd2) { bd2 = d; bi = i; }
        }
        bonds.push([bi, bj, 1]);
      }
    }
    return { atoms: atoms, bonds: bonds, box: xtBox(vecs, rep) };
  },

  // 分子堆积：把单个分子复制多份，按固态 / 液态 / 气态摆放
  pack(c) {
    const mol = c.mol, mode = c.mode || 'solid', rnd = xtRand(mol.name + mode);
    // 分子几何：居中 + 归一化
    let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9, mnz = 1e9, mxz = -1e9;
    mol.atoms.forEach(a => {
      if (a.x < mnx) mnx = a.x; if (a.x > mxx) mxx = a.x;
      if (a.y < mny) mny = a.y; if (a.y > mxy) mxy = a.y;
      if (a.z < mnz) mnz = a.z; if (a.z > mxz) mxz = a.z;
    });
    const cx = (mnx + mxx) / 2, cy = (mny + mxy) / 2, cz = (mnz + mxz) / 2;
    const span = Math.max(mxx - mnx, mxy - mny, mxz - mnz, 0.3);
    const na = mol.atoms.length;
    const size = 2.0 + 0.30 * na;                       // 分子"直径"估算（Å）
    const s = size / span;                              // 缩放系数
    const geo = mol.atoms.map(a => ({ el: a.el, x: (a.x - cx) * s, y: (a.y - cy) * s, z: (a.z - cz) * s }));

    let n = Math.max(2, Math.min(9, Math.round(90 / Math.max(1, na))));
    if (mode === 'gas') n = Math.min(n, 8);
    if (mode === 'liquid') n = Math.min(n, 10);

    const centers = [];
    if (mode === 'solid') {
      // 规则阵列（分子晶体）
      const g = Math.ceil(Math.pow(n, 1/3));
      const step = size * 1.45;
      let cnt = 0;
      for (let i = 0; i < g && cnt < n; i++) for (let j = 0; j < g && cnt < n; j++) for (let k = 0; k < g && cnt < n; k++) {
        centers.push([(i - (g-1)/2) * step, (j - (g-1)/2) * step, (k - (g-1)/2) * step]);
        cnt++;
      }
    } else {
      // 随机堆积：拒绝采样保证最小间距
      const gap = (mode === 'gas') ? 3.0 : 1.18;
      const minD = size * gap;
      const R = (mode === 'gas') ? size * 5.2 : size * 2.6;
      let guard = 0;
      while (centers.length < n && guard < 4000) {
        guard++;
        const p = [(rnd() - 0.5) * 2 * R, (rnd() - 0.5) * 2 * R, (rnd() - 0.5) * 2 * R];
        let ok = true;
        for (const q of centers) if (Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]) < minD) { ok = false; break; }
        if (ok) centers.push(p);
      }
    }

    const atoms = [], bonds = [], copies = [];
    for (const ct of centers) {
      const R = xtRot(rnd);
      const base = atoms.length;
      for (const g of geo) {
        const v = xtRotApply(R, [g.x, g.y, g.z]);
        atoms.push({ el: g.el, x: ct[0] + v[0], y: ct[1] + v[1], z: ct[2] + v[2] });
      }
      for (const b of (mol.bonds || [])) bonds.push([base + b[0], base + b[1], b[2] || 1]);
      copies.push({ from: base, to: atoms.length, c: ct });
    }

    // 液态：相邻分子之间补几条氢键（虚线）
    if (mode === 'liquid') {
      const hasH = mol.atoms.some(a => a.el === 'H');
      const hasAcceptor = mol.atoms.some(a => a.el === 'O' || a.el === 'N' || a.el === 'F');
      if (hasH && hasAcceptor) {
        for (let i = 0; i < copies.length; i++)
          for (let j = i + 1; j < copies.length; j++) {
            const A = copies[i], B = copies[j];
            if (Math.hypot(A.c[0]-B.c[0], A.c[1]-B.c[1], A.c[2]-B.c[2]) > size * 2.0) continue;
            let bi = -1, bj = -1, best = 1e9;
            for (let p = A.from; p < A.to; p++) if (atoms[p].el === 'H')
              for (let q = B.from; q < B.to; q++) {
                if (atoms[q].el !== 'O' && atoms[q].el !== 'N' && atoms[q].el !== 'F') continue;
                const d = xtDist(atoms[p], atoms[q]);
                if (d < best) { best = d; bi = p; bj = q; }
              }
            if (bi >= 0 && best < size * 1.5) bonds.push([bi, bj, 1, 'dash']);
          }
      }
    }

    const motion = mode === 'gas' ? 0.055 : (mode === 'liquid' ? 0.028 : 0); // 固体不抖：防深度穿越闪烁
    return { atoms: atoms, bonds: bonds, box: null, motion: motion };
  }
};

/* ---------------- 结构说明（双语） ---------------- */
const XT_INFO = {
  diamond: { zh:'金刚石型共价网络', en:'Diamond covalent network',
    zh2:'每个原子以 sp³ 杂化与周围 4 个原子相连，键角 109.5°，向三维空间无限延伸。整块晶体其实是一个"巨型分子"，没有独立的小分子——这就是它极硬、熔点极高、不导电的原因（所有价电子都被锁死在共价键里）。',
    en2:'Every atom is sp³-bonded to four neighbours at 109.5°, extending endlessly in 3D. The whole crystal is one giant molecule — hence extreme hardness, a very high melting point, and no conductivity (all valence electrons are locked in bonds).' },
  graphite: { zh:'层状六角网（石墨型）', en:'Hexagonal layered network',
    zh2:'层内每个碳以 sp² 杂化与 3 个邻居连成蜂巢六角网，键长仅 1.42 Å（比金刚石还短）；层间距却有 3.35 Å，只靠微弱范德华力相连。所以石墨软、能当润滑剂和铅笔芯，而层内自由电子又让它能导电。',
    en2:'Within a layer each carbon is sp²-bonded to three neighbours in honeycomb sheets (1.42 Å, shorter than diamond); layers sit 3.35 Å apart held only by weak van der Waals forces. Soft and slippery, yet conductive along the layers.' },
  quartz: { zh:'硅氧四面体空间网', en:'Silica 3D network',
    zh2:'每个硅被 4 个氧包围成硅氧四面体（SiO₄），四面体共用顶角氧向三维延伸成巨大网络。化学式写成 SiO₂，是因为每个氧被两个硅共用。这正是石英、砂子、玻璃又硬又耐高温的根源。',
    en2:'Each Si sits in an SiO₄ tetrahedron; tetrahedra share corner oxygens into a 3D network. The formula is SiO₂ because every oxygen is shared by two silicons — the reason quartz, sand and glass are hard and heat-resistant.' },
  nacl: { zh:'离子晶格（岩盐型）', en:'Ionic lattice (rock salt)',
    zh2:'阳离子与阴离子交替排列成立方点阵，靠静电引力（离子键）结合。每个离子被 6 个异号离子包围；这里没有独立"分子"，化学式只表示最简个数比。这类晶体硬而脆、熔点高，熔融或溶于水后才导电。',
    en2:'Cations and anions alternate on a cubic lattice held by electrostatic attraction; each ion is surrounded by six opposite charges. There are no discrete molecules — the formula is only the simplest ratio. Hard, brittle, high-melting, conducting only when molten or dissolved.' },
  cscl: { zh:'离子晶格（CsCl 型，8:8 配位）', en:'Ionic lattice (CsCl type, 8:8)',
    zh2:'一种离子在立方体顶点，另一种坐在立方体中心，每个离子被 8 个异号离子包围。配位数比岩盐型更高，结构更"紧凑"，常见于半径较大的阳离子。',
    en2:'One ion sits at the cube corners and the other at the cube centre, so each ion has eight counter-ions. A higher coordination number than rock salt, typical when the cation is large.' },
  fluorite: { zh:'萤石型离子晶格', en:'Fluorite lattice',
    zh2:'阳离子排成面心立方，阴离子填满全部 8 个四面体空隙，配位比为 4:8。萤石（CaF₂）就是典型，铀燃料 UO₂、ZrO₂ 也用这种结构。',
    en2:'Cations form a face-centred cube while anions fill all eight tetrahedral holes (4:8 coordination). Typical of fluorite CaF₂, and also of UO₂ and ZrO₂.' },
  antifluorite: { zh:'反萤石型离子晶格', en:'Anti-fluorite lattice',
    zh2:'把萤石结构里阴阳离子位置对调：阴离子排成面心立方，阳离子填满四面体空隙，配位比 8:4。常见于 Na₂O、Na₂S 这类"两个碱金属配一个阴离子"的化合物。',
    en2:'The fluorite arrangement with charges swapped: anions form the fcc lattice and cations fill tetrahedral holes (8:4). Typical of Na₂O, Na₂S and similar alkali-metal compounds.' },
  zincblende: { zh:'闪锌矿型共价网络', en:'Zinc-blende network',
    zh2:'两套原子各自占据金刚石结构的一半格点，每个原子被 4 个异种原子四面体包围。闪锌矿（ZnS）、砷化镓 GaAs、碳化硅 SiC 都属于这类——芯片里很多半导体材料都是这个结构。',
    en2:'Two species each occupy half the diamond sites; every atom is tetrahedrally surrounded by four of the other kind. Found in ZnS, GaAs and SiC — the workhorse structure of semiconductors.' },
  wurtzite: { zh:'纤锌矿型（六方）网络', en:'Wurtzite (hexagonal) network',
    zh2:'闪锌矿的六方"兄弟"：同样是四面体配位，但堆垛顺序不同，晶胞是六方的。氧化锌 ZnO、硫化锌 ZnS 都有这种结构，压电性和发光特性都来自这种不对称的排列。',
    en2:'The hexagonal sibling of zinc blende: same tetrahedral coordination, different stacking, hexagonal cell. ZnO and ZnS adopt it; its asymmetry gives piezoelectric and luminescent behaviour.' },
  rutile: { zh:'金红石型网络', en:'Rutile network',
    zh2:'每个金属原子被 6 个氧围成八面体，八面体共边连成链、链再共享顶点搭成三维骨架。二氧化钛（钛白粉）、二氧化锰、氟化镁都是这个结构。',
    en2:'Each metal sits in an octahedron of six anions; octahedra share edges into chains that further link into a 3D framework. Typical of TiO₂, MnO₂ and MgF₂.' },
  corundum: { zh:'刚玉型离子晶格', en:'Corundum lattice',
    zh2:'氧离子近似六方密堆，金属离子占据其中 2/3 的八面体空隙。刚玉（Al₂O₃）、赤铁矿（Fe₂O₃）、铬绿（Cr₂O₃）都是这个结构，硬度仅次于金刚石一档。',
    en2:'Oxide ions form a near-hexagonal close packing with metal ions in two-thirds of the octahedral holes. Corundum Al₂O₃, hematite Fe₂O₃ and Cr₂O₃ adopt it — hardness just below diamond.' },
  ice: { zh:'冰的氢键网络（六方）', en:'Hexagonal ice hydrogen-bond network',
    zh2:'每个水分子用 2 个氢"给出"、2 个孤对电子"接受"氢键，和 4 个邻居连成四面体骨架。这个网络很"空"，所以冰比水轻、能浮在水面——地球上少有的"固态浮在液态上"的物质。',
    en2:'Each water molecule donates two hydrogens and accepts two, bonding tetrahedrally to four neighbours. The network is open and full of empty space, so ice is lighter than water and floats — a rare solid that floats on its own liquid.' },
  calcite: { zh:'方解石型（Ca²⁺ + CO₃²⁻）', en:'Calcite lattice',
    zh2:'钙离子与平面三角形的碳酸根交替排布，所有 CO₃ 三角面彼此平行。石灰石、大理石、贝壳、鸡蛋壳都是它；三方对称让它有漂亮的双折射——透过方解石看字会看到重影。',
    en2:'Calcium ions alternate with flat triangular carbonate groups, all CO₃ planes parallel. Limestone, marble, shells and eggshells are made of it; its trigonal symmetry gives strong double refraction.' },
  silicate: { zh:'链状硅氧骨干', en:'Silicate chain',
    zh2:'硅氧四面体通过共用两个顶角氧连成无限长链（辉石式单链），链与链之间靠金属阳离子（Na⁺、Ca²⁺）拉住。水玻璃、石棉、辉石都属于链状硅酸盐。',
    en2:'Silica tetrahedra share two corners to form infinite chains, held together sideways by metal cations. Water glass, asbestos and pyroxenes are chain silicates.' },
  clay: { zh:'层状硅酸盐（2:1 型）', en:'Layered silicate (2:1)',
    zh2:'两片硅氧四面体网夹一片铝（镁）氧八面体层，组成"三明治"结构单元，单元之间靠微弱作用力叠合。膨润土、云母、蒙脱石都是这样——所以它们能吸水膨胀、能一层层剥开。',
    en2:'Two silica tetrahedral sheets sandwich an alumina octahedral sheet; these sandwiches stack with weak forces between them. Bentonite, mica and montmorillonite are built this way — which is why they swell with water and cleave into flakes.' },
  polymer: { zh:'高分子链排列', en:'Polymer chain packing',
    zh2:'成千上万个结构单元连成很长的链，链内是共价键（很强），链间只有范德华力（很弱）。排列整齐的部分叫结晶区，乱七八糟缠绕的部分叫无定形区——塑料的软硬、透明与否，就取决于这两部分的比例。',
    en2:'Thousands of repeat units form long chains: strong covalent bonds along a chain, weak van der Waals forces between chains. Ordered stretches are crystalline regions, tangled ones amorphous — the ratio sets how stiff or transparent the plastic is.' },
  biopolymer: { zh:'天然高分子长链', en:'Natural polymer chain',
    zh2:'葡萄糖单元一个个连成链：淀粉是螺旋状、易被消化；纤维素是笔直的链，靠氢键捆成束，成了植物细胞壁的"钢筋"，也是植物纤维坚韧的来源。',
    en2:'Glucose units linked into chains: starch coils into a helix and is digestible; cellulose stays straight and hydrogen-bonds into bundles — the reinforcing bar of plant cell walls.' },
  gas: { zh:'气态：分子自由飞散', en:'Gas: free molecules',
    zh2:'常温常压下，分子间距约为分子自身尺寸的十倍，彼此几乎无作用力，各自沿直线乱飞、不停碰撞。所以气体没有固定形状和体积，能被压缩，会充满任何容器。',
    en2:'Molecules sit about ten times their own size apart, barely attracting each other, flying in straight lines and colliding. So a gas has no fixed shape or volume: it is compressible and fills any container.' },
  liquid: { zh:'液态：密堆但无序', en:'Liquid: dense but disordered',
    zh2:'分子紧挨在一起（几乎不可压缩），却没有长程规律，位置随时在换，还能互相滑动——所以液体有固定体积、没有固定形状。虚线表示分子间不断断裂又重生的氢键。',
    en2:'Molecules are packed shoulder to shoulder (nearly incompressible) with no long-range order; they slide past each other constantly. Hence a fixed volume but no fixed shape. Dashed lines mark hydrogen bonds breaking and reforming.' },
  solid: { zh:'分子晶体：整齐排列', en:'Molecular crystal',
    zh2:'分子本身保持完整（内部是共价键），分子之间靠较弱的范德华力或氢键按规律堆成晶体。所以分子晶体一般熔点低、硬度小，比如冰、干冰、蔗糖、碘。',
    en2:'Molecules stay intact internally (covalent) and pack regularly via weaker van der Waals forces or hydrogen bonds. Hence molecular crystals are usually soft and low-melting: ice, dry ice, sugar, iodine.' },
  amorphous: { zh:'无定形网络（玻璃态）', en:'Amorphous network',
    zh2:'原子仍有固定的近邻连接（比如硅氧四面体），但排列歪歪扭扭、没有周期性。玻璃就是"被冻住的液体"：有固体的硬度，却没有晶体的规则外形和固定熔点。',
    en2:'Atoms keep well-defined local bonds but the arrangement is twisted and lacks periodicity. Glass is a frozen liquid: as rigid as a solid, yet without a crystal shape or a sharp melting point.' },
  ionicLayer: { zh:'层状离子晶体', en:'Layered ionic crystal',
    zh2:'阴离子密堆成层，阳离子夹在层间，层内是强离子键、层间只有较弱作用。典型如氯化镁、氯化铁这类"层型"结构，容易沿层剥开。',
    en2:'Anions pack into sheets with cations sandwiched between: strong ionic bonding within a layer, weaker forces between layers. Typical of MgCl₂ and FeCl₃, and they cleave easily along the layers.' },
  ionic: { zh:'离子晶体（含原子团）', en:'Ionic crystal with polyatomic ions',
    zh2:'阳离子与"原子团阴离子"（如 SO₄²⁻、CO₃²⁻、NO₃⁻）交替排列。原子团内部是牢固的共价键，整体带负电；团与阳离子之间是离子键。所以加热时常常是原子团先分解，而不是整个晶格一起熔。',
    en2:'Cations alternate with polyatomic anions such as SO₄²⁻, CO₃²⁻ or NO₃⁻. Inside a group the bonds are strongly covalent, while the group as a whole is negatively charged and ionically bonded to the cations — which is why heating often breaks up the group before the lattice melts.' },
  fcc: { zh:'面心立方密堆（金属）', en:'Face-centred cubic packing',
    zh2:'金属原子按"ABCABC"层层堆叠，每个原子有 12 个最近的邻居，是空间利用率最高的堆法之一（74%）。铜、铝、金、银都是它——这也是金属能被锤成薄片、拉成细丝的原因：原子层之间可以滑动。',
    en2:'Metal atoms stack in an ABCABC sequence; each has 12 nearest neighbours and 74% of space is filled. Copper, aluminium, gold and silver adopt it — and sliding between close-packed layers is why metals can be hammered or drawn into wire.' }
};

/* ---------------- 物质 → 结构 映射 ---------------- */
const CRYSTAL_MAP = {};

function xtSet(names, cfg) {
  for (const n of names) CRYSTAL_MAP[n] = cfg;
}

// —— 共价网状 / 层状（矿物、单质）
CRYSTAL_MAP['金刚石(碳)'] = { g:'diamond', a:3.567, el:'C', info:'diamond' };
CRYSTAL_MAP['石墨(碳)']   = { g:'graphite', info:'graphite' };
CRYSTAL_MAP['石英(二氧化硅)'] = { g:'quartz', a:7.16, info:'quartz' };
CRYSTAL_MAP['硅酸']       = { g:'amorphous', seed:'silicic', info:'amorphous' };
CRYSTAL_MAP['水玻璃(硅酸钠)'] = { g:'silicate', info:'silicate' };
CRYSTAL_MAP['膨润土']     = { g:'clay', info:'clay' };

// —— 氧化物 / 硫化物
xtSet(['氧化钙(生石灰)'], { g:'nacl', a:4.81, A:'Ca', B:'O', info:'nacl' });
xtSet(['氧化镁'],         { g:'nacl', a:4.21, A:'Mg', B:'O', info:'nacl' });
xtSet(['氧化钴'],         { g:'nacl', a:4.26, A:'Co', B:'O', info:'nacl' });
xtSet(['氧化铜'],         { g:'nacl', a:4.20, A:'Cu', B:'O', info:'nacl' });
xtSet(['氧化锌'],         { g:'wurtzite', a:3.25, c:5.21, A:'Zn', B:'O', d:1.98, info:'wurtzite' });
xtSet(['硫化锌'],         { g:'zincblende', a:5.41, A:'Zn', B:'S', info:'zincblende' });
xtSet(['二氧化钛(钛白粉)'],{ g:'rutile', a:4.59, c:2.96, M:'Ti', X:'O', d:1.95, info:'rutile' });
xtSet(['二氧化锰'],       { g:'rutile', a:4.40, c:2.87, M:'Mn', X:'O', d:1.89, info:'rutile' });
// —— 刚玉型（氧化铝 / 氧化铁）
xtSet(['氧化铝(刚玉)'],   { g:'corundum', a:4.76, c:12.99, M:'Al', d:1.95, info:'corundum' });
xtSet(['氧化铁(铁锈)'],   { g:'corundum', a:5.04, c:13.75, M:'Fe', d:2.05, info:'corundum' });

// —— 水 / 冰：六方氢键网
CRYSTAL_MAP['水'] = { g:'ice', info:'ice' };

// —— 简单离子晶体（岩盐 / 萤石 / 层型）
CRYSTAL_MAP['食盐(氯化钠)'] = { g:'nacl', a:5.64, A:'Na', B:'Cl', info:'nacl',
  fact:{ zh:'厨房里最常见的晶体：钠离子与氯离子一格一格交替，肉眼看是立方体的小颗粒，放大看就是这个点阵。',
         en:'The crystal on every dinner table: sodium and chloride ions alternate cell by cell. The cube you see with the naked eye is this lattice, repeated billions of times.' } };
CRYSTAL_MAP['氯化钾'] = { g:'nacl', a:6.29, A:'K', B:'Cl', info:'nacl' };
CRYSTAL_MAP['碘化钾'] = { g:'nacl', a:7.07, A:'K', B:'I', info:'nacl' };
CRYSTAL_MAP['溴化钠'] = { g:'nacl', a:5.97, A:'Na', B:'Br', info:'nacl' };
CRYSTAL_MAP['氟化钙(萤石)'] = { g:'fluorite', a:5.46, A:'Ca', B:'F', info:'fluorite' };
xtSet(['氯化钙'],       { g:'rutile', a:6.24, c:4.20, M:'Ca', X:'Cl', d:2.75, info:'rutile' });
xtSet(['氯化镁'],       { g:'ionicLayer', a:3.6, M:'Mg', X:'Cl', d:2.5, info:'ionicLayer' });
xtSet(['氯化铁'],       { g:'ionicLayer', a:3.5, M:'Fe', X:'Cl', d:2.35, info:'ionicLayer' });

// —— 含氧酸盐（阳离子 + 原子团阴离子）
xtSet(['硫酸铜','硫酸钡','硫酸亚铁','硫酸镁(泻盐)','硫酸钠'],
      { g:'ionPack', style:'antifluorite', catEl:'Cu', an:'SO4', a:5.6, info:'antifluorite' });
CRYSTAL_MAP['硫酸铜']   = { g:'ionPack', style:'nacl', catEl:'Cu', an:'SO4', a:5.2, info:'ionic' };
CRYSTAL_MAP['硫酸钡']   = { g:'ionPack', style:'nacl', catEl:'Ba', an:'SO4', a:5.6, info:'ionic' };
CRYSTAL_MAP['硫酸亚铁'] = { g:'ionPack', style:'nacl', catEl:'Fe', an:'SO4', a:5.2, info:'ionic' };
CRYSTAL_MAP['硫酸镁(泻盐)'] = { g:'ionPack', style:'nacl', catEl:'Mg', an:'SO4', a:5.2, info:'ionic' };
CRYSTAL_MAP['硫酸钠']   = { g:'ionPack', style:'antifluorite', catEl:'Na', an:'SO4', a:5.8, info:'antifluorite' };
CRYSTAL_MAP['碳酸钠(苏打)'] = { g:'ionPack', style:'antifluorite', catEl:'Na', an:'CO3', a:5.6, info:'antifluorite' };
CRYSTAL_MAP['碳酸氢钠(小苏打)'] = { g:'ionPack', style:'nacl', catEl:'Na', an:'HCO3', a:5.2, info:'ionic' };
CRYSTAL_MAP['硝酸银']   = { g:'ionPack', style:'nacl', catEl:'Ag', an:'NO3', a:5.3, info:'ionic' };
CRYSTAL_MAP['高锰酸钾'] = { g:'ionPack', style:'nacl', catEl:'K', an:'MnO4', a:5.6, info:'ionic' };
CRYSTAL_MAP['硝酸钾']   = { g:'ionPack', style:'nacl', catEl:'K', an:'NO3', a:5.4, info:'ionic' };
CRYSTAL_MAP['亚硝酸钠'] = { g:'ionPack', style:'nacl', catEl:'Na', an:'NO2', a:5.1, info:'ionic' };
CRYSTAL_MAP['氯酸钾']   = { g:'ionPack', style:'nacl', catEl:'K', an:'ClO3', a:5.4, info:'ionic' };
CRYSTAL_MAP['次氯酸钠(漂白水)'] = { g:'ionPack', style:'nacl', catEl:'Na', an:'ClO', a:5.0, info:'ionic' };
CRYSTAL_MAP['磷酸二氢钠'] = { g:'ionPack', style:'nacl', catEl:'Na', an:'H2PO4', a:5.4, info:'ionic' };
CRYSTAL_MAP['磷酸氢二钠'] = { g:'ionPack', style:'antifluorite', catEl:'Na', an:'HPO4', a:5.8, info:'antifluorite' };
CRYSTAL_MAP['磷酸二氢钙'] = { g:'ionPack', style:'fluorite', catEl:'Ca', an:'H2PO4', a:6.0, info:'ionic' };
CRYSTAL_MAP['磷酸钙']   = { g:'ionPack', style:'partial', catEl:'Ca', an:'PO4', a:5.6, info:'ionic',
  fact:{ zh:'骨头和牙齿的主要成分就是它：钙离子与磷酸根组成极难溶的骨架，所以骨头能撑住身体、又不会被体液泡化。',
         en:'The main mineral of bone and teeth: calcium and phosphate form a framework so insoluble that it supports the body without dissolving in body fluids.' } };
CRYSTAL_MAP['重铬酸钾'] = { g:'ionPack', style:'antifluorite', catEl:'K', an:'CrO4', a:5.8, info:'antifluorite' };
CRYSTAL_MAP['明矾']     = { g:'ionPack', style:'nacl', catEl:'K', an:'SO4', a:5.6, info:'ionic' };
CRYSTAL_MAP['硝酸铵']   = { g:'ionPack', style:'nacl', cat:'NH4', catEl:'N', an:'NO3', a:5.2, info:'ionic' };
CRYSTAL_MAP['氯化铵']   = { g:'ionPack', style:'cscl', cat:'NH4', catEl:'N', anEl:'Cl', a:3.87, info:'cscl' };
CRYSTAL_MAP['碳酸氢铵'] = { g:'ionPack', style:'nacl', cat:'NH4', catEl:'N', an:'HCO3', a:5.2, info:'ionic' };

// —— 碱
xtSet(['氢氧化钠(烧碱)'], { g:'ionPack', style:'nacl', catEl:'Na', an:'OH', a:4.6, info:'ionic' });
xtSet(['氢氧化钾'],       { g:'ionPack', style:'nacl', catEl:'K', an:'OH', a:5.0, info:'ionic' });
xtSet(['氢氧化钙(石灰水)'],{ g:'ionPack', style:'fluorite', catEl:'Ca', an:'OH', a:5.4, info:'ionic' });

// —— 无机：电石 / 过氧化物 / 分子晶体
CRYSTAL_MAP['碳化钙(电石)'] = { g:'ionPack', style:'nacl', catEl:'Ca', an:'C2', a:5.6, fixRot:true, info:'ionic' };
CRYSTAL_MAP['过氧化钠']  = { g:'ionPack', style:'antifluorite', catEl:'Na', an:'O2', a:5.6, info:'antifluorite' };
xtSet(['五氧化二磷','三氧化硫'], { g:'pack', mode:'solid', info:'solid' });

// —— 塑料 / 高分子：长链排列
CRYSTAL_MAP['聚乙烯(PE)']  = { g:'polymer', info:'polymer', side:'H' };
CRYSTAL_MAP['聚丙烯(PP)']  = { g:'polymer', info:'polymer', side:'C', sideD:1.53, every:2 };
CRYSTAL_MAP['聚氯乙烯(PVC)'] = { g:'polymer', info:'polymer', side:'Cl', sideD:1.77, every:2 };
CRYSTAL_MAP['聚苯乙烯(PS)'] = { g:'polymer', info:'polymer', side:'C', sideD:1.52, every:2 };
CRYSTAL_MAP['聚对苯二甲酸乙二醇酯(PET)'] = { g:'polymer', info:'polymer', side:'O', sideD:1.36, every:3 };
CRYSTAL_MAP['聚四氟乙烯(特氟龙)'] = { g:'polymer', info:'polymer', side:'F', sideD:1.32, every:1 };
CRYSTAL_MAP['尼龙(聚酰胺)'] = { g:'polymer', info:'polymer', side:'N', sideD:1.47, every:4 };
CRYSTAL_MAP['橡胶(聚异戊二烯)'] = { g:'polymer', info:'polymer', side:'C', sideD:1.53, every:3 };
CRYSTAL_MAP['聚碳酸酯(PC)'] = { g:'polymer', info:'polymer', side:'O', sideD:1.36, every:3 };
CRYSTAL_MAP['淀粉']       = { g:'biopolymer', info:'biopolymer' };
CRYSTAL_MAP['纤维素']     = { g:'biopolymer', straight:true, info:'biopolymer' };
CRYSTAL_MAP['醋酸纤维素'] = { g:'biopolymer', straight:true, info:'biopolymer' };

// —— 分子晶体（固体有机物）
xtSet(['葡萄糖','果糖','蔗糖(白糖)','尿素','苯酚','柠檬酸','草酸','山梨酸','磷酸','硼酸'],
      { g:'pack', mode:'solid', info:'solid' });
CRYSTAL_MAP['硼酸'] = { g:'pack', mode:'solid', info:'solid',
  fact:{ zh:'硼酸分子靠氢键连成一层层的薄片，层间作用很弱——摸起来滑腻，加热会一片片脱水成氧化硼。',
         en:'Boric acid molecules hydrogen-bond into flat sheets with weak forces between them — greasy to the touch, and it dehydrates layer by layer on heating.' } };
CRYSTAL_MAP['二氧化碳'] = { g:'pack', mode:'gas', info:'gas',
  fact:{ zh:'降到 −78 ℃ 以下，这些自由飞散的 CO₂ 分子会整齐排成立方晶格，就是"干冰"——它不熔化成液体，直接升华成气体。',
         en:'Below −78 °C these free CO₂ molecules lock into a cubic lattice: dry ice, which never melts into a liquid but sublimes straight back to gas.' } };

// —— 液体（密堆无序）
xtSet(['过氧化氢(双氧水)','乙醇(酒精)','乙酸(醋)','丙酮','苯','甲苯','汽油(辛烷)','甘油','甲烷醇(甲醇)',
       '甲醇(木精)','乙二醇','三氯甲烷(氯仿)','四氯化碳','二硫化碳','乙酸乙酯','甲烷酸甲酯','乙醛',
       '甲烷酸(甲酸)','盐酸','硫酸','硝酸','碳酸','氢氟酸','亚硫酸','次氯酸','乳酸','氨水','苯乙烯'],
      { g:'pack', mode:'liquid', info:'liquid' });

// —— 气体（分子自由飞散，兜底已覆盖，这里只是显式标注）
xtSet(['甲醛','丁二烯','乙炔','乙烯','硫化氢'], { g:'pack', mode:'gas', info:'gas' });

/* ---------------- 兜底：按分类推断 ---------------- */
function crystalFor(mol) {
  const hit = CRYSTAL_MAP[mol.name];
  if (hit) return hit;
  if (mol.cat === '气体') return { g:'pack', mode:'gas', info:'gas' };
  if (mol.cat === '塑料/高分子') return { g:'polymer', info:'polymer' };
  return { g:'pack', mode:'liquid', info:'liquid' };
}

/* ---------------- 生成最终场景 ---------------- */
function buildCrystalScene(mol) {
  const cfg = crystalFor(mol);
  const g = XT_GEN[cfg.g] || XT_GEN.pack;
  const sc = g(Object.assign({ mol: mol }, cfg));
  const info = XT_INFO[cfg.info] || XT_INFO.solid;
  const extra = cfg.fact || null;
  return {
    atoms: sc.atoms,
    bonds: sc.bonds,
    box: sc.box || null,
    motion: sc.motion || 0,
    title: t(info.zh, info.en),
    desc: t(info.zh2, info.en2),
    extra: extra ? t(extra.zh, extra.en) : ''
  };
}
