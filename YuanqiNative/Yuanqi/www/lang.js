/* ============ 双语系统：语言状态 + 英文翻译字典 ============ */
/* 默认语言来自发行版配置：国内版 config.js 写 'zh'，谷歌版写 'en'。
   用户手动切换过则以 localStorage 为准（见 main.js init）。 */
let LANG = (window.APP_DEFAULT_LANG === 'en') ? 'en' : 'zh';

function setLang(lang) {
  LANG = lang;
  try { localStorage.setItem('yuanqi_lang', lang); } catch(e) {}
  applyLanguage();
}

function t(zh, en) {
  if (LANG === 'en' && en != null && en !== '') return en;
  return zh;
}

// ============ 元素英文名（118 个，按 symbol） ============
const ELEMENT_NAME_EN = {
  H:'Hydrogen', He:'Helium', Li:'Lithium', Be:'Beryllium', B:'Boron', C:'Carbon', N:'Nitrogen', O:'Oxygen', F:'Fluorine', Ne:'Neon',
  Na:'Sodium', Mg:'Magnesium', Al:'Aluminium', Si:'Silicon', P:'Phosphorus', S:'Sulfur', Cl:'Chlorine', Ar:'Argon',
  K:'Potassium', Ca:'Calcium', Sc:'Scandium', Ti:'Titanium', V:'Vanadium', Cr:'Chromium', Mn:'Manganese', Fe:'Iron', Co:'Cobalt', Ni:'Nickel', Cu:'Copper', Zn:'Zinc', Ga:'Gallium', Ge:'Germanium', As:'Arsenic', Se:'Selenium', Br:'Bromine', Kr:'Krypton',
  Rb:'Rubidium', Sr:'Strontium', Y:'Yttrium', Zr:'Zirconium', Nb:'Niobium', Mo:'Molybdenum', Tc:'Technetium', Ru:'Ruthenium', Rh:'Rhodium', Pd:'Palladium', Ag:'Silver', Cd:'Cadmium', In:'Indium', Sn:'Tin', Sb:'Antimony', Te:'Tellurium', I:'Iodine', Xe:'Xenon',
  Cs:'Caesium', Ba:'Barium', La:'Lanthanum', Ce:'Cerium', Pr:'Praseodymium', Nd:'Neodymium', Pm:'Promethium', Sm:'Samarium', Eu:'Europium', Gd:'Gadolinium', Tb:'Terbium', Dy:'Dysprosium', Ho:'Holmium', Er:'Erbium', Tm:'Thulium', Yb:'Ytterbium', Lu:'Lutetium',
  Hf:'Hafnium', Ta:'Tantalum', W:'Tungsten', Re:'Rhenium', Os:'Osmium', Ir:'Iridium', Pt:'Platinum', Au:'Gold', Hg:'Mercury', Tl:'Thallium', Pb:'Lead', Bi:'Bismuth', Po:'Polonium', At:'Astatine', Rn:'Radon',
  Fr:'Francium', Ra:'Radium', Ac:'Actinium', Th:'Thorium', Pa:'Protactinium', U:'Uranium', Np:'Neptunium', Pu:'Plutonium', Am:'Americium', Cm:'Curium', Bk:'Berkelium', Cf:'Californium', Es:'Einsteinium', Fm:'Fermium', Md:'Mendelevium', No:'Nobelium', Lr:'Lawrencium',
  Rf:'Rutherfordium', Db:'Dubnium', Sg:'Seaborgium', Bh:'Bohrium', Hs:'Hassium', Mt:'Meitnerium', Ds:'Darmstadtium', Rg:'Roentgenium', Cn:'Copernicium', Nh:'Nihonium', Fl:'Flerovium', Mc:'Moscovium', Lv:'Livermorium', Ts:'Tennessine', Og:'Oganesson'
};

// ============ 元素用途与名字来源英文（118 个，按原子序数） ============
const ELEMENT_FUN_EN = {
  1:  {use:'The most abundant element in the universe — found in water, the Sun, stars and rocket fuel.', origin:'Its name means "water-former" (forms water).'},
  2:  {use:'The lightest noble gas: fills balloons and airships, and is used in deep-dive breathing gas — it never explodes.', origin:'First discovered in the Sun\'s spectrum, named from Greek "helios" (Sun).'},
  3:  {use:'Core material of phone and EV lithium batteries; also used to treat bipolar disorder.', origin:'From Greek "lithos" (stone) — it comes from rocks.'},
  4:  {use:'Very light and stiff: X-ray windows and space telescope mirrors (the Webb telescope\'s beryllium mirrors).', origin:'From the mineral beryl.'},
  5:  {use:'Heat-resistant glass (borosilicate), borax for laundry, and nuclear reactor control rods.', origin:'From Arabic "buraq" (borax).'},
  6:  {use:'The backbone of life: diamonds, graphite, pencil lead — about 18% of your body is carbon.', origin:'Latin "carbo" (charcoal).'},
  7:  {use:'78% of the atmosphere: fertilizer, explosives, and the protective gas in chip bags.', origin:'Greek "nitron genes" (niter-forming).'},
  8:  {use:'Essential for breathing: 21% of air, hospital oxygen, rocket oxidizer.', origin:'Name means "acid-former" — ancients thought all acids contained oxygen.'},
  9:  {use:'Toothpaste (fluoride), non-stick coating (Teflon), and refrigerants.', origin:'From the mineral fluorite.'},
  10: {use:'Glows orange-red in neon signs; also used in lasers and shielding gas.', origin:'Greek "neos" (new).'},
  11: {use:'Half of table salt (sodium chloride); street lamps glow yellow; nerves rely on it to signal.', origin:'From "soda".'},
  12: {use:'White firework light, light laptop alloy shells; the central atom of chlorophyll — plants use it to photosynthesize.', origin:'From Magnesia, a region of Greece.'},
  13: {use:'Cans, window frames, airplane bodies — the most abundant metal in Earth\'s crust, light and durable.', origin:'Latin "alumen" (alum).'},
  14: {use:'Chips, solar panels, glass — the main component of sand powers the entire information age.', origin:'Latin "silex" (flint).'},
  15: {use:'Matches, fertilizer, bones and DNA; white phosphorus glows in the dark.', origin:'Greek "phosphoros" (light-bringer).'},
  16: {use:'Sulfuric acid (the most produced chemical), rubber vulcanization; yellow sulfur crystals found near volcanoes.', origin:'Latin for "burning stone".'},
  17: {use:'Water disinfection, PVC plastic, pool sterilization.', origin:'Greek "chloros" (yellow-green) — the gas color.'},
  18: {use:'Welding shielding gas and light-bulb fill — extremely unreactive, ignores everyone.', origin:'Greek "argos" (lazy).'},
  19: {use:'The most abundant mineral in bananas, one of the three fertilizer elements; maintains heartbeat and nerves.', origin:'From "potash" (plant ash).'},
  20: {use:'Bones, teeth, cement, lime, milk — the most abundant metal in the body.', origin:'Latin "calx" (lime).'},
  21: {use:'Aluminium-scandium alloy for fighter jets and bike frames — a tiny bit makes things much stronger.', origin:'Named after Scandinavia.'},
  22: {use:'Artificial joints, airplanes, eyeglass frames — compatible with the body, light, hard and rust-free.', origin:'Named after the Titans of myth.'},
  23: {use:'Vanadium in tool steel makes blades sharper and tougher; also used in flow batteries.', origin:'Named after Vanadis, a Norse goddess.'},
  24: {use:'The rust-proofing hero of stainless steel; bright chrome plating; the color of rubies and emeralds.', origin:'Greek "chroma" (color).'},
  25: {use:'Steel deoxidizer, dry cells, deep-dive breathing gas — adding manganese doubles steel strength.', origin:'From the place where magnetite was mined.'},
  26: {use:'The pillar of human civilization: steel, bridges, cars; hemoglobin carries oxygen thanks to it.', origin:'Latin "ferrum" (firm).'},
  27: {use:'Important battery material; classic pigment for blue porcelain and blue glass.', origin:'Miners blamed goblins — named after the kobold spirit.'},
  28: {use:'Coins, stainless steel, EV batteries.', origin:'Miners called it "deceptive devil\'s ore" — German "Nickel" (spirit).'},
  29: {use:'Wires, water pipes, bronze — one of the first metals humans used, excellent conductor.', origin:'From the island of Cyprus, an ancient copper source.'},
  30: {use:'Galvanized steel pipes, dry cells, sunscreen (zinc oxide).', origin:'German "zinke" (tooth-like) — crystal shape when molten.'},
  31: {use:'LED and chip material; melts at 29.8°C — turns liquid in your palm.', origin:'Named after Gaul (ancient France).'},
  32: {use:'Optical fiber, infrared lenses; the first transistor was made of germanium.', origin:'Named after Germany.'},
  33: {use:'Arsenic trioxide is "arsenic" — the famous ancient poison; now a semiconductor dopant.', origin:'Persian "zarnikh" (yellow pigment) — realgar.'},
  34: {use:'The photosensitive core of copiers, antioxidant selenium yeast, glass decolorizing.', origin:'Named after the Moon goddess Selene (paired with tellurium "Earth").'},
  35: {use:'Flame retardant, old photographic film; the only liquid non-metal at room temperature.', origin:'Greek "bromos" (stench) — harsh smell.'},
  36: {use:'High-speed photography flash, old energy-saving lamps.', origin:'Greek "kryptos" (hidden) — hard to find in air.'},
  37: {use:'The heart of atomic clocks — GPS timekeeping relies on them.', origin:'Latin "rubidius" (deep red) — spectral line color.'},
  38: {use:'The source of red firework light; strontium-89 treats bone cancer.', origin:'Named after the Scottish village Strontian.'},
  39: {use:'White LEDs, superconducting materials, medical lasers.', origin:'Named after the Swedish village Ytterby — a village that yielded 4 elements.'},
  40: {use:'Nuclear fuel-rod cladding; artificial gem "cubic zirconia" (fake diamond).', origin:'From Arabic "zargun" (golden).'},
  41: {use:'Superconducting magnets for MRI and particle accelerators.', origin:'Named after Niobe, daughter of Tantalus.'},
  42: {use:'High-strength alloy, tank armor, dry lubricant.', origin:'Greek "molybdos" (lead) — once mistaken for lead.'},
  43: {use:'Hospital imaging contrast agent — the first artificial element.', origin:'Greek "technetos" (artificial).'},
  44: {use:'Magnetic layer of hard drives, electrical contacts.', origin:'Named after Russia.'},
  45: {use:'Car catalytic converters — turns toxic gases harmless.', origin:'Greek "rhodon" (rose) — rose-colored salts.'},
  46: {use:'Catalytic converters, a key component of platinum jewelry, hydrogen purification.', origin:'Named after the asteroid Pallas.'},
  47: {use:'Jewelry, wires, ancient currency — king of conductivity; ancient mirrors used it.', origin:'Old word for "shining".'},
  48: {use:'Nickel-cadmium batteries, yellow pigment (being phased out as toxic).', origin:'From the mineral calamine.'},
  49: {use:'The transparent conductive layer (ITO) of phone touchscreens — you use it every swipe.', origin:'From "indigo" — the color of its spectral line.'},
  50: {use:'Solder, can coating, a component of bronze.', origin:'Latin "stannum", ancient silver-lead alloy.'},
  51: {use:'Flame retardant, battery material; ancients used it as eye shadow (toxic).', origin:'Greek "anti monos" (not alone).'},
  52: {use:'Solar panels (cadmium telluride), recordable discs.', origin:'Named after Earth (Tellus).'},
  53: {use:'Iodine disinfectant, iodized salt — prevents goiter; turning starch blue is a classic school experiment.', origin:'Greek "iodes" (violet) — its vapor is purple.'},
  54: {use:'Car xenon headlights, spacecraft ion thrusters, premium anesthesia.', origin:'Greek "xenos" (strange).'},
  55: {use:'Caesium-133 defines "1 second" in atomic clocks — all the world\'s clocks follow it.', origin:'Latin "caesius" (sky blue) — spectral line color.'},
  56: {use:'Hospital "barium meal" imaging, green firework light.', origin:'Greek "barys" (heavy).'},
  57: {use:'Camera lens glass, lighter flints; alloying makes batteries more durable.', origin:'Greek "lanthanein" (to hide) — hard to find.'},
  58: {use:'Main component of lighter flints, glass polishing powder, car exhaust purification.', origin:'Named after the asteroid Ceres, found the same year.'},
  59: {use:'Photochromic glasses (darken in light), aerospace magnets.', origin:'Greek "prasios didymos" (green twin).'},
  60: {use:'The world\'s strongest "neodymium magnets" — headphones, hard drives, wind turbines rely on it.', origin:'Greek "neos didymos" (new twin).'},
  61: {use:'Radioactive element for luminous paint and thickness gauges — almost absent in nature.', origin:'Named after Prometheus, the fire-bringer.'},
  62: {use:'Microwave devices, samarium-153 cancer radiotherapy.', origin:'Named after the mineral samarskite.'},
  63: {use:'Anti-counterfeit fluorescent powder on RMB and euro notes — changes color under UV.', origin:'Named after Europe.'},
  64: {use:'MRI contrast agent — lets doctors see inside your brain.', origin:'Named after Finnish chemist Gadolin.'},
  65: {use:'Small magnets in speakers, green phosphor in screens.', origin:'Named after Ytterby village again.'},
  66: {use:'Added to wind-turbine magnets so they don\'t demagnetize at high temperature.', origin:'Greek "dysprositos" (hard to get).'},
  67: {use:'Medical lasers — holmium laser shatters kidney stones.', origin:'Named after Stockholm (Latin Holmia).'},
  68: {use:'Trans-oceanic fiber amplifiers — your internet speed circling the globe relies on erbium.', origin:'Ytterby village again.'},
  69: {use:'Portable X-ray machines, lasers — one of the rarest rare earths.', origin:'Named after Thule, the legendary far north.'},
  70: {use:'The world\'s most accurate atomic clock (off by 1 second in tens of billions of years), fiber communication.', origin:'Named after Ytterby a fourth time.'},
  71: {use:'PET-CT detector crystals, petroleum-cracking catalyst.', origin:'Named after Lutetia, ancient Paris.'},
  72: {use:'Nuclear reactor control rods (absorbs neutrons), chip gate material.', origin:'Named after Hafnia, ancient Copenhagen.'},
  73: {use:'Tantalum capacitors in phones — small size, big capacity; joints and surgical sutures.', origin:'Named after King Tantalus — "hard to dissolve in water".'},
  74: {use:'Incandescent bulb filament, carbide drill bits — the highest-melting metal (3422°C).', origin:'German "Wolfram" (heavy stone).'},
  75: {use:'Jet engine blades — one of the most heat-resistant and rarest metals.', origin:'Named after the Rhine River.'},
  76: {use:'Fountain pen tips (iridium-osmium alloy, most wear-resistant); the densest element.', origin:'Greek "osme" (smell) — pungent oxide.'},
  77: {use:'Spark plugs, high-temperature crucibles; the "iridium anomaly" layer is key evidence for the dinosaur extinction.', origin:'Named after Iris, the rainbow goddess — its salts are colorful.'},
  78: {use:'Platinum jewelry, car catalysts, the chemo drug cisplatin.', origin:'Spanish "platina" (little silver).'},
  79: {use:'Gold — jewelry and currency through history; gold-plated chip contacts resist oxidation, astronaut visors are gold-plated against radiation.', origin:'Old word for "yellow and shining".'},
  80: {use:'The only liquid metal at room temperature: old thermometers, fluorescent lamps (being phased out as toxic).', origin:'Also called "quicksilver" — flows like silver water.'},
  81: {use:'Highly toxic rat poison (famous historical assassinations), infrared detectors.', origin:'Greek "thallos" (green shoot) — green spectral line.'},
  82: {use:'Car batteries, X-ray room radiation shields, ancient Roman water pipes (lead poisoning may have doomed Rome).', origin:'Latin "plumbum" — the origin of the word "plumber".'},
  83: {use:'Stomach medicine (bismuth compounds), rainbow-colored crystals — pretty and soothes the stomach.', origin:'German "weisse Masse" (white mass).'},
  84: {use:'Spacecraft heat source, anti-static brushes; discovered by Marie Curie\'s daughter.', origin:'Named after Poland, Curie\'s homeland.'},
  85: {use:'Almost absent in nature (under 1 gram in the whole crust), research only.', origin:'Greek "astatos" (unstable).'},
  86: {use:'The radioactive gas to guard against in basements — second cause of lung cancer; once used in radiotherapy.', origin:'From "radium emanation".'},
  87: {use:'The rarest natural element — under 30 grams on Earth at any moment.', origin:'Named after France.'},
  88: {use:'Early cancer radiotherapy, luminous watches (stopped after tragic lessons); Marie Curie won two Nobels for it.', origin:'Latin "radius" (ray).'},
  89: {use:'Neutron source and radiotherapy — the ancestor of uranium decay.', origin:'Greek "aktis" (ray).'},
  90: {use:'Potential "thorium reactor" fuel — more abundant and safer than uranium; old gas-lamp mantles.', origin:'Named after Thor, the god of thunder.'},
  91: {use:'Research tracer — protactinium is "the parent of actinium".', origin:'Greek "protos" + actinium.'},
  92: {use:'Fuel for nuclear power plants and bombs — a fist-sized piece powers a small city for a year.', origin:'Named after the planet Uranus.'},
  93: {use:'Research — the first artificial transuranic element.', origin:'Named after Neptune (beyond Uranus).'},
  94: {use:'Nuclear fuel, nuclear batteries — Voyager runs on it beyond the solar system.', origin:'Named after Pluto (beyond Neptune).'},
  95: {use:'Millions of homes have a little americium-241 in their smoke detectors.', origin:'Named after America.'},
  96: {use:'Heat/power source for Mars rovers and satellites.', origin:'Named after the Curies.'},
  97: {use:'Pure research, produced atom by atom.', origin:'Named after Berkeley.'},
  98: {use:'Neutron source, cancer treatment — the world\'s most expensive element (~$27M per gram).', origin:'Named after California.'},
  99: {use:'Pure research — tiny amounts.', origin:'Named after Einstein.'},
  100:{use:'Pure research — tiny amounts.', origin:'Named after Fermi, father of nuclear physics.'},
  101:{use:'Pure research — only a few atoms at a time.', origin:'Named after Mendeleev, creator of the periodic table.'},
  102:{use:'Pure research.', origin:'Named after Nobel.'},
  103:{use:'Pure research — the last of the actinides.', origin:'Named after Lawrence, inventor of the cyclotron.'},
  104:{use:'Artificial element, lab-only — half-life measured in seconds.', origin:'Named after Rutherford.'},
  105:{use:'Artificial element, a few atoms at a time.', origin:'Named after Dubna, Russia.'},
  106:{use:'Artificial element.', origin:'Named after Seaborg — first honored while alive.'},
  107:{use:'Artificial element.', origin:'Named after physicist Bohr.'},
  108:{use:'Artificial element.', origin:'Named after Hesse, Germany.'},
  109:{use:'Artificial element.', origin:'Named after physicist Meitner.'},
  110:{use:'Artificial element.', origin:'Named after Darmstadt, Germany (discovery site).'},
  111:{use:'Artificial element.', origin:'Named after Roentgen, discoverer of X-rays.'},
  112:{use:'Artificial element.', origin:'Named after astronomer Copernicus.'},
  113:{use:'Artificial element — the first named by an Asian country (Japan).', origin:'Named after Japan (Nihon).'},
  114:{use:'Artificial element.', origin:'Named after Russian physicist Flerov.'},
  115:{use:'Artificial element.', origin:'Named after Moscow.'},
  116:{use:'Artificial element.', origin:'Named after Livermore Laboratory, USA.'},
  117:{use:'Artificial element — possibly near the end of elements.', origin:'Named after Tennessee, USA.'},
  118:{use:'The heaviest known element — artificial, a few fleeting atoms.', origin:'Named after Russian physicist Oganessian.'}
};

// ============ 元素分类中文 → 英文 ============
const CATEGORY_EN = {
  nonmetal:'Nonmetal', noble:'Noble gas', alkali:'Alkali metal', alkaline:'Alkaline earth',
  metalloid:'Metalloid', post:'Post-transition metal', transition:'Transition metal',
  lanthanide:'Lanthanide', actinide:'Actinide'
};

// ============ 分子英文名（按中文 name 键） ============
const MOLECULE_NAME_EN = {
  '氢气':'Hydrogen', '氧气':'Oxygen', '氮气':'Nitrogen', '氯气':'Chlorine', '臭氧':'Ozone',
  '二氧化碳':'Carbon dioxide', '一氧化碳':'Carbon monoxide', '甲烷':'Methane', '氨气':'Ammonia',
  '二氧化硫':'Sulfur dioxide', '笑气':'Nitrous oxide (Laughing gas)',
  '水':'Water', '过氧化氢(双氧水)':'Hydrogen peroxide', '乙醇(酒精)':'Ethanol (Alcohol)',
  '乙酸(醋)':'Acetic acid (Vinegar)', '丙酮':'Acetone', '苯':'Benzene', '甲苯':'Toluene',
  '盐酸':'Hydrochloric acid', '硫酸':'Sulfuric acid', '硝酸':'Nitric acid', '磷酸':'Phosphoric acid',
  '碳酸':'Carbonic acid', '氢氟酸':'Hydrofluoric acid',
  '氢氧化钠(烧碱)':'Sodium hydroxide (Caustic soda)', '氢氧化钾':'Potassium hydroxide',
  '氢氧化钙(石灰水)':'Calcium hydroxide (Limewater)', '氨水':'Ammonia solution',
  '食盐(氯化钠)':'Table salt (Sodium chloride)', '氯化钾':'Potassium chloride', '氯化钙':'Calcium chloride',
  '碳酸钠(苏打)':'Sodium carbonate (Soda ash)', '碳酸氢钠(小苏打)':'Sodium bicarbonate (Baking soda)',
  '硫酸铜':'Copper(II) sulfate', '硫酸钡':'Barium sulfate', '硝酸银':'Silver nitrate',
  '高锰酸钾':'Potassium permanganate', '氯化铵':'Ammonium chloride', '碳酸钙(石灰石)':'Calcium carbonate (Limestone)',
  '硫酸钠':'Sodium sulfate', '亚硝酸钠':'Sodium nitrite', '磷酸二氢钙':'Calcium dihydrogen phosphate',
  '明矾':'Alum', '葡萄糖':'Glucose', '果糖':'Fructose', '蔗糖(白糖)':'Sucrose (Sugar)',
  '淀粉':'Starch', '纤维素':'Cellulose', '甘油':'Glycerol', '尿素':'Urea',
  '甲烷醇(甲醇)':'Methanol', '甲醛':'Formaldehyde', '乙醛':'Acetaldehyde', '苯酚':'Phenol',
  '甲烷酸(甲酸)':'Formic acid',
  '聚乙烯(PE)':'Polyethylene (PE)', '聚丙烯(PP)':'Polypropylene (PP)',
  '聚氯乙烯(PVC)':'Polyvinyl chloride (PVC)', '聚苯乙烯(PS)':'Polystyrene (PS)',
  '聚对苯二甲酸乙二醇酯(PET)':'Polyethylene terephthalate (PET)', '聚四氟乙烯(特氟龙)':'Polytetrafluoroethylene (Teflon)',
  '尼龙(聚酰胺)':'Nylon (Polyamide)', '橡胶(聚异戊二烯)':'Rubber (Polyisoprene)',
  '聚碳酸酯(PC)':'Polycarbonate (PC)',
  '石英(二氧化硅)':'Quartz (Silicon dioxide)', '金刚石(碳)':'Diamond (Carbon)', '石墨(碳)':'Graphite (Carbon)',
  '石灰石(碳酸钙)':'Limestone (Calcium carbonate)', '石膏':'Gypsum', '氧化铁(铁锈)':'Iron oxide (Rust)',
  '氧化铝(刚玉)':'Aluminium oxide (Corundum)', '水玻璃(硅酸钠)':'Water glass (Sodium silicate)', '膨润土':'Bentonite',
  '甲烷酸甲酯':'Methyl formate', '乙酸乙酯':'Ethyl acetate', '乙二醇':'Ethylene glycol',
  '三氯甲烷(氯仿)':'Chloroform', '四氯化碳':'Carbon tetrachloride', '二硫化碳':'Carbon disulfide',
  '乙炔':'Acetylene', '乙烯':'Ethylene', '汽油(辛烷)':'Gasoline (Octane)',
  '氧化钙(生石灰)':'Calcium oxide (Quicklime)', '氧化镁':'Magnesium oxide', '氧化锌':'Zinc oxide',
  '硫化氢':'Hydrogen sulfide', '三氧化硫':'Sulfur trioxide', '五氧化二磷':'Phosphorus pentoxide',
  '硝酸钾':'Potassium nitrate', '氯化铁':'Iron(III) chloride', '硫酸亚铁':'Iron(II) sulfate',
  '氧化铜':'Copper(II) oxide', '二氧化锰':'Manganese dioxide', '氯酸钾':'Potassium chlorate',
  '碳酸氢铵':'Ammonium bicarbonate', '磷酸钙':'Calcium phosphate', '次氯酸钠(漂白水)':'Sodium hypochlorite (Bleach)',
  '硅酸':'Silicic acid', '硼酸':'Boric acid', '柠檬酸':'Citric acid', '乳酸':'Lactic acid',
  '草酸':'Oxalic acid', '山梨酸':'Sorbic acid', '亚硫酸':'Sulfurous acid', '次氯酸':'Hypochlorous acid',
  '二氧化钛(钛白粉)':'Titanium dioxide', '氧化钴':'Cobalt(II) oxide', '硫化锌':'Zinc sulfide',
  '氯化镁':'Magnesium chloride', '硫酸镁(泻盐)':'Magnesium sulfate (Epsom salt)',
  '磷酸氢二钠':'Disodium phosphate', '氟化钙(萤石)':'Calcium fluoride (Fluorite)',
  '碘化钾':'Potassium iodide', '溴化钠':'Sodium bromide', '重铬酸钾':'Potassium dichromate',
  '硝酸铵':'Ammonium nitrate', '磷酸二氢钠':'Monosodium phosphate', '碳化钙(电石)':'Calcium carbide',
  '过氧化钠':'Sodium peroxide', '氯化氢(盐酸气)':'Hydrogen chloride',
  '氟气':'Fluorine', '氦气':'Helium', '氖气':'Neon', '氩气':'Argon', '氪气':'Krypton', '氙气':'Xenon',
  '一氧化氮':'Nitric oxide', '二氧化氮':'Nitrogen dioxide', '磷化氢':'Phosphine', '硅烷':'Silane',
  '乙烷':'Ethane', '丙烷':'Propane', '正丁烷':'Butane', '甲醇(木精)':'Methanol',
  '丁二烯':'Butadiene', '苯乙烯':'Styrene', '醋酸纤维素':'Cellulose acetate'
};

// ============ 分子分类中文 → 英文 ============
const MOLECULE_CAT_EN = {
  '气体':'Gases', '水/溶剂':'Water / Solvents', '酸':'Acids', '碱':'Bases', '盐':'Salts',
  '糖/有机':'Sugars / Organics', '塑料/高分子':'Plastics / Polymers', '矿物':'Minerals',
  '有机':'Organics', '无机':'Inorganics'
};

// ============ 分子描述英文（按中文 name 键） ============
const MOLECULE_DESC_EN = {
  '氢气':'The lightest gas — colorless, odorless, and burning produces only water, making it an ideal clean fuel. Used in rocket fuel and hydrogen fuel cells; industrially for ammonia synthesis and oil refining.',
  '氧气':'21% of the air; both breathing and burning depend on it. Produced continuously by plant photosynthesis, it is the foundation of life on Earth. Liquid oxygen is pale blue and used as rocket oxidizer.',
  '氮气':'78% of the air; chemically very stable, so it is used as a protective gas (nitrogen-flushed food, nitrogen-filled bulbs to prevent oxidation). Nitrogen is essential to proteins and DNA; industry turns it into fertilizer via ammonia synthesis.',
  '氯气':'A yellow-green, strongly irritating toxic gas, once used as a chemical weapon in WWI. Today it disinfects tap water, bleaches, and is the feedstock for PVC plastic.',
  '臭氧':'Made of three oxygen atoms. The high-altitude ozone layer blocks UV and protects the Earth, while ground-level ozone is a pollutant. A stronger disinfectant than chlorine, used in pools and water purifiers, but harmful to airways at high concentration.',
  '二氧化碳':'The raw material of photosynthesis and the main greenhouse gas. Dry ice (solid CO₂) sublimates directly into gas, used for cloud seeding and stage smoke; the bubbles in soda are CO₂.',
  '一氧化碳':'The culprit of gas poisoning — colorless and odorless, it binds hemoglobin 200× more strongly than oxygen, causing suffocation and even death. Also an important reducing agent in metallurgy and chemicals.',
  '甲烷':'The main component of natural gas and the simplest organic compound. Burns cleanly with high heat value, used for cooking and heating. Also a potent greenhouse gas emitted by wetlands and cattle.',
  '氨气':'A strongly pungent gas. Industrially synthesized from nitrogen and hydrogen, it is the base feedstock for fertilizer, explosives and drugs — half of the world’s food relies on ammonia fertilizer.',
  '二氧化硫':'An irritating gas, a byproduct of burning coal, and a major cause of acid rain. Also used as a wine preservative and paper bleach.',
  '笑气':'Formally nitrous oxide; inhaling it makes people laugh, and it was an early anesthetic. Now mostly used in food foaming (cream chargers) and dental sedation; abuse damages nerves.',
  '水':'The source of life — about 70% of the human body is water. It is a "universal solvent" that dissolves nearly everything, and it floats when frozen (ice floats on water), letting fish survive under ice in winter.',
  '过氧化氢(双氧水)':'A strong oxidizer that kills germs; hospitals use it to clean wounds. Concentrated hydrogen peroxide is a rocket propellant. It decomposes into water and oxygen in light, so it is stored away from light.',
  '乙醇(酒精)':'The ingredient in alcohol and the most common disinfectant (75% alcohol kills germs best) and organic solvent. Industrial alcohol contains methanol, which causes blindness or death if drunk.',
  '乙酸(醋)':'The main component of vinegar, with a sharp sour smell. A condiment and also a chemical feedstock — the starting point of acetate fiber, plastics and dyes.',
  '丙酮':'A colorless, volatile solvent with a distinctive smell; the main ingredient of nail polish remover. It dissolves many organic compounds — the "all-purpose cleaner" of labs and factories.',
  '苯':'The simplest aromatic hydrocarbon; once a solvent in paint and glue, later found to be a strong carcinogen and now strictly restricted. Today it is a base chemical for plastics, dyes and drugs.',
  '甲苯':'One methyl group more than benzene and slightly less toxic; the main component of paint thinner. Also a feedstock for the explosive TNT.',
  '盐酸':'The main component of stomach acid, aiding digestion and killing germs. Industrially used to remove rust, clean metals, and make chlorides. Concentrated acid fumes and is highly corrosive.',
  '硫酸':'The "mother of industry" — its output marks a country’s chemical level. Used in fertilizer, oil refining, batteries and metal processing. Concentrated sulfuric acid is corrosive and dehydrating, charring wood and sugar black.',
  '硝酸':'A strong acid and strong oxidizer that dissolves most metals (except gold and platinum). A key feedstock for fertilizer and explosives like ammonium nitrate.',
  '磷酸':'A sour flavor agent in food additives (found in cola), and a feedstock for phosphate fertilizer and detergents. Tooth decay is the dissolving of calcium phosphate by acid.',
  '碳酸':'A weak acid formed by dissolving CO₂ in water; the sour taste of soda and cola. Unstable and easily decomposes back to CO₂ and water.',
  '氢氟酸':'The only acid that corrodes glass, used to etch glass and make chips. Extremely toxic — it penetrates skin and corrodes bone, very dangerous.',
  '氢氧化钠(烧碱)':'A strong, highly corrosive base and the base feedstock for soap, paper and textiles. The main ingredient of drain cleaner, releasing lots of heat in water.',
  '氢氧化钾':'A strong base similar to caustic soda, used for potash fertilizer, alkaline battery electrolyte, and soft soap.',
  '氢氧化钙(石灰水)':'Made by adding water to quicklime; limewater is the classic reagent for detecting CO₂ (it turns milky). Also used to treat acidic soil and whitewash walls.',
  '氨水':'Ammonia dissolved in water, pungent and weakly alkaline. Used in fertilizer, cleaners and dyeing.',
  '食盐(氯化钠)':'The most common seasoning and essential for osmotic balance and nerve conduction. Once hard currency (salt monopoly); electrolysis of brine produces chlorine and caustic soda.',
  '氯化钾':'A "low-sodium substitute" for salt and the most important potash fertilizer. Potassium deficiency causes weakness; hospitals use it in IV fluids.',
  '氯化钙':'Strongly hygroscopic; spread on roads in winter to melt ice, and used as a food desiccant and tofu coagulant.',
  '碳酸钠(苏打)':'Commonly "soda ash", the base feedstock for glass, soap, paper and detergent. At home it leavens dough and softens water.',
  '碳酸氢钠(小苏打)':'Mildly alkaline; leavens dough (releases CO₂ when heated), cleans, and neutralizes stomach acid. Add a bit to cola and it foams violently.',
  '硫酸铜':'Blue crystals; in agriculture it makes "Bordeaux mixture" fungicide (for grapes and fruit trees). In labs it tests for reducing sugars; industrially used in copper electrorefining.',
  '硫酸钡':'Nearly insoluble and not absorbed; used as a "barium meal" contrast agent to image the digestive tract under X-ray.',
  '硝酸银':'Light-sensitive; the photosensitive material of early black-and-white photos. Also used to test for chloride ions and to silver-plate.',
  '高锰酸钾':'Deep purple crystals, a strong oxidizer; diluted it becomes disinfectant (for wounds, fruit, fish tanks). Can also start a fire outdoors.',
  '氯化铵':'White crystals, a nitrogen fertilizer (common in rice fields) and a feedstock for dry cells and soldering flux.',
  '碳酸钙(石灰石)':'The main component of limestone, marble, shells and pearls; a feedstock for cement and glass. Also used in calcium supplements and antacids.',
  '硫酸钠':'Commonly "thenardite", a feedstock for detergent, glass and paper. The decahydrate "Glauber’s salt" is used in Chinese medicine as a laxative.',
  '亚硝酸钠':'Used to color and preserve cured meat (the pink of bacon and ham), but carcinogenic in excess and a focus of food-safety regulation.',
  '磷酸二氢钙':'A phosphate fertilizer and animal-feed additive, also a dough leavener (a baking-powder ingredient).',
  '明矾':'Potassium aluminium sulfate dodecahydrate; a flocculant in water treatment (settles turbid impurities) and a traditional leavener for fried dough sticks and vermicelli.',
  '葡萄糖':'The body’s main energy source — "blood sugar" is glucose. Cells respire glucose to release energy; hospitals infuse it directly for energy.',
  '果糖':'The sweetest monosaccharide, abundant in fruit and honey. 1.7× sweeter than sucrose; the main component of high-fructose syrup.',
  '蔗糖(白糖)':'The most common table sugar, extracted from sugarcane and sugar beet — a disaccharide of one glucose plus one fructose. The king of sweeteners and a base food-industry feedstock.',
  '淀粉':'How plants store energy; the main component of rice, wheat and potato. Turning blue with iodine is the classic test; salivary amylase breaks starch down to maltose.',
  '纤维素':'The main component of plant cell walls — cotton, wood and paper are all cellulose. The human body cannot digest it (dietary fiber), but it aids gut motility.',
  '甘油':'Formally glycerol, a viscous sweet liquid; a moisturizer in skincare and toothpaste, and the feedstock of nitroglycerin (explosive and heart medicine share an origin).',
  '尿素':'The end product of protein metabolism and the main component of urine. Also the most-used nitrogen fertilizer, synthesized from CO₂ and ammonia.',
  '甲醇(木精)':'The simplest alcohol and the "poison alcohol" in industrial alcohol — a small amount causes blindness or death. An important feedstock for formaldehyde, plastics and fuel.',
  '甲烷醇(甲醇)':'Methanol — the simplest alcohol and the "poison alcohol" in industrial alcohol; a small amount causes blindness or death. An important feedstock for formaldehyde, plastics and fuel.',
  '甲醛':'A pungent carcinogen; its 40% solution is "formalin" (specimen preservative). Slowly released by building boards and glue — the main source of new-home odor and pollution.',
  '乙醛':'The first metabolite of ethanol in the body, a major cause of hangover. Industrially an intermediate for acetic acid and fragrances.',
  '苯酚':'Commonly "carbolic acid", with a distinctive smell; an early antiseptic (Lister used it for surgical disinfection). Now a feedstock for plastics, aspirin and phenolic resin.',
  '甲酸(甲烷酸)':'The simplest carboxylic acid; the sting of ant and bee bites comes from it (hence "formic acid", from formica = ant). Used as a preservative and in leather tanning.',
  '甲烷酸(甲酸)':'Formic acid — the simplest carboxylic acid; the sting of ant and bee bites comes from it. Used as a preservative and in leather tanning.',
  '聚乙烯(PE)':'The most common plastic — plastic bags, cling film and milk bottles. Light, waterproof and acid-resistant; comes in high-density (hard) and low-density (soft) forms.',
  '聚丙烯(PP)':'Heat-resistant and tough; the material of microwave containers, bottle caps and woven bags. The melt-blown fabric in masks is also mainly PP.',
  '聚氯乙烯(PVC)':'Hard PVC makes pipes, doors and windows; soft PVC makes raincoats, synthetic leather and cable sheaths. Burning releases toxic dioxins, so never burn it.',
  '聚苯乙烯(PS)':'Foamed, it becomes "styrofoam", used for disposable food boxes and insulation. Light but hard to degrade — a classic white pollution.',
  '聚对苯二甲酸乙二醇酯(PET)':'The material of mineral-water and drink bottles, transparent and light. Recycled into clothing (polyester) and carpets.',
  '聚四氟乙烯(特氟龙)':'The "non-stick pan" coating, with extremely low friction and high temperature/corrosion resistance — the "king of plastics". Also used for seals and cable insulation.',
  '尼龙(聚酰胺)':'The first synthetic fiber, strong and wear-resistant; makes stockings, ropes, parachutes and gears. A common fishing-line material too.',
  '橡胶(聚异戊二烯)':'The main component of natural rubber, extremely elastic; makes tires, gloves and rubber bands. Vulcanization greatly increases strength — the lifeblood of the auto industry.',
  '聚碳酸酯(PC)':'Transparent and impact-resistant; makes eyeglass lenses, discs, bulletproof glass and cups. Scratches easily.',
  '石英(二氧化硅)':'The main component of sand, quartz, crystal and agate — the feedstock for glass, optical fiber and chips, and the second most abundant compound in the crust.',
  '金刚石(碳)':'An allotrope of carbon and the hardest natural substance, cutting glass and stone. Polished, it becomes a diamond — the symbol of eternal love, essentially just carbon.',
  '石墨(碳)':'Another form of carbon, conductive and soft; makes pencil lead, electrodes and lubricant. Same pure carbon as diamond, yet one is softest and the other hardest.',
  '石灰石(碳酸钙)':'Extremely widespread in the crust; the feedstock for cement and quicklime, and the cause of karst caves (stalactites) — calcium carbonate dissolved and re-deposited by water.',
  '石膏':'A hydrate of calcium sulfate; plaster of Paris re-solidifies in water, making chalk, plaster statues and medical casting (fracture casts).',
  '氧化铁(铁锈)':'The red rust from iron reacting with oxygen and water — the cause of iron corrosion. Also a source of red pigment (ochre, iron red).',
  '氧化铝(刚玉)':'Corundum is second only to diamond in hardness; gem-grade ruby and sapphire are impurity-containing corundum. Also the feedstock for aluminum smelting.',
  '水玻璃(硅酸钠)':'A viscous liquid used as adhesive, fire retardant and paper hardener, and a soap feedstock. Eggs soaked in water glass stay fresh.',
  '膨润土':'A clay mineral that swells in water; cat litter, drilling mud and foundry binder all rely on its swelling.',
  '甲烷酸甲酯':'Methyl formate, a fruit-scented solvent, also an intermediate for pesticides and fragrances.',
  '乙酸乙酯':'A fruity, volatile solvent common in nail polish, glue and paint. Also a wine flavor compound and food flavoring.',
  '乙二醇':'The main component of car antifreeze, greatly lowering freezing point and raising boiling point. Sweet but highly toxic — ingesting it damages kidneys.',
  '三氯甲烷(氯仿)':'An early anesthetic, now mainly an organic solvent. Decomposes in light into toxic phosgene, so it is stored away from light.',
  '四氯化碳':'Once widely used in dry cleaning and fire extinguishers; banned for destroying the ozone layer and being carcinogenic, now lab solvent only.',
  '二硫化碳':'A volatile liquid with a distinctive smell; an important solvent for rayon and rubber, flammable and explosive.',
  '乙炔':'The simplest alkyne; burns above 3000°C, the fuel for gas welding and cutting. Calcium carbide produces acetylene on contact with water.',
  '乙烯':'One of the most important chemical feedstocks; its output marks a country’s petrochemical level. Also the plant hormone that ripens fruit.',
  '汽油(辛烷)':'Gasoline is mainly a mixture of alkanes like octane; "octane number" measures anti-knock performance. The fuel of internal-combustion engines.',
  '氧化钙(生石灰)':'Made by calcining limestone at high temperature; reacts violently with water to become slaked lime. Used as desiccant, disinfectant and soil conditioner.',
  '氧化镁':'A heat-resistant white powder for refractories (furnace linings) and fireproof board. Burning magnesium turns into magnesium oxide with a dazzling white light.',
  '氧化锌':'A white powder; the material of sunscreen (physical UV filter), baby powder and rubber. Also a zinc-white pigment.',
  '硫化氢':'A toxic gas smelling of rotten eggs, found in natural gas, sewers and swamps. It paralyzes the olfactory nerve, very dangerous.',
  '三氧化硫':'The "precursor" of sulfuric acid; dissolving in water forms sulfuric acid with much heat, a cause of acid rain.',
  '五氧化二磷':'An extremely strong desiccant (one of the strongest), absorbing water vapor from air. Also a feedstock for phosphoric acid.',
  '硝酸钾':'"Saltpeter", a component of black powder. Also a potassium-nitrogen compound fertilizer and firework ingredient.',
  '氯化铁':'An etchant for circuit boards and a water-treatment flocculant. Its solution is brownish yellow and oxidizes copper.',
  '硫酸亚铁':'Green crystals used as a water purifier and fertilizer, and to supplement iron (for anemia).',
  '氧化铜':'Black powder; reducing gases (CO, H₂) reduce it to red copper — a classic school experiment. Also a pigment.',
  '二氧化锰':'Black powder; the depolarizer of dry cells (zinc-manganese batteries) and the catalyst for hydrogen-peroxide decomposition and potassium-chlorate oxygen production.',
  '氯酸钾':'A strong oxidizer; releases oxygen when heated or with MnO₂ catalyst, used in lab oxygen generation, matches and fireworks.',
  '碳酸氢铵':'White-crystal nitrogen fertilizer; decomposes into ammonia and CO₂ when heated, so it must be buried deep. As a leavener it is called "stink powder".',
  '磷酸钙':'The main component of bones and teeth, and a phosphate-fertilizer feedstock. A balanced calcium-phosphorus ratio is vital for bone health.',
  '次氯酸钠(漂白水)':'The main component of 84 disinfectant and bleach, a strong oxidizer. Never mix with toilet cleaner (HCl) — it releases toxic chlorine gas.',
  '硅酸':'A weak, unstable acid that loses water to become silica gel. Color-changing silica-gel desiccant is silicic-acid gel with an indicator.',
  '硼酸':'A weak acid with mild antiseptic action, used in eye drops, skincare, glass and enamel. Also an ingredient in roach bait.',
  '柠檬酸':'The natural acid in citrus fruit, refreshingly sour; a flavor agent in drinks and candy, and a natural descaler.',
  '乳酸':'Produced by muscles after exercise and by yogurt fermentation; an intermediate of sugar metabolism. Also a food acidulant and preservative.',
  '草酸':'An organic acid in spinach and amaranth that binds calcium into calcium oxalate (the main component of kidney stones). Used for rust removal and bleaching.',
  '山梨酸':'A common food preservative (potassium sorbate), low-toxic and effective, widely used for pastries, drinks and pickles.',
  '亚硫酸':'An aqueous solution of sulfur dioxide, a weak acid, a bleach and food preservative (wine and dried fruit).',
  '次氯酸':'A milder and more efficient disinfectant than hypochlorite, safe for fruit, vegetables and baby items — a new-generation eco disinfectant.',
  '二氧化钛(钛白粉)':'The whitest white pigment with extreme hiding power, widely used in paint, coatings, sunscreen and food whitening.',
  '氧化钴':'A cobalt oxide, the source of cobalt-blue pigment, and a battery cathode material and ceramic glaze.',
  '硫化锌':'The matrix material of luminous and fluorescent powder, used in old CRT and fluorescent screens. Also the main component of zinc ore (sphalerite).',
  '氯化镁':'The main component of brine; tofu is curdled with brine (magnesium chloride). Also a de-icer and fire retardant.',
  '硫酸镁(泻盐)':'Commonly "Epsom salt"; taken orally as a laxative and used in foot soaks for swelling. In agriculture it is a magnesium fertilizer.',
  '磷酸氢二钠':'An emulsifier and buffer (pH regulator) in food, and a water softener and detergent builder.',
  '氟化钙(萤石)':'Fluorite is the feedstock for hydrofluoric acid and fluorides, and a steelmaking flux. High-quality fluorite transmits UV, used for optical lenses.',
  '碘化钾':'Iodized salt adds potassium iodide to prevent goiter. Also an ingredient of iodine tincture and anti-radiation drug.',
  '溴化钠':'An early sedative, photographic photosensitive material, and bromine feedstock.',
  '重铬酸钾':'An orange-red strong oxidizer used as oxidant, analytical reagent and leather tanning agent. Carcinogenic; hexavalent chromium is a key environmental concern.',
  '硝酸铵':'An important nitrogen fertilizer and an explosive feedstock (the Tianjin explosion). Can explode under heat or strong impact, stored under strict rules.',
  '磷酸二氢钠':'A food buffer and acidity regulator, also a phosphate-fertilizer feedstock and corrosion inhibitor in water treatment.',
  '碳化钙(电石)':'Commonly "calcium carbide"; produces acetylene gas on contact with water, the fuel for gas welding and old miners’ lamps.',
  '过氧化钠':'A pale-yellow powder that releases oxygen on contact with water or CO₂ — the oxygen supply in submarines and breathing masks.',
  '氯化氢(盐酸气)':'Hydrochloric acid is an aqueous solution of hydrogen chloride. HCl gas is colorless and pungent, forming acid mist in moisture, highly corrosive.',
  '氟气':'The most reactive non-metal, a pale-yellow toxic gas that reacts with almost everything. Used for fluorinated plastics (Teflon) and toothpaste.',
  '氦气':'The lightest noble gas, lighter than air, so helium balloons float. Liquid helium is one of the coldest substances, cooling superconducting magnets (MRI).',
  '氖气':'A noble gas that glows red when electrified — the gas of neon signs and red indicator lights.',
  '氩气':'The most abundant noble gas in air, extremely stable; used as welding shielding gas, bulb fill, and window insulating gas.',
  '氪气':'A noble gas for high-performance bulb fill and lasers (krypton laser). "Krypton" is Superman’s home planet.',
  '氙气':'A noble gas for high-intensity discharge lamps (car xenon headlights), medical anesthesia, and ion thrusters.',
  '一氧化氮':'A "signaling molecule" that dilates blood vessels in the body (the principle of nitroglycerin). An intermediate for nitric acid.',
  '二氧化氮':'A reddish-brown, irritating toxic gas, a cause of car exhaust, acid rain and smog.',
  '磷化氢':'A toxic gas smelling of garlic/rotten fish, produced when phosphides meet water; used to fumigate grain silos.',
  '硅烷':'A silicon-hydrogen compound, the precursor for "chemical vapor deposition" of silicon in chip making; flammable and explosive.',
  '乙烷':'A component of natural gas and oilfield gas, and a feedstock for ethylene and plastics.',
  '丙烷':'The main component of LPG — cooking, heating and barbecue fuel, stored in steel cylinders as "gas cans".',
  '正丁烷':'The fuel of lighters and portable gas canisters; low boiling point, liquefies under pressure — a common fuel gas.',
  '丁二烯':'The core feedstock of synthetic rubber (butadiene and styrene-butadiene rubber) — the lifeblood of the tire industry.',
  '苯乙烯':'The feedstock of polystyrene (styrofoam) and ABS plastic, and a monomer for synthetic rubber.',
  '醋酸纤维素':'The product of cellulose reacting with acetic acid; makes photographic film, cigarette filters, eyeglass frames and fabrics.'
};

Object.assign(MOLECULE_DESC_EN, {});

// ============ 各层科普英文 ============
const LAYER_SCIENCE_EN = {
  atom: {
    title:'What is an atom?',
    plain:'The atom is the smallest unit of an element. Everything around you — water, air, your body — is built from atoms.',
    scale:'Atoms are unimaginably small: if you enlarged an atom to the size of a football stadium, the nucleus at its center would be only the size of a pea. In other words, 99.99% of an atom is empty space.',
    tip:'The red center is the "nucleus"; the small bright dots circling it are "electrons". Tap the nucleus to go inside.'
  },
  nucleus: {
    title:'What is the nucleus?',
    plain:'The nucleus is the "heart" of the atom. Though it occupies only a tiny fraction of the atom, it holds nearly all its mass.',
    scale:'Two kinds of particle are packed tightly inside: red "protons" (positive charge) and blue "neutrons" (no charge).',
    tip:'Tap a proton or neutron to keep going deeper.'
  },
  nucleon: {
    title:'What are protons and neutrons?',
    plain:'Protons and neutrons are collectively called "nucleons" — the bricks that build the nucleus. Protons are positive; neutrons are neutral.',
    detail:'The number of protons decides which element it is — different proton counts mean different elements.',
    tip:'Tap a quark to see what is inside a nucleon.'
  },
  quark: {
    title:'What is a quark?',
    plain:'Quarks are even smaller elementary particles. Each proton or neutron is made of 3 quarks "glued" tightly together.',
    detail:'Quarks are bound by the strong force carried by "gluons". This force is so strong that quarks can hardly ever be separated.',
    tip:'Tap a quark to reach the deepest layer of current theory.'
  },
  string: {
    title:'What is an energy string?',
    plain:'String theory proposes that a quark is not a "point", but a tiny vibrating "string". Different vibration modes correspond to different particles.',
    warn:'Note: string theory is still only a theoretical conjecture and has never been directly confirmed by experiment. The scene below is an imagined picture by scientists, not established fact.'
  }
};


// ============ 太阳系英文（行星数据 + 图文 + 卫星） ============
const PLANET_EN = {
  '水星': { en:'Mercury', dia:'4,879 km', dist:'57.9 million km from the Sun', fact:'Closest to the Sun: 430°C by day, -180°C at night, a year lasts only 88 days.',
    intro:'Mercury is the closest, smallest and fastest planet to the Sun. With no atmosphere to protect it, day-night temperature swings reach 600°C — one of the most extreme places in the solar system.',
    facts:['A Mercury "day" (one full day-night cycle) is longer than its year — rotation 58.6 days vs. orbit 88 days.','Although closest to the Sun, Mercury is not the hottest planet — Venus is (runaway greenhouse).','Mercury has a huge core, over 60% of its volume, possibly stripped of its outer shell by an early impact.'],
    hero: { title:'Mercury full view', desc:'Messenger’s full view of Mercury, covered in craters like the Moon.' } },
  '金星': { en:'Venus', dia:'12,104 km', dist:'108 million km from the Sun', fact:'The hottest planet (465°C), wrapped in a thick CO₂ greenhouse, with an orange-yellow sky.',
    intro:'Venus is Earth’s "evil twin" — similar in size and mass, yet a runaway greenhouse turned it into a 465°C furnace. It is the hottest planet and the only one where "the Sun rises in the west".',
    facts:['Venus rotates in the opposite direction (retrograde), so the Sun rises in the west.','Surface pressure is 92× Earth’s — like 900 meters underwater.','Sulfuric-acid clouds rain "acid rain", but the droplets evaporate before landing.'],
    hero: { title:'Venus full view', desc:'Venus wrapped in thick clouds — the orange-yellow atmosphere hides its surface.' } },
  '地球': { en:'Earth', dia:'12,756 km', dist:'150 million km from the Sun', fact:'The only known planet with life; 71% of its surface is ocean.',
    intro:'Our home, the only known planet in the solar system with life. Liquid water, a suitable atmosphere and a magnetic field make this blue planet uniquely precious.',
    facts:['71% of Earth’s surface is ocean — from space it is a "blue marble".','Earth is the densest planet, thanks to its huge iron-nickel core.','Earth’s magnetic field is a protective umbrella against lethal solar wind and cosmic rays.'],
    hero: { title:'The Blue Marble', desc:'Earth seen from space — a blue planet, 71% ocean.' } },
  '火星': { en:'Mars', dia:'6,792 km', dist:'228 million km from the Sun', fact:'The red desert planet, home to the solar system’s tallest volcano, Olympus Mons (21 km).',
    intro:'Red Mars is Earth’s nearest planetary neighbor and the most explored candidate for a "second home". Evidence shows it was once warm and wet, with rivers and lakes.',
    facts:['Mars is red from iron oxide (rust) in its rocks — hence "the Red Planet".','Mars has the largest dust storms in the solar system, engulfing the whole planet for months.','A Martian "day" is nearly Earth-length (24h 37m) — a reason it suits human settlement.'],
    hero: { title:'Mars full view', desc:'Hubble’s view of Mars, with red surface and white polar caps.' } },
  '木星': { en:'Jupiter', dia:'142,984 km', dist:'779 million km from the Sun', fact:'The giant of the planets, holding 1300 Earths; its Great Red Spot has raged for centuries.',
    intro:'Jupiter is the "giant" of the solar system — 2.5× the mass of all other planets combined and big enough to hold 1300 Earths. It has no solid surface; the whole planet is swirling gas.',
    facts:['Jupiter spins once in under 10 hours — the fastest in the solar system, so it is visibly "flattened".','Jupiter is Earth’s "guardian" — its gravity sucks up many asteroids and comets headed our way.','If Jupiter were 80× more massive, it would ignite fusion and become a star (two suns!).'],
    hero: { title:'Jupiter full view', desc:'Juno’s view of Jupiter, with colorful bands and the Great Red Spot.' } },
  '土星': { en:'Saturn', dia:'120,536 km', dist:'1.43 billion km from the Sun', fact:'Wears a ring of countless ice and rock chunks, averaging only tens of meters thick.',
    intro:'Saturn is the most beautiful planet, wearing a dazzling ring. It has the most moons and the lowest density — if you found a big enough pool, Saturn would float.',
    facts:['Saturn is less dense than water (~0.69 g/cm³) — in theory it would float in a pool.','The ring is hundreds of thousands of km wide but only tens of meters thick — thin as paper.','Saturn’s north pole has a mysterious "hexagon storm" bigger than Earth — still unexplained.'],
    hero: { title:'Saturn full view', desc:'Cassini’s view of Saturn, with its brilliant ring and north-polar hexagon.' } },
  '天王星': { en:'Uranus', dia:'51,118 km', dist:'2.87 billion km from the Sun', fact:'A planet that spins on its side — its axis lies almost in its orbital plane.',
    intro:'Uranus is an ice giant that "rolls on its side", its rotation axis almost lying flat in its orbit. It is the coldest planet and the first discovered by telescope.',
    facts:['Uranus’ axis is tilted 98°, so it "rolls" and its poles take turns facing the Sun.','Uranus is the coldest planet (colder than Neptune), down to -224°C.','Uranus’ moons are all named after Shakespeare and Pope characters.'],
    hero: { title:'Uranus full view', desc:'Voyager 2’s view of Uranus, a pale blue-green, nearly featureless ice giant.' } },
  '海王星': { en:'Neptune', dia:'49,528 km', dist:'4.5 billion km from the Sun', fact:'The farthest planet, with the fastest winds in the solar system: 2,100 km/h.',
    intro:'Neptune is the farthest planet, a deep-blue ice giant and the only one "calculated" rather than observed — predicted by mathematics before it was found.',
    facts:['Neptune was "computed into existence" — mathematicians predicted its position from Uranus’ orbit.','Neptune’s winds reach 2,100 km/h — the fastest in the solar system.','Despite being farthest, Neptune is slightly warmer than Uranus thanks to internal heat.'],
    hero: { title:'Neptune full view', desc:'Voyager 2’s view of Neptune, a deep-blue ice giant.' } }
};

const SUN_EN = {
  fact:'99.86% of the solar system’s mass, shining by nuclear fusion, converting 4 million tons of matter into energy every second for 4.6 billion years.',
  intro:'The Sun is a middle-aged yellow dwarf, holding 99.86% of the solar system’s mass and shining through nuclear fusion in its core. It has burned for 4.6 billion years and will burn for about 5 billion more.',
  facts:['Every second the Sun converts about 4 million tons of matter into energy — like billions of hydrogen bombs a second.','The sunlight you see left the Sun 8 minutes 20 seconds ago.','Light from the Sun’s core takes tens of thousands of years to "squeeze" to the surface, then 8 minutes to Earth.'],
  hero: { title:'The Sun full view', desc:'The Sun seen by NASA’s Solar Dynamics Observatory, with coronal loops and flares.' }
};

// ============ 太阳系图文资料英文（stats 数值 + NASA 图注 + 卫星专题）============
const GALLERY_EN = {
  '水星': {
    stats: { '直径':'4,879 km', '质量':'5.5% of Earth', '公转周期':'88 days', '自转周期':'58.6 days',
      '表面温度':'−180 to 430°C', '大气':'Almost none', '重力':'38% of Earth', '卫星':'0' },
    gallery: [
      { title:'MESSENGER’s first look at Mercury', desc:'NASA’s MESSENGER probe took this first close-up during its 2008 flyby — the first clear view of a Sun-scorched surface packed with craters, strikingly like the Moon.' },
      { title:'Mercury in enhanced color', desc:'A color-enhanced view of Mercury: blue marks younger, low-reflectance material, orange marks volcanic plains — laying bare this small planet’s complex geological history.' }
    ]
  },
  '金星': {
    stats: { '直径':'12,104 km', '质量':'81.5% of Earth', '公转周期':'225 days', '自转周期':'243 days (retrograde)',
      '表面温度':'About 465°C', '大气':'96.5% carbon dioxide', '重力':'90% of Earth', '卫星':'0' },
    gallery: [
      { title:'Magellan radar map', desc:'Venus hides under thick clouds and cannot be photographed directly. NASA’s Magellan used radar to pierce the clouds and map the scorching surface — volcanoes and lava plains everywhere.' },
      { title:'Inside Venus’s clouds', desc:'Venus’s clouds in ultraviolet light, showing a mysterious V-shaped vortex. This sulfuric-acid layer makes Venus the hottest planet in the solar system — hotter than Mercury.' }
    ]
  },
  '地球': {
    stats: { '直径':'12,756 km', '质量':'5.97×10²⁴ kg', '公转周期':'365.25 days', '自转周期':'23 h 56 m',
      '表面温度':'15°C average', '大气':'78% nitrogen + 21% oxygen', '重力':'9.8 m/s²', '卫星':'1 (the Moon)' },
    gallery: [
      { title:'The Blue Marble', desc:'A full view of Earth captured by the Suomi satellite in 2012, with Africa and the Arabian Peninsula clearly visible — the classic portrait of the only home we know to hold life.' }
    ]
  },
  '火星': {
    stats: { '直径':'6,792 km', '质量':'10.7% of Earth', '公转周期':'687 days', '自转周期':'24 h 37 m',
      '表面温度':'−63°C average', '大气':'95% carbon dioxide (thin)', '重力':'38% of Earth', '卫星':'2 (Phobos, Deimos)' },
    gallery: [
      { title:'Curiosity’s selfie', desc:'NASA’s Curiosity rover took this selfie in Gale Crater. Since landing in 2012 it has been drilling and analyzing rocks, hunting for traces of ancient life.' },
      { title:'Olympus Mons', desc:'The tallest volcano in the solar system — Olympus Mons, about 21 km high, two and a half times Everest. Weak gravity and a nearly motionless crust let it keep piling up.' },
      { title:'The red surface of Mars', desc:'Mars is red because its rocks are rich in iron oxide — rust. The dunes and layered rock here record rivers and lakes that existed billions of years ago.' }
    ],
    moons: {
      title:'Phobos & Deimos',
      desc:'Mars’ two moons are small and potato-shaped, thought to be captured asteroids. Phobos is spiraling in at about 1.8 m per century and will one day crash into Mars or shatter into a ring.',
      imgTitle:'Phobos',
      imgDesc:'Phobos seen by the Mars Reconnaissance Orbiter — only about 22 km across, dominated by the striking Stickney crater.'
    }
  },
  '木星': {
    stats: { '直径':'142,984 km', '质量':'318× Earth', '公转周期':'11.9 years', '自转周期':'9 h 56 m (fastest)',
      '表面温度':'About −145°C at cloud tops', '大气':'90% hydrogen + 10% helium', '重力':'2.5× Earth', '卫星':'95' },
    gallery: [
      { title:'Jupiter’s blue clouds', desc:'Clouds near Jupiter’s south pole seen by Juno — swirling bands and storms like an oil painting. Jupiter has no solid surface; the whole planet is churning gas.' },
      { title:'The Great Red Spot', desc:'The most famous storm in the solar system — a giant cyclone that has raged for at least 350 years and could swallow the whole Earth. Juno captured it up close.' },
      { title:'Great Red Spot close-up', desc:'Vortex detail at the edge of the Great Red Spot, where winds reach 430 km/h. Colors are enhanced to reveal the storm’s complex internal circulation.' }
    ],
    moons: {
      title:'The four Galilean moons',
      desc:'The most famous of Jupiter’s 95 moons, first seen by Galileo in 1610 — a discovery that shook the old belief that Earth was the center of the universe.',
      imgTitle:'Europa — an ocean beneath the ice',
      imgDesc:'Europa’s icy shell hides a liquid ocean that may hold twice Earth’s water — widely considered the most likely place in the solar system for extraterrestrial life.'
    }
  },
  '土星': {
    stats: { '直径':'120,536 km', '质量':'95× Earth', '公转周期':'29.5 years', '自转周期':'10 h 42 m',
      '表面温度':'About −178°C at cloud tops', '大气':'96% hydrogen', '重力':'1.07× Earth', '卫星':'146 (most)' },
    gallery: [
      { title:'Rings and the polar vortex', desc:'Cassini’s view of Saturn — the rings sharp as a blade, the north-polar hexagon clearly visible. The rings are countless chunks of ice and rock, on average only tens of meters thick.' },
      { title:'Mini-jets in the F ring', desc:'In Saturn’s outermost F ring, Cassini caught "mini-jets" — avalanches stirred up as small moons plough through the ring, proof that the rings are a dynamic, living system.' },
      { title:'Saturn in infrared', desc:'In infrared the temperature and composition of Saturn’s rings stand out. Different colors mark different regions, revealing rings made of almost pure water ice.' }
    ],
    moons: {
      title:'Titan',
      desc:'The only moon with a thick atmosphere, and larger than Mercury. It has lakes and rivers of liquid methane, and its air resembles early Earth — scientists call it a "time capsule".',
      imgTitle:'Titan and its orange haze',
      imgDesc:'Cassini’s view of Titan wrapped in orange haze. In 2017 Cassini ended its mission by diving into Saturn’s atmosphere, leaving behind a treasure trove of data.'
    }
  },
  '天王星': {
    stats: { '直径':'51,118 km', '质量':'14.5× Earth', '公转周期':'84 years', '自转周期':'17 h 14 m',
      '表面温度':'About −224°C (coldest)', '大气':'Hydrogen + helium + methane', '重力':'89% of Earth', '卫星':'28' },
    gallery: [
      { title:'Voyager 2 at Uranus', desc:'In 1986 Voyager 2 made the only flyby of Uranus, capturing this almost featureless ice giant. It "rolls on its side" — its rotation axis is tilted 98°.' },
      { title:'A new view from Webb', desc:'The James Webb Space Telescope imaged Uranus in infrared, with its rings and polar cap clearly visible — the first time the ring system has been seen so clearly.' }
    ]
  },
  '海王星': {
    stats: { '直径':'49,528 km', '质量':'17× Earth', '公转周期':'165 years', '自转周期':'16 h 6 m',
      '表面温度':'About −214°C', '大气':'Hydrogen + helium + methane', '重力':'1.14× Earth', '卫星':'16' },
    gallery: [
      { title:'Voyager 2 at Neptune', desc:'In 1989 Voyager 2 flew past Neptune and captured this deep-blue ice giant, home to the fastest winds in the solar system at 2,100 km/h.' },
      { title:'Triton', desc:'Neptune’s largest moon and the only large moon in the solar system that orbits backwards — opposite to Neptune’s spin — and is slowly being dragged to its doom by tides.' }
    ]
  },
  '太阳': {
    stats: { '直径':'1.39 million km', '质量':'330,000× Earth', '表面温度':'About 5,500°C',
      '核心温度':'15 million°C', '年龄':'About 4.6 billion years', '类型':'Yellow dwarf', '占比':'99.86% of the solar system’s mass' },
    gallery: [
      { title:'Solar Dynamics Observatory', desc:'The Sun seen by NASA’s SDO in ultraviolet, with coronal loops and flares. Every second the Sun converts 4 million tons of matter into energy.' },
      { title:'A solar flare', desc:'A violent flare erupting from the Sun’s surface, releasing as much energy as billions of hydrogen bombs. Such eruptions drive the solar wind, which can disrupt communications and power grids on Earth.' }
    ]
  }
};

// ============ 分子实物图 caption 英文 ============
const MOLECULE_IMG_CAP_EN = {
  '水':'A glass of clean water — the source of life, about 70% of the human body.',
  '食盐(氯化钠)':'Table salt — the oldest seasoning, once hard currency.',
  '蔗糖(白糖)':'Sugar cubes — sucrose extracted from sugarcane and beet.',
  '葡萄糖':'Honey is rich in glucose and fructose, the body’s direct energy source.',
  '乙醇(酒精)':'Medical alcohol — 75% concentration kills germs best.',
  '乙酸(醋)':'Vinegar — an aqueous solution of acetic acid, the kitchen seasoning.',
  '碳酸氢钠(小苏打)':'Baking soda — a versatile leavener, cleaner and deodorizer.',
  '金刚石(碳)':'Diamond — pure carbon, just packed especially tight.',
  '石墨(碳)':'Graphite — also pure carbon, yet one soft and one hard.',
  '石英(二氧化硅)':'Quartz crystal — the main component of sand and crystal.',
  '氧化铁(铁锈)':'Rust — the product of iron reacting with oxygen and water.',
  '碳酸钙(石灰石)':'Limestone — the component of shells, marble and stalactites.',
  '汽油(辛烷)':'Gasoline — internal-combustion fuel, mainly octane.',
  '氢氧化钠(烧碱)':'Soap — the product of saponifying fat with caustic soda.',
  '硫酸铜':'Blue vitriol — the blue crystals of copper sulfate.',
  '高锰酸钾':'Potassium permanganate — purple crystals, a disinfectant when diluted.',
  '次氯酸钠(漂白水)':'84 disinfectant — sodium hypochlorite solution, disinfects and bleaches.',
  '过氧化氢(双氧水)':'Hydrogen peroxide — wound disinfectant and bleach.',
  '二氧化碳':'Dry ice — solid CO₂, subliming into white fog.',
  '甲烷':'Gas stove — methane burns with a blue flame.',
  '淀粉':'Rice — starch is the energy source of staple food.',
  '纤维素':'Cotton — nearly pure cellulose, a textile raw material.',
  '聚乙烯(PE)':'Plastic bags — polyethylene, the most common plastic.',
  '聚对苯二甲酸乙二醇酯(PET)':'Drink bottles — PET plastic, recyclable into clothing.',
  '橡胶(聚异戊二烯)':'Tires — the main product of natural rubber.',
  '尼龙(聚酰胺)':'Nylon rope — a high-strength synthetic fiber.',
  '甘油':'Glycerin — a moisturizer common in skincare.',
  '柠檬酸':'Lemon — a natural source of citric acid, refreshingly sour.',
  '碘化钾':'Iodized salt — adds iodine to prevent goiter.',
  '石膏':'Gypsum — the material of chalk and plaster statues.',
  '明矾':'Alum crystals — a traditional water purifier and dough leavener.',
  '尿素':'Urea — the most-used nitrogen fertilizer.',
  '氯化镁':'Tofu — curdled with brine (magnesium chloride).',
  '氯气':'Swimming pool — disinfected with chlorine or hypochlorite.',
  '二氧化钛(钛白粉)':'White paint — titanium dioxide is the whitest pigment.',
  '氧气':'Scuba tank — compressed oxygen for underwater breathing.',
  '氮气':'Nitrogen tank — an inert gas, used to nitrogen-flush food.',
  '一氧化碳':'Car exhaust — carbon monoxide is the culprit of gas poisoning.',
  '硫酸':'Car battery — filled with dilute sulfuric acid.',
  '盐酸':'Toilet cleaner — contains hydrochloric acid; never mix with bleach.',
  '硝酸':'Fertilizer — nitric acid is a feedstock for fertilizer and explosives.',
  '氨气':'Ammonia — pungent, a cleaner ingredient.',
  '二氧化硫':'Dried fruit — sulfur dioxide preserves color.',
  '臭氧':'Ozone generator — ozone sterilizes and disinfects.',
  '丙酮':'Nail polish remover — acetone is the main ingredient.',
  '苯':'Plastic — benzene is a feedstock for plastics and dyes.',
  '甲醛':'Plywood — formaldehyde slowly releases, a new-home pollutant.',
  '苯酚':'Aspirin — phenol is one of its synthesis precursors.',
  '硝酸银':'Silver mirror — silver nitrate for silvering and mirror reactions.',
  '碳酸钠(苏打)':'Soda ash — a feedstock for glass and detergent.',
  '氧化钙(生石灰)':'Quicklime — releases heat in water, used as desiccant.',
  '硫酸镁(泻盐)':'Epsom salt — foot soak and laxative.',
  '聚氯乙烯(PVC)':'PVC pipes — rigid polyvinyl chloride.',
  '聚苯乙烯(PS)':'Styrofoam — made by foaming polystyrene.',
  '聚碳酸酯(PC)':'Discs — made of polycarbonate.',
  '聚四氟乙烯(特氟龙)':'Non-stick pan — Teflon coating.',
  '乙二醇':'Antifreeze — ethylene glycol greatly lowers freezing point.',
  '乙炔':'Gas torch — acetylene burns above 3000°C.'
};

// ============ UI 文案 ============
const UI_EN = {
  '源起': 'Origin',
  '右侧选一个元素': 'Pick an element on the right',
  '探索它的微观世界': 'and explore its micro world',
  '原子': 'Atom',
  '常见物质分子式': 'Common Molecules',
  '太阳系': 'Solar System',
  '右侧选一种物质': 'Pick a substance on the right',
  '查看它的 3D 球棍模型': 'and view its 3D ball-stick model',
  '元素': 'Element',
  '第 X 号元素': 'Element No.',
  '玻尔模型': 'Bohr model',
  '电子云': 'Electron cloud',
  '周期表': 'Periodic Table',
  '元素周期表': 'Periodic Table',
  '点元素查看 · 左右滑动': 'Tap to view · swipe sideways',
  '名字来源': 'Name origin',
  '质子': 'Proton',
  '中子': 'Neutron',
  '个': '',
  '层': 'shell',
  '单指拖动旋转 · 双指缩放放大 · ': 'Drag to rotate · pinch to zoom · ',
  '点原子核看下一层 →': 'tap the nucleus to go deeper →',
  '一种化学元素，是构成物质的基本材料之一。': 'A chemical element, one of the basic building blocks of matter.',
  '原子核': 'Nucleus',
  '第 2 层': 'Layer 2',
  '红色＝质子（正电），蓝色＝中子（不带电）。它们挤在一起，由「强力」牢牢束缚。': 'Red = proton (positive), blue = neutron (neutral). They are packed together and bound by the strong force.',
  '点一个质子或中子，继续往里看 →': 'Tap a proton or neutron to keep going →',
  '第 3 层': 'Layer 3',
  '上夸克 u': 'Up quark u',
  '下夸克 d': 'Down quark d',
  '上夸克 up': 'Up quark',
  '下夸克 down': 'Down quark',
  '这个': 'This',
  '由 3 个夸克组成': 'is made of 3 quarks',
  '点一个夸克，进入最深处 →': 'Tap a quark to reach the deepest layer →',
  '一维能量弦': 'One-dimensional energy string',
  '的最深处': 'deepest layer',
  '⚠ 理论推论 · 尚未证实': '⚠ Theoretical conjecture · not yet confirmed',
  '能量弦': 'Energy string',
  '第 5 层 · 最深处': 'Layer 5 · deepest',
  '不同的振动方式，就「变」出不同的粒子——就像一根弦弹不同音符。': 'Different vibration modes "become" different particles — like a string playing different notes.',
  '⚠': '⚠',
  '分子': 'Molecule',
  '分子式': 'Formula',
  '分类': 'Category',
  '单指拖动旋转 · 双指缩放': 'Drag to rotate · pinch to zoom',
  '搜索…': 'Search...',
  '无匹配': 'No match',
  '恒星': 'Star',
  '八大行星': 'Planets',
  '太阳': 'Sun',
  '行星': 'Planet',
  '太阳系 · Solar System': 'Solar System',
  '八大行星绕太阳公转 · 点行星看特写': 'Eight planets orbit the Sun · tap a planet for details',
  '左右滑动控制转速 · 上下调视角 · 双指缩放 · ': 'Swipe sideways for speed · up/down for angle · pinch to zoom · ',
  '点星球看它和卫星 →': 'tap a planet for its moons →',
  '单指旋转球体 · 双指缩放 · ': 'Drag to rotate · pinch to zoom · ',
  '下滑看 NASA 图文资料 ↓': 'scroll down for NASA gallery ↓',
  'NASA 真实照片': 'NASA photo',
  '💡 你知道吗': '💡 Did you know?',
  '关键知识点': 'Key points',
  '无卫星': 'No moons',
  '无卫星': 'No moons'
};

// ============ 太阳系 stats 标签英文 ============
const STATS_KEY_EN = {
  '直径':'Diameter', '质量':'Mass', '公转周期':'Orbital period', '自转周期':'Rotation period',
  '表面温度':'Surface temp', '大气':'Atmosphere', '重力':'Gravity', '卫星':'Moons',
  '核心温度':'Core temp', '年龄':'Age', '类型':'Type', '占比':'Share'
};

// ============ 语言应用：切换后重渲染当前界面 ============
function applyLanguage() {
  document.body.classList.toggle('lang-en', LANG === 'en');
  // 更新底部栏标签
  const bbLabels = {
    'bb-element-label': currentElement ? (LANG==='en' ? (ELEMENT_NAME_EN[currentElement.symbol]||currentElement.name) + ' ' + currentElement.symbol : currentElement.name + ' ' + currentElement.symbol) : t('原子','Atom'),
    'bb-molecules-label': t('常见物质分子式','Common Molecules'),
    'bb-solar-label': t('太阳系','Solar System'),
    'bb-true-label': t('真实比例','True Scale')
  };
  document.getElementById('bb-element-label').textContent = bbLabels['bb-element-label'];
  document.getElementById('bb-molecules-label').textContent = bbLabels['bb-molecules-label'];
  const bsl = document.getElementById('bb-solar-label'); if (bsl) bsl.textContent = bbLabels['bb-solar-label'];
  const btl = document.getElementById('bb-true-label'); if (btl) btl.textContent = bbLabels['bb-true-label'];

  // 更新语言按钮文字（含右侧栏三个竖排键的小标签）
  const ltxt = document.getElementById('lang-btn-txt');
  if (ltxt) ltxt.textContent = (LANG==='en') ? '中' : 'EN';
  else { const lb = document.getElementById('lang-btn'); if (lb) lb.textContent = (LANG==='en') ? '中' : 'EN'; }
  if (typeof updateLangBtn === 'function') updateLangBtn();

  // 根据当前状态重渲染
  if (currentMode === 'solar') {
    // 太阳系：重渲染（行星详情则保持当前行星）
    if (solarMode === 'planet' && currentSolarBody) {
      openPlanetDetail(currentSolarBody);
    } else {
      openSolarView(currentSolarBody || null);
    }
  } else if (currentMode === 'molecule') {
    openMoleculeList();
    if (currentMolecule) openMolecule(currentMolecule);
  } else {
    // 元素模式
    if (currentElement) {
      startAtomView(currentElement);
    } else {
      document.getElementById('welcome').innerHTML = `
        <div class="welcome-title">${t('源起','Origin')}</div>
        <div class="welcome-sub">${t('右侧选一个元素','Pick an element on the right')}<br>${t('探索它的微观世界','and explore its micro world')}</div>
      `;
    }
    buildTable();
  }

  // 隐私页跟随语言刷新（privacy.js 未加载时跳过）
  const pv = document.getElementById('privacy-modal');
  if (pv && pv.classList.contains('show') && typeof showPrivacy === 'function') showPrivacy(LANG);
}

// ============ 辅助：取元素显示名 ============
function elName(el) {
  return LANG==='en' ? (ELEMENT_NAME_EN[el.symbol] || el.name) : el.name;
}
// 取元素用途/来源
function elFun(el) {
  if (LANG==='en') {
    const e = ELEMENT_FUN_EN[el.number];
    return e ? { use: e.use, origin: e.origin } : { use: el.name, origin: '' };
  }
  const f = ELEMENT_FUN[el.number];
  return f ? { use: f.use, origin: f.origin } : { use: '', origin: '' };
}
// 取分子显示名
function molName(m) {
  return LANG==='en' ? (MOLECULE_NAME_EN[m.name] || m.name) : m.name;
}
// 取分子分类
function molCat(cat) {
  return LANG==='en' ? (MOLECULE_CAT_EN[cat] || cat) : cat;
}
