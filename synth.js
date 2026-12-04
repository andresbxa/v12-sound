/* =====================================================================
   synth.js — Motor V12 atmosférico sintetizado (sin grabaciones)

   Hay dos motores (ENGINE_PRESETS, más abajo): 'v12' (V12 atmosférico) y
   'urus' (V8 4.0 biturbo de cigüeñal cruzado). El preset solo cambia los
   valores que difieren de V12_PARAMS.

   Cómo funciona, en una línea: 12 cilindros disparan pulsos de presión
   en el orden de encendido real de un V12 a 60°; cada bancada (6 cil.)
   tiene su propio escape modelado con "guías de onda" (líneas de retardo
   con reflexiones = tubos), un silenciador con válvula y una salida.
   Encima van la admisión, el ruido mecánico y el petardeo.

   Este mismo archivo sirve de AudioWorklet (hilo de audio) y, si el
   navegador no lo soporta, de ScriptProcessor (se carga con <script>).

   AFINAR EN VIVO: con el motor arrancado, en la consola del navegador:
       v12.tune({ pops: 1, idleCov: 0.25 })
   Los cambios de tubos/filtros se aplican al momento. Cuando te guste,
   copia los valores aquí abajo en V12_PARAMS.
   ===================================================================== */

const V12_PARAMS = {
  /* ── MOTOR ─────────────────────────────────────────────────────── */
  // Orden de encendido (Lamborghini L539). 1–6 = bancada izquierda,
  // 7–12 = derecha. Alterna bancadas: cada una dispara cada 120°.
  firingOrder: [1, 7, 4, 10, 2, 8, 6, 12, 3, 9, 5, 11],
  // Fuerza relativa de cada cilindro (1 = media). Las diferencias crean
  // los "medios órdenes": el retumbe grave e irregular del ralentí.
  // Más dispersión = motor más "lumpy"/agresivo; todo a 1 = turbina lisa.
  cylAmp: [1.00, 0.93, 1.06, 0.90, 1.04, 0.96, 0.99, 0.91, 1.07, 0.94, 0.97, 1.03],
  // Desfase de encendido por cilindro, en grados de cigüeñal. Mismo efecto
  // que cylAmp pero en el tiempo: da textura a bajas vueltas.
  cylTiming: [0, 1.6, -1.0, 0.7, -1.3, 0.9, -0.6, 1.2, -0.8, 0.5, 1.1, -1.2],
  // Variación aleatoria de cada combustión (0.16 = ±16 %) en ralentí y a
  // plena carga. Ralentí alto = irregular y vivo; highCov bajo = grito limpio.
  idleCov: 0.18,
  highCov: 0.025,
  // Deriva lenta de vueltas en ralentí (rpm). Es el "pom-pom-pom" que
  // sube y baja solo. 0 = ralentí clavado.
  idleWander: 26,

  /* ── PULSO DE ESCAPE (la "nota" de cada explosión) ──────────────── */
  // Grados de cigüeñal que tarda el pulso en llegar a su pico. Menos =
  // ataque más seco y brillante (más agudos); más = más redondo.
  pulseRise: 15,
  // Grados de caída del pulso. Más = notas más gordas y largas.
  pulseDecay: 48,
  // Límites en milisegundos para que en ralentí el pulso no sea un "blub"
  // demasiado blando (a pocas rpm un grado dura mucho).
  riseMaxMs: 1.3,
  decayMaxMs: 4.5,
  // Ruido de combustión dentro de cada pulso: aspereza/"rasgado".
  // 0 = tono puro de órgano; 0.6 = muy rasposo.
  pulseNoise: 0.32,
  // Fuerza de los pulsos con el gas cerrado (retención). 0.1–0.2.
  overrun: 0.26,
  // Carga mínima de combustión en ralentí (el motor quema para mantenerse
  // vivo aunque no pises). Más = ralentí más gordo y presente.
  idleLoad: 0.28,

  /* ── ESCAPE (resonancias fijas = lo que hace que suene "a tubo") ── */
  // Velocidad del sonido en el gas caliente (m/s). Subirla = todas las
  // resonancias del escape más agudas.
  gasSpeed: 530,
  // Longitud de los colectores de cada bancada (m). Cada uno se modela con
  // dos tubos (L y L×1.07) para imitar primarios de distinta longitud.
  // Longitud ↑ = timbre más grave. Diferencias entre bancadas = más ancho.
  headerLen: [0.92, 0.98],
  // Reflexión al final del colector (−1…1). Más magnitud = más resonante/
  // metálico. Negativo = extremo abierto (lo normal).
  headerRefl: -0.58,
  // Cola de escape (m) y su reflexión. Da el "rasgado" de salida.
  tailLen: [0.57, 0.63],
  tailRefl: -0.45,
  // Pérdidas dentro de los tubos (0…0.95). Más = reflexiones más apagadas.
  pipeDamp: 0.32,
  // Silenciador: frecuencia de corte con la válvula cerrada y abierta (Hz).
  // Cerrada = grave y educado; abierta = el grito.
  mufflerClosedHz: 420,
  mufflerOpenHz: 3400,
  // Volumen relativo con la válvula cerrada.
  closedLevel: 1.7,
  // Resonancia de la caja del silenciador ("boom" grave) y su nivel.
  boomHz: 82,
  boomLevel: 0.45,
  // Válvula de escape automática: se abre por encima de estas rpm o con
  // más carga que esta. valveMode: 0 = auto, 1 = siempre abierta, 2 = cerrada.
  valveOpenRpm: 3800,
  valveOpenLoad: 0.6,
  valveMode: 0,

  /* ── ADMISIÓN (crece con la carga) ─────────────────────────────── */
  // Nivel general del "aspirado" (aire entrando por las trompetas).
  intakeLevel: 0.55,
  // Resonancias de la admisión: plenum (grave), trompetas (medio) y el
  // "aullido" agudo que aparece arriba de vueltas.
  intakePlenumHz: 190,
  intakeRunnerHz: 560,
  intakeHowlHz: 1350,

  /* ── PETARDEO / BURBUJEO al soltar gas ─────────────────────────── */
  // Cantidad global (0 = nada, 1 = mucho). El deslizador de la app la cambia.
  pops: 0.6,
  // Por debajo de estas rpm no petardea.
  popMinRpm: 2500,
  // Probabilidad de que un petardo sea un "BANG" grande y no un chisporroteo.
  popBigChance: 0.16,
  // Volumen de los petardos.
  popLevel: 0.26,
  // Segundos que dura la "tormenta" de petardos justo después de levantar.
  popBurst: 1.4,

  /* ── CAMBIO DE MARCHA ──────────────────────────────────────────── */
  // Corte de encendido al subir marcha (ms). Más = cambio más brusco.
  shiftCutMs: 75,
  // Volumen del "crack" del cambio.
  crackLevel: 0.75,

  /* ── MECÁNICO ──────────────────────────────────────────────────── */
  // Tic-tic de la distribución (48 válvulas). Muy bajo; se nota en ralentí.
  mechLevel: 0.035,

  /* ── SALIDA ────────────────────────────────────────────────────── */
  // Separación estéreo de las dos bancadas (0 = mono, 0.5 = máxima).
  stereoWidth: 0.3,
  // Ganancia final y saturación suave (más drive = más sucio/comprimido).
  outGain: 0.34,
  drive: 1.3,
  // Compensación de volumen: a bajas rpm hay pocos pulsos y suena flojo.
  // 0 = sin compensar, 1 = mismo volumen a cualquier rpm.
  levelComp: 0.5,

  /* ── RÉGIMEN ───────────────────────────────────────────────────── */
  // Vueltas máximas del motor: sirve para escalar la admisión y el turbo.
  maxRpm: 9000,

  /* ── TURBO (solo motores turbo; 0 = atmosférico) ───────────────── */
  turbo: 0,
  // Rpm a partir de las que el turbo empieza a soplar de verdad.
  spoolRpm: 2000,
  // Segundos que tarda en cargar presión (el "lag"). Más = más perezoso.
  spoolTime: 0.45,
  // Frecuencia del silbido del turbo: [con poca presión, a tope] en Hz.
  whistleHz: [2200, 7200],
  // Volumen del silbido (y del soplido del eje del turbo).
  whistleLevel: 0.3,
  // Volumen del "pssshh" de la válvula de descarga al levantar el pie.
  bovLevel: 1.2,
};

/* Presets de motor: solo lo que cambia respecto a V12_PARAMS. */
const ENGINE_PRESETS = {
  v12: {},
  urus: {
    // V8 cigüeñal cruzado (Audi/Lamborghini 4.0 TFSI). 1–4 bancada derecha,
    // 5–8 izquierda. Cada bancada dispara a intervalos DESIGUALES
    // (180°-270°-180°-90°): de ahí sale el borboteo típico del V8.
    firingOrder: [1, 5, 4, 8, 6, 3, 7, 2],
    bankOf: [0, 0, 0, 0, 1, 1, 1, 1],
    cylAmp: [1.00, 0.94, 1.05, 0.92, 1.03, 0.96, 0.99, 0.93],
    cylTiming: [0, 1.5, -1.0, 0.7, -1.2, 0.9, -0.6, 1.1],
    idleCov: 0.15, highCov: 0.035, idleWander: 18, idleLoad: 0.32,
    // Los turbos "comen" el filo de los pulsos: más redondos y graves.
    pulseRise: 22, pulseDecay: 62, riseMaxMs: 1.8, decayMaxMs: 6.5, pulseNoise: 0.42,
    overrun: 0.24,
    // Colectores cortos (turbos en la V) y escape largo de SUV.
    headerLen: [0.62, 0.66], headerRefl: -0.5, tailLen: [0.88, 0.95], tailRefl: -0.5, pipeDamp: 0.42,
    mufflerClosedHz: 320, mufflerOpenHz: 2300, closedLevel: 1.9, boomHz: 68, boomLevel: 0.65,
    valveOpenRpm: 3000, valveOpenLoad: 0.5,
    // La admisión se oye poco (va por los turbos).
    intakeLevel: 0.25, intakeRunnerHz: 480, intakeHowlHz: 1100,
    popMinRpm: 2200, popBigChance: 0.24, popLevel: 0.3, popBurst: 1.8,
    shiftCutMs: 55, crackLevel: 0.5,
    stereoWidth: 0.28, outGain: 0.42, levelComp: 0.55,
    maxRpm: 7000,
    turbo: 1, spoolRpm: 1900, spoolTime: 0.45, whistleHz: [2200, 7200], whistleLevel: 0.3, bovLevel: 1.2,
  },
};

/* ---------------------------------------------------------------- */

class BQ { // biquad RBJ: 'lp' paso bajo, 'bp' paso banda (0 dB en el pico)
  constructor(type, f, q, sr) { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(type, f, q, sr); }
  set(type, f, q, sr) {
    const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, c = Math.cos(w), s = Math.sin(w), a = s / (2 * q);
    let b0, b1, b2;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; } else { b0 = a; b1 = 0; b2 = -a; }
    const a0 = 1 + a;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = -2 * c / a0; this.a2 = (1 - a) / a0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y;
  }
}

class Pipe { // tubo = línea de retardo de ida y vuelta con reflexión amortiguada
  constructor(len, c, refl, damp, sr) {
    this.n = Math.max(2, Math.round(2 * len / c * sr)); this.b = new Float32Array(this.n);
    this.i = 0; this.g = refl; this.d = damp; this.lp = 0;
  }
  run(x) {
    const o = this.b[this.i];
    this.lp = o + (this.lp - o) * this.d;
    const y = x + this.g * this.lp;
    this.b[this.i] = y; if (++this.i >= this.n) this.i = 0;
    return y;
  }
}

class V12Synth {
  constructor(sr, params) {
    this.sr = sr;
    this.p = Object.assign({}, V12_PARAMS, params || {});
    this.rpm = 0; this.rpmT = 0; this.load = 0; this.loadT = 0; this.cutT = 0; this.body = 1; this.bodyT = 1;
    this.crank = 0; this.next = 0; this.cycleBase = 0;
    this.s = 0x9e3779b9 | 0;
    this.wander = 0; this.wanderT = 0; this.wanderN = 0;
    this.valve = 0; this.liftT = 99; this.wasLoaded = false;
    this.shiftT = 0; this.sched = [];
    this.inEnv = 0; this.mEnv = 0;
    this.nzA = 0; this.nzB = 0; this.nzI = 0;
    this.dc = [[0, 0], [0, 0]];
    this.boost = 0; this.shaft = 0; this.wph = 0; this.bovEnv = 0; this.bovArmed = false; this.tc = 0;
    this.build();
  }

  /* recrea tubos y filtros (al empezar y al afinar con tune()) */
  build() {
    const p = this.p, sr = this.sr;
    const n = this.n = p.firingOrder.length;
    this.next %= n;
    this.angles = p.firingOrder.map((cyl, j) => j * 720 / n + (p.cylTiming[cyl - 1] || 0));
    this.nextAngle = this.cycleBase + this.angles[this.next];
    this.banks = [0, 1].map(b => ({
      pulses: [], pops: [],
      h1: new Pipe(p.headerLen[b], p.gasSpeed, p.headerRefl, p.pipeDamp, sr),
      h2: new Pipe(p.headerLen[b] * 1.07, p.gasSpeed, p.headerRefl, p.pipeDamp, sr),
      tail: new Pipe(p.tailLen[b], p.gasSpeed, p.tailRefl, p.pipeDamp, sr),
      mc: new BQ('lp', p.mufflerClosedHz, 0.7, sr),
      mo: new BQ('lp', p.mufflerOpenHz, 0.8, sr),
      boom: new BQ('bp', p.boomHz, 1.6, sr),
      x1: 0,
    }));
    this.ip = new BQ('bp', p.intakePlenumHz, 3, sr);
    this.ir = new BQ('bp', p.intakeRunnerHz, 4, sr);
    this.ih = new BQ('bp', p.intakeHowlHz, 2.5, sr);
    this.mech = new BQ('bp', 3600, 3, sr);
    this.wbq = new BQ('bp', 3000, 8, sr);   // soplido del turbo
    this.bbq = new BQ('bp', 1800, 1.4, sr); // válvula de descarga
  }

  tune(obj) { Object.assign(this.p, obj); this.build(); }
  /* cambia de motor: parte de V12_PARAMS + preset + ajustes extra */
  setPreset(name, extra) { this.p = Object.assign({}, V12_PARAMS, ENGINE_PRESETS[name] || {}, extra || {}); this.build(); }

  set(rpm, load, cut, body) { this.rpmT = rpm; this.loadT = load; this.cutT = cut ? 1 : 0; if (body != null) this.bodyT = body; }

  /* "crack" del cambio: corte de encendido + explosión en el escape */
  shift() {
    const sr = this.sr, p = this.p;
    this.shiftT = p.shiftCutMs / 1000;
    const t0 = Math.round(0.018 * sr);
    this.sched.push({ t: t0, bank: 0, A: p.crackLevel, tau: 0.014 });
    this.sched.push({ t: t0 + Math.round(0.0027 * sr), bank: 1, A: p.crackLevel * 0.9, tau: 0.012 });
    for (let k = 0; k < 3; k++) this.sched.push({ t: t0 + Math.round((0.03 + this.rnd() * 0.09) * sr), bank: k & 1, A: p.crackLevel * (0.15 + 0.25 * this.rnd()), tau: 0.002 + 0.004 * this.rnd() });
  }

  rnd() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x; return (x >>> 0) / 4294967296; }
  gauss() { return (this.rnd() + this.rnd() + this.rnd() + this.rnd() - 2) * 1.73; }

  spawnPop(bank, big) {
    const p = this.p, sr = this.sr, r = this.rnd();
    const A = big ? p.popLevel * (0.6 + 0.8 * r * r) : p.popLevel * (0.08 + 0.22 * r);
    const tau = big ? 0.005 + 0.011 * this.rnd() : 0.0007 + 0.0018 * this.rnd();
    this.banks[bank].pops.push({ age: 0, A, rs: 0.00015 * sr, dk: Math.exp(-1 / (tau * sr)), e: 0, ph: 0, f: (55 + 70 * this.rnd()) / sr, big });
  }

  /* un cilindro explota */
  fire(degPerSec, idleF) {
    const p = this.p, sr = this.sr, cyl = p.firingOrder[this.next], bank = p.bankOf ? p.bankOf[cyl - 1] : (cyl <= this.n / 2 ? 0 : 1);
    const L = Math.max(this.load, p.idleLoad * idleF);
    const cut = this.shiftT > 0 || this.cutT > 0.5;
    let comb = cut ? 0.035 : p.overrun + (1 - p.overrun) * Math.pow(L, 0.85);
    if (p.turbo) comb *= 0.8 + 0.4 * this.boost; // con presión, explosiones más fuertes
    const cov = p.highCov + (p.idleCov - p.highCov) * Math.max(idleF, (1 - L) * 0.35);
    let A = comb * (p.cylAmp[cyl - 1] || 1) * Math.max(0, 1 + cov * this.gauss());
    if (!cut && L < 0.1 && this.rnd() < 0.15 * (1 - L / 0.1)) A *= 0.25; // fallos en retención = burbujeo
    const rise = p.pulseRise * (1.25 - 0.5 * L);
    const rs = Math.max(2, Math.min(rise / degPerSec, p.riseMaxMs / 1000) * sr);
    const ds = Math.max(2, Math.min(p.pulseDecay / degPerSec, p.decayMaxMs / 1000) * sr);
    const b = this.banks[bank];
    if (b.pulses.length < 6) b.pulses.push({ age: 0, A, rs, dk: Math.exp(-1 / ds), e: 1, len: rs + ds * 7 });
    this.inEnv = 1; this.mEnv = 1;

    // petardeo: gas cerrado + vueltas altas → combustiones en el escape
    const rpm = this.rpm;
    if (p.pops > 0 && rpm > p.popMinRpm) {
      let prob = 0;
      if (cut && this.shiftT <= 0) prob = 0.05 * p.pops; // limitador
      else if (!cut && L < 0.15) {
        const over = 1 - L / 0.15, rpmF = Math.min(1, (rpm - p.popMinRpm) / 2500);
        const liftF = 0.3 + 1.7 * Math.exp(-this.liftT / p.popBurst);
        prob = 0.085 * p.pops * over * rpmF * liftF;
      }
      if (this.rnd() < prob) this.spawnPop(bank, this.rnd() < p.popBigChance);
    }
  }

  /* genera n muestras estéreo */
  process(outL, outR) {
    const p = this.p, sr = this.sr, n = outL.length;
    const kr = 1 - Math.exp(-1 / (sr * 0.02)), kl = 1 - Math.exp(-1 / (sr * 0.03)), kb = 1 - Math.exp(-1 / (sr * 0.2));
    const kv = 1 - Math.exp(-1 / (sr * 0.25)), kw = 1 - Math.exp(-1 / (sr * 0.09));
    const kin = Math.exp(-1 / (sr * 0.004)), km = Math.exp(-1 / (sr * 0.0004));
    const w = p.stereoWidth;
    const ku = 1 - Math.exp(-1 / (sr * p.spoolTime)), kd = 1 - Math.exp(-1 / (sr * 0.12)), ks = 1 - Math.exp(-1 / (sr * 0.5)), kbov = Math.exp(-1 / (sr * 0.25));
    for (let i = 0; i < n; i++) {
      this.rpm += (this.rpmT - this.rpm) * kr;
      const lPrev = this.load;
      this.load += (this.loadT - this.load) * kl;
      this.body += (this.bodyT - this.body) * kb;
      const L = this.load, rpm = Math.max(0, this.rpm);
      if (L > 0.35) this.wasLoaded = true;
      if (this.wasLoaded && L < 0.12 && lPrev >= 0.12) { this.liftT = 0; this.wasLoaded = false; }
      this.liftT += 1 / sr;
      if (this.shiftT > 0) this.shiftT -= 1 / sr;

      // ralentí que "respira"
      const idleF = rpm < 50 ? 0 : Math.max(0, Math.min(1, 1 - (rpm - 800) / 1400));
      if (--this.wanderN <= 0) { this.wanderT = this.gauss() * p.idleWander; this.wanderN = (0.08 + 0.12 * this.rnd()) * sr; }
      this.wander += (this.wanderT - this.wander) * kw;
      const eff = Math.max(0, rpm + this.wander * idleF);
      const degPerSec = Math.max(1, eff * 6);

      // cigüeñal
      this.crank += eff * 6 / sr;
      let guard = 0;
      while (this.crank >= this.nextAngle && guard++ < 4) {
        if (rpm > 60) this.fire(degPerSec, idleF);
        if (++this.next >= this.n) { this.next = 0; this.cycleBase += 720; }
        this.nextAngle = this.cycleBase + this.angles[this.next];
      }
      if (this.cycleBase >= 72000) { this.cycleBase -= 72000; this.crank -= 72000; this.nextAngle -= 72000; }

      // válvula de escape
      const vt = p.valveMode === 1 ? 1 : p.valveMode === 2 ? 0 : (rpm > p.valveOpenRpm || L > p.valveOpenLoad ? 1 : 0);
      this.valve += (vt - this.valve) * kv;
      const v = this.valve;

      // eventos programados (crack del cambio)
      for (let k = this.sched.length - 1; k >= 0; k--) {
        const e = this.sched[k];
        if (--e.t <= 0) {
          this.banks[e.bank].pops.push({ age: 0, A: e.A, rs: 0.0001 * sr, dk: Math.exp(-1 / (e.tau * sr)), e: 0, ph: 0, f: 70 / sr, big: e.tau > 0.006 });
          this.sched.splice(k, 1);
        }
      }

      // ruido base (filtrado suave)
      this.nzA += (this.rnd() * 2 - 1 - this.nzA) * 0.55;
      this.nzB += (this.rnd() * 2 - 1 - this.nzB) * 0.55;
      this.nzI += (this.rnd() * 2 - 1 - this.nzI) * 0.35;

      const comp = 1 + p.levelComp * (Math.sqrt(3000 / Math.max(700, rpm)) - 1) * 0.8;
      let out0 = 0, out1 = 0, pulseSum = 0;
      for (let b = 0; b < 2; b++) {
        const bk = this.banks[b], nz = b ? this.nzB : this.nzA;
        // pulsos de los 6 cilindros de esta bancada
        let s = 0;
        for (let k = bk.pulses.length - 1; k >= 0; k--) {
          const q = bk.pulses[k];
          let e;
          if (q.age < q.rs) { const t = Math.sin(1.5707963 * q.age / q.rs); e = t * t; } else { q.e *= q.dk; e = q.e; }
          s += q.A * e;
          if (++q.age > q.len) bk.pulses.splice(k, 1);
        }
        pulseSum += s;
        let src = (s + p.pulseNoise * nz * s * (0.5 + 0.8 * L) * (1 - 0.6 * rpm / p.maxRpm)) * this.body;
        // colector (dos primarios) → silenciador con válvula
        const h = 0.5 * (bk.h1.run(src) + bk.h2.run(src));
        let m = (1 - v) * p.closedLevel * bk.mc.run(h) + v * bk.mo.run(h);
        m += p.boomLevel * bk.boom.run(h) * (1.2 - 0.6 * v);
        // petardos (nacen dentro del escape, tras el silenciador)
        let pp = 0;
        for (let k = bk.pops.length - 1; k >= 0; k--) {
          const q = bk.pops[k];
          let e;
          if (q.age < q.rs) e = q.age / q.rs; else { q.e = (q.e || 1) * q.dk; e = q.e; }
          q.ph += q.f;
          pp += q.A * e * (0.55 * nz * 2.2 + 0.45 * (q.big ? Math.sin(6.2831853 * q.ph) : 0.6));
          q.age++;
          if (q.age > q.rs && e < 0.002) bk.pops.splice(k, 1);
        }
        // salida: cola + radiación (derivada = cómo sale el sonido por el tubo)
        const t = bk.tail.run(m * comp + pp);
        const r = (t - bk.x1) * (sr / 2000); bk.x1 = t;
        if (b) out1 = r; else out0 = r;
      }

      // admisión: aire por las trompetas, sube con carga y vueltas
      this.inEnv *= kin;
      const air = Math.pow(L, 1.3) * Math.pow(rpm / p.maxRpm, 1.1);
      const ix = (this.nzI * (0.25 + this.inEnv) - 0.12 * pulseSum) * air;
      const intake = p.intakeLevel * this.body * (0.7 * this.ip.run(ix) + 1.0 * this.ir.run(ix) + (0.3 + 0.9 * rpm / p.maxRpm) * this.ih.run(ix)) * 6;

      // tic de válvulas
      this.mEnv *= km;
      const mech = p.mechLevel * this.body * this.mech.run((this.rnd() * 2 - 1) * this.mEnv) * (0.6 + rpm / p.maxRpm) * 8;

      // turbo: presión con retraso, silbido que sube con el eje y "pssshh" al soltar
      let turbo = 0;
      if (p.turbo) {
        const spool = Math.max(0, Math.min(1, (rpm - p.spoolRpm) / 2200));
        const bt = Math.pow(L, 1.2) * spool;
        this.boost += (bt - this.boost) * (bt > this.boost ? ku : kd);
        this.shaft += (0.25 * rpm / p.maxRpm + 0.75 * this.boost - this.shaft) * ks;
        if (this.boost > 0.4) this.bovArmed = true;
        if (this.bovArmed && this.loadT < 0.15 && !this.cutT && this.shiftT <= 0) { this.bovEnv = this.boost; this.bovArmed = false; }
        this.bovEnv *= kbov;
        const f = p.whistleHz[0] + (p.whistleHz[1] - p.whistleHz[0]) * this.shaft;
        if ((this.tc++ & 63) === 0) { this.wbq.set('bp', f, 8, sr); this.bbq.set('bp', 700 + 2600 * this.bovEnv, 1.4, sr); }
        this.wph += f / sr; if (this.wph >= 1) this.wph -= 1;
        const wl = p.whistleLevel * (Math.pow(this.boost, 1.5) + 0.08 * this.shaft);
        turbo = (Math.sin(6.2831853 * this.wph) * wl + this.wbq.run(this.rnd() * 2 - 1) * wl * 3) * this.body
              + this.bbq.run(this.rnd() * 2 - 1) * this.bovEnv * p.bovLevel * 4;
      }

      let yl = out0 * (0.5 + w) + out1 * (0.5 - w) + 0.5 * (intake + mech + turbo);
      let yr = out1 * (0.5 + w) + out0 * (0.5 - w) + 0.5 * (intake + mech + turbo);
      // DC fuera + saturación suave
      const d = this.dc;
      const ol = yl - d[0][0] + 0.997 * d[0][1]; d[0][0] = yl; d[0][1] = ol;
      const or = yr - d[1][0] + 0.997 * d[1][1]; d[1][0] = yr; d[1][1] = or;
      outL[i] = Math.tanh(ol * p.outGain * p.drive) / p.drive;
      outR[i] = Math.tanh(or * p.outGain * p.drive) / p.drive;
      if (!(outL[i] === outL[i])) { outL[i] = outR[i] = 0; this.dc = [[0, 0], [0, 0]]; this.build(); } // anti-NaN
    }
  }
}

if (typeof registerProcessor === 'function') {
  class V12Processor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.g = new V12Synth(sampleRate);
      this.port.onmessage = e => {
        const d = e.data;
        if (d.preset) this.g.setPreset(d.preset, d.p); else if (d.p) this.g.tune(d.p);
        if (d.ev === 'shift') this.g.shift();
        if (d.r != null) this.g.set(d.r, d.l, d.c, d.b);
      };
    }
    process(inputs, outputs) {
      const o = outputs[0];
      this.g.process(o[0], o[1] || new Float32Array(o[0].length));
      return true;
    }
  }
  registerProcessor('v12', V12Processor);
} else {
  globalThis.V12Synth = V12Synth;
  globalThis.V12_PARAMS = V12_PARAMS;
  globalThis.ENGINE_PRESETS = ENGINE_PRESETS;
}
