/* Lantern River: a 3D lane game over the same word cards, audio, Mute and saved progress as the Cards tab.
   A lantern gate floats toward your boat with three answers; steer into the right one.
   The scene only animates while a run is being played: the launcher, pause and results screens are still. */

const LANES = [-3.4, 0, 3.4];
const SPAWN_Z = -80;
const LOOP = 240;
const GMODES = {
  hear: { label: "Hear it", sub: "Hear the word, pick what it means", answer: "en", speed: 11 },
  read: { label: "Read it", sub: "See the characters, pick what they mean", answer: "en", speed: 13 },
  say:  { label: "Say it",  sub: "See the English, pick the characters", answer: "zh", speed: 12 }
};
// Sky goes dusk → night → deep night → dawn as the run goes on
const PALETTES = [
  { top: 0x2b2a5c, bot: 0xe0876a, fog: 0x6a4a6a, water: 0x3a5f78, light: 0xffc9a0, stars: 0.15 },
  { top: 0x0b1030, bot: 0x3a3a78, fog: 0x252650, water: 0x23395a, light: 0xb8c4ff, stars: 1 },
  { top: 0x03050f, bot: 0x161a3a, fog: 0x10132b, water: 0x16253d, light: 0x9fb0ff, stars: 1 },
  { top: 0x4a6fa8, bot: 0xffc6a0, fog: 0xc49aa0, water: 0x4a7a92, light: 0xffe6c8, stars: 0 }
];
const PER_STAGE = 8;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

let THREE = null;
// Where the question and answers sit on screen. Try them from the Play tab, or with ?layout=pinned in the address.
const LAYOUTS = {
  top:    { label: "All at the top", sub: "Question and answers together at the top, lanterns come in right under them", lookY: 1.9 },
  signs:  { label: "Read the lanterns", sub: "Answers only on the lanterns", lookY: 0.6 },
  pinned: { label: "Answers pinned", sub: "Answers stay still at the bottom, question at the top", lookY: -1.4 },
  bottom: { label: "All at the bottom", sub: "Question and answers together under the boat", lookY: -5 },
  clean:  { label: "Clean river", sub: "All at the bottom, and the lanterns have no writing", lookY: -5 }
};
const G = { mode: "read", src: "today", layout: "top", best: 0 };
try {
  const s = JSON.parse(localStorage.getItem("lanternSettings"));
  if (s && GMODES[s.mode]) G.mode = s.mode;
  if (s && s.src) G.src = s.src;
  if (s && LAYOUTS[s.layout]) G.layout = s.layout;
  const q = new URLSearchParams(location.search).get("layout");
  if (LAYOUTS[q]) G.layout = q;
  G.best = Number(localStorage.getItem("lanternBest")) || 0;
} catch (e) {}
const saveG = () => { try { localStorage.setItem("lanternSettings", JSON.stringify({ mode: G.mode, src: G.src, layout: G.layout })); } catch (e) {} };

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

/* ---------- Words for a run ---------- */
function gameWords() { return WORDS.filter(c => c[0] && c[2]); }
function buildDeck(src) {
  const words = gameWords();
  if (src === "today") {
    const p = loadProgress(), now = today();
    const due = shuffle(words.filter(c => p[cardKey(c)] && p[cardKey(c)].due <= now));
    const fresh = shuffle(words.filter(c => !p[cardKey(c)])).sort((a, b) => b[3] - a[3]);
    let deck = [...due, ...fresh].slice(0, 20);
    if (deck.length < 10) deck = deck.concat(shuffle(words.filter(c => !deck.includes(c))).slice(0, 10 - deck.length));
    return shuffle(deck);
  }
  if (src === "all") return shuffle(words.slice()).slice(0, 30);
  return shuffle(words.filter(c => c[3] === Number(src)));
}
function srcLabel(src) {
  if (src === "today") return "Today's words";
  if (src === "all") return "30 from every unit";
  return "Unit " + src + " · " + (UNITS[src] || "");
}

// Two wrong answers, from nearby units when there are enough, never the same text as the right one
function choices(c) {
  const key = GMODES[G.mode].answer === "zh" ? x => x[0] : x => x[2].toLowerCase();
  const seen = new Set([key(c)]), out = [];
  const pool = gameWords().filter(x => x !== c);
  const near = shuffle(pool.filter(x => Math.abs(x[3] - c[3]) <= 1));
  for (const x of [...near, ...shuffle(pool.slice())]) {
    if (out.length === 2) break;
    if (seen.has(key(x))) continue;
    seen.add(key(x)); out.push(x);
  }
  const all = shuffle([c, ...out]);
  return { cards: all, correct: all.indexOf(c) };
}

/* ---------- Sound effects (respect Mute) ---------- */
let ac = null;
function actx() {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) {}
  return ac;
}
function tone(freq, at, dur, type = "triangle", gain = 0.12) {
  if (state.muted) return;
  const a = actx(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + at;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.05);
}
const PENTA = [0, 2, 4, 7, 9];
const note = i => 523.25 * Math.pow(2, (PENTA[i % 5] + 12 * Math.floor(i / 5)) / 12);
// Each answer in a streak climbs one step up the pentatonic scale
const sfx = {
  right: combo => { const i = Math.min(combo - 1, 11); tone(note(i), 0, 0.35); tone(note(i + 2), 0.07, 0.5, "sine", 0.09); },
  wrong: () => { tone(130, 0, 0.32, "sine", 0.22); tone(92, 0.06, 0.4, "sine", 0.2); },
  pop: () => { tone(880, 0, 0.12, "square", 0.03); tone(1320, 0.03, 0.2, "sine", 0.05); },
  stage: () => [0, 2, 4, 5].forEach((n, k) => tone(note(n + 2), k * 0.09, 0.4, "triangle", 0.08)),
  win: () => [0, 1, 2, 3, 4, 5, 7].forEach((n, k) => tone(note(n), k * 0.11, 0.6, "triangle", 0.1)),
  lose: () => [4, 2, 0].forEach((n, k) => tone(note(n) / 2, k * 0.16, 0.5, "sine", 0.12))
};

/* ---------- Launcher (the Play tab) ---------- */
function renderLauncher() {
  const v = document.getElementById("view-play");
  const units = Object.keys(UNITS).map(Number).filter(n => gameWords().some(c => c[3] === n));
  v.innerHTML = `
    <div class="lr-hero">
      <svg class="lr-art" viewBox="0 0 320 150" aria-hidden="true">
        <defs>
          <linearGradient id="lrsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1d4a"/><stop offset="1" stop-color="#d7826a"/></linearGradient>
          <radialGradient id="lrglow"><stop offset="0" stop-color="#ffb35c" stop-opacity=".9"/><stop offset="1" stop-color="#ff6a2a" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="320" height="150" fill="url(#lrsky)"/>
        <circle cx="262" cy="34" r="14" fill="#fff1d6"/>
        <path d="M0 98 L40 70 L78 96 L120 62 L170 98 Z" fill="#2a2452" opacity=".8"/>
        <path d="M150 98 L205 66 L250 92 L290 72 L320 90 L320 98 Z" fill="#2a2452" opacity=".8"/>
        <path d="M0 98 H320 V150 H0 Z" fill="#203a58"/>
        <path d="M120 150 L150 98 H170 L200 150 Z" fill="#2c4f6e"/>
        ${[[88, 70], [160, 58], [232, 70]].map(([x, y]) => `
          <circle cx="${x}" cy="${y}" r="26" fill="url(#lrglow)"/>
          <rect x="${x - 3}" y="${y - 20}" width="6" height="4" fill="#e8b94a"/>
          <ellipse cx="${x}" cy="${y}" rx="13" ry="15" fill="#d23a22"/>
          <rect x="${x - 3}" y="${y + 14}" width="6" height="4" fill="#e8b94a"/>
          <line x1="${x}" y1="${y + 18}" x2="${x}" y2="${y + 28}" stroke="#e8b94a" stroke-width="2"/>`).join("")}
        <path d="M144 132 Q160 140 176 132 L172 124 H148 Z" fill="#b0392d"/>
        <circle cx="160" cy="118" r="3" fill="#ffd27a"/>
      </svg>
      <div class="lr-herotext">
        <h2>Lantern River</h2>
        <p>Steer your boat into the lantern with the right answer. Keep a streak going and the river speeds up.</p>
        ${G.best ? `<p class="lr-best">Best score <b>${G.best.toLocaleString()}</b></p>` : ""}
      </div>
    </div>
    <div class="group">
      <span class="label">How to play</span>
      <div class="lr-modes" role="group" aria-label="How to play">
        ${Object.entries(GMODES).map(([k, m]) => `<button type="button" class="lr-mode" data-gmode="${k}" aria-pressed="${G.mode === k}"><b>${m.label}</b><span>${m.sub}</span></button>`).join("")}
      </div>
    </div>
    <div class="group">
      <label class="label" for="lr-src">Words</label>
      <select id="lr-src" class="lr-select">
        <option value="today"${G.src === "today" ? " selected" : ""}>Today's words (due and new)</option>
        <option value="all"${G.src === "all" ? " selected" : ""}>Mix from every unit</option>
        ${units.map(n => `<option value="${n}"${String(G.src) === String(n) ? " selected" : ""}>Unit ${n} · ${esc(UNITS[n] || "")}</option>`).join("")}
      </select>
    </div>
    <div class="group">
      <span class="label">Screen layout</span>
      <div class="lr-modes lr-layouts" role="group" aria-label="Screen layout">
        ${Object.entries(LAYOUTS).map(([k, m]) => `<button type="button" class="lr-mode" data-layout="${k}" aria-pressed="${G.layout === k}"><b>${m.label}</b><span>${m.sub}</span></button>`).join("")}
      </div>
    </div>
    <button type="button" class="btn wide lr-start" id="lr-start">Start</button>
    <p class="keys lr-keys"><kbd>←</kbd> <kbd>→</kbd> steer · <kbd>↑</kbd> bring the lantern to you faster · <kbd>Space</kbd> freeze to think (5 a run) · <kbd>H</kbd> hear again · <kbd>Esc</kbd> pause. On a phone: tap the sides to steer, swipe up to speed up, tap the freeze button to think.</p>`;
  v.querySelectorAll("[data-gmode]").forEach(b => b.onclick = () => { G.mode = b.dataset.gmode; saveG(); renderLauncher(); });
  v.querySelectorAll("[data-layout]").forEach(b => b.onclick = () => { G.layout = b.dataset.layout; saveG(); renderLauncher(); });
  v.querySelector("#lr-src").onchange = e => { G.src = e.target.value; saveG(); };
  v.querySelector("#lr-start").onclick = () => startRun(buildDeck(G.src));
}

/* ---------- Game overlay DOM ---------- */
let ui = null;
function buildUI() {
  const root = el("div", "lr-game");
  root.hidden = true;
  root.setAttribute("role", "application");
  root.setAttribute("aria-label", "Lantern River game");
  root.innerHTML = `
    <canvas class="lr-canvas"></canvas>
    <div class="lr-flash"></div>
    <div class="lr-hud">
      <div class="lr-top">
        <div class="lr-hearts" aria-label="Lives"></div>
        <button type="button" class="lr-think" aria-label="Freeze the river to think"></button>
        <div class="lr-meter"><div class="lr-bar"><i></i></div><span class="lr-count"></span></div>
        <div class="lr-score"><b>0</b><span class="lr-combo"></span></div>
        <button type="button" class="lr-icon lr-mute" aria-label="Mute"></button>
        <button type="button" class="lr-icon lr-pause" aria-label="Pause"><svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg></button>
      </div>
      <div class="lr-prompt" aria-live="polite"></div>
      <div class="lr-banner"></div>
      <div class="lr-toast"></div>
      <div class="lr-hint"></div>
      <div class="lr-dock"><div class="lr-answers"></div></div>
    </div>
    <div class="lr-panel" hidden></div>`;
  document.body.append(root);
  ui = {
    root, canvas: root.querySelector("canvas"), hearts: root.querySelector(".lr-hearts"), bar: root.querySelector(".lr-bar i"),
    count: root.querySelector(".lr-count"), score: root.querySelector(".lr-score b"), combo: root.querySelector(".lr-combo"),
    prompt: root.querySelector(".lr-prompt"), banner: root.querySelector(".lr-banner"), toast: root.querySelector(".lr-toast"),
    hint: root.querySelector(".lr-hint"), flash: root.querySelector(".lr-flash"), panel: root.querySelector(".lr-panel"),
    mute: root.querySelector(".lr-mute"), pause: root.querySelector(".lr-pause"), think: root.querySelector(".lr-think"), dock: root.querySelector(".lr-dock"), answers: root.querySelector(".lr-answers"), top: root.querySelector(".lr-top")
  };
  ui.pause.onclick = () => pause();
  ui.think.onclick = () => think();
  ui.mute.onclick = () => { setMuted(!state.muted); paintMute(); renderPrompt(); };
  ui.prompt.addEventListener("click", e => { if (e.target.closest("[data-hear]")) hearAgain(); });

  // Tap a side to move one lane; swipe works too
  let down = null;
  ui.canvas.addEventListener("pointerdown", e => { down = { x: e.clientX, y: e.clientY }; actx(); });
  ui.canvas.addEventListener("pointerup", e => {
    if (!down || !R.playing) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (dy < -28 && -dy > Math.abs(dx)) rush();
    else if (Math.abs(dx) > 28) steer(dx > 0 ? 1 : -1);
    else steer(e.clientX < innerWidth / 2 ? -1 : 1);
    down = null;
  });
  addEventListener("keydown", onKey, true);
  addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => { if (document.hidden && R.playing) pause(); });
}
function paintMute() {
  ui.mute.innerHTML = state.muted ? ICON_MUTED : ICON_SOUND;
  ui.mute.setAttribute("aria-pressed", state.muted ? "true" : "false");
  ui.mute.classList.toggle("on", state.muted);
}
function onKey(e) {
  if (!ui || ui.root.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (!ui.panel.hidden) {
    if (k === "Escape" && R.paused) { e.preventDefault(); e.stopPropagation(); resume(); }
    return;
  }
  if (k === "ArrowLeft" || k === "a" || k === "A") steer(-1);
  else if (k === "ArrowRight" || k === "d" || k === "D") steer(1);
  else if (k === "ArrowUp" || k === "w" || k === "W") rush();
  else if (k === " ") { if (!e.repeat) think(); }
  else if (k === "h" || k === "H" || k === "p" || k === "P") hearAgain();
  else if (k === "Escape") pause();
  else if (k === "m" || k === "M") { if (!e.repeat) { setMuted(!state.muted); paintMute(); renderPrompt(); } }
  else return;
  e.preventDefault(); e.stopPropagation();
}

/* ---------- Three.js scene ---------- */
let S = null; // scene objects
async function initScene() {
  if (S) return;
  THREE = await import("three");
  const renderer = new THREE.WebGLRenderer({ canvas: ui.canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x6a4a6a, 28, 150);
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 700);

  // Sky dome with a two-colour gradient
  const skyU = { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyU,
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: "uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float h = smoothstep(-0.02, 0.45, vP.y); gl_FragColor = vec4(mix(bot, top, h), 1.); }"
  }));
  scene.add(sky);

  const glowTex = radialTexture();
  // Stars
  const sp = [];
  for (let i = 0; i < 500; i++) {
    const th = Math.random() * Math.PI * 2, ph = rand(0.08, 1.2);
    sp.push(Math.cos(th) * Math.cos(ph) * 380, Math.sin(ph) * 380, Math.sin(th) * Math.cos(ph) * 380);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
  const starMat = new THREE.PointsMaterial({ size: 2.2, map: glowTex, transparent: true, depthWrite: false, fog: false, color: 0xfff6e0, blending: THREE.AdditiveBlending });
  scene.add(new THREE.Points(sg, starMat));
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTexture(), fog: false, depthWrite: false, transparent: true }));
  moon.scale.set(40, 40, 1); moon.position.set(-120, 62, -330);
  scene.add(moon);

  const hemi = new THREE.HemisphereLight(0xbfcfff, 0x1a1a2a, 1.1);
  const moonLight = new THREE.DirectionalLight(0xffc9a0, 1.3);
  moonLight.position.set(-120, 62, -330); // same side as the moon, so its glint sits up the river
  scene.add(hemi, moonLight);

  // Water: scrolling ripple texture tinted by the sky
  const rip = rippleTexture();
  rip.wrapS = rip.wrapT = THREE.RepeatWrapping; rip.repeat.set(2, 36);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(15, 420), new THREE.MeshStandardMaterial({ color: 0x3a5f78, map: rip, roughness: 0.3, metalness: 0.15 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0, -190);
  scene.add(water);

  // Banks, stone edges and distant hills (static)
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x2c4a3a, roughness: 1 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8b8378, roughness: 0.9 });
  for (const s of [-1, 1]) {
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(120, 420), bankMat);
    bank.rotation.x = -Math.PI / 2; bank.position.set(s * (7.5 + 60), 0.35, -190);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 420), stoneMat);
    edge.position.set(s * 7.6, 0.1, -190);
    scene.add(bank, edge);
  }
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x2a2850, roughness: 1, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const h = rand(30, 75);
    const hill = new THREE.Mesh(new THREE.ConeGeometry(rand(30, 55), h, 5), hillMat);
    const side = i % 2 ? 1 : -1;
    hill.position.set(side * rand(45, 160), h / 2 - 4, rand(-260, -340));
    hill.rotation.y = rand(0, 3);
    scene.add(hill);
  }

  // Scenery that drifts past and loops
  const deco = [];
  const mats = {
    trunk: new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 1 }),
    leaves: [0xf2a7c3, 0xe98bb0, 0x2f5d46, 0x3c6e4f, 0xf7c6d6].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true })),
    red: new THREE.MeshStandardMaterial({ color: 0xa8322a, roughness: 0.7 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.8, flatShading: true }),
    wall: new THREE.MeshStandardMaterial({ color: 0xe9dcc4, roughness: 0.9 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe8b94a, roughness: 0.4, metalness: 0.5 }),
    glowBulb: new THREE.MeshBasicMaterial({ color: 0xffb060 }),
    lotus: new THREE.MeshStandardMaterial({ color: 0xf4b6c8, roughness: 0.8, flatShading: true }),
    pad: new THREE.MeshStandardMaterial({ color: 0x3f7a4c, roughness: 0.9 })
  };
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff7a2a, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
  const addDeco = (obj, z) => { obj.position.z = z; scene.add(obj); deco.push(obj); };
  const tree = () => {
    const g = new THREE.Group();
    const h = rand(1.8, 3.2);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, h, 6), mats.trunk); trunk.position.y = h / 2;
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(1.3, 2.2), 0), pick(mats.leaves)); crown.position.y = h + 0.8;
    g.add(trunk, crown); return g;
  };
  const pagoda = () => {
    const g = new THREE.Group(); let y = 0;
    for (let t = 0; t < 3; t++) {
      const w = 3.4 - t * 0.8;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5, w), t === 0 ? mats.red : mats.wall); wall.position.y = y + 0.75;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.95, 1.1, 4), mats.roof); roof.position.y = y + 2; roof.rotation.y = Math.PI / 4;
      g.add(wall, roof); y += 2;
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1.2, 6), mats.gold); tip.position.y = y + 0.4; g.add(tip);
    return g;
  };
  const lamp = () => {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.6, 6), mats.roof); post.position.y = 1.3;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), mats.glowBulb); bulb.position.y = 2.75; bulb.scale.y = 1.25;
    const glow = new THREE.Sprite(glowMat); glow.scale.set(2.4, 2.4, 1); glow.position.y = 2.75;
    g.add(post, bulb, glow); return g;
  };
  const lotus = () => {
    const g = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 10), mats.pad); pad.position.y = 0.03;
    const flower = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.35, 6), mats.lotus); flower.position.y = 0.22; flower.rotation.x = Math.PI;
    const candle = new THREE.Sprite(glowMat); candle.scale.set(1.1, 1.1, 1); candle.position.y = 0.42;
    g.add(pad, flower, candle); return g;
  };
  const bridge = () => {
    const g = new THREE.Group();
    // Tall enough that the camera passes under it
    const arch = new THREE.Mesh(new THREE.TorusGeometry(11.5, 0.6, 8, 36, Math.PI), mats.red); arch.position.y = 1.5;
    const rail = new THREE.Mesh(new THREE.TorusGeometry(12.5, 0.16, 6, 36, Math.PI), mats.gold); rail.position.y = 1.5;
    g.add(arch, rail);
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), mats.glowBulb); l.position.set(s * 5, 11, 0.7);
      const gl = new THREE.Sprite(glowMat); gl.scale.set(3.4, 3.4, 1); gl.position.copy(l.position);
      g.add(l, gl);
    }
    return g;
  };
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : -1, z = -i * (LOOP / 46) + rand(-2, 2) + 15;
    const o = Math.random() < 0.12 ? pagoda() : tree();
    o.position.x = side * rand(9.5, 24); o.rotation.y = rand(0, 6);
    o.scale.setScalar(rand(0.85, 1.3));
    addDeco(o, z);
  }
  for (let i = 0; i < 18; i++) for (const s of [-1, 1]) { const l = lamp(); l.position.x = s * 8.6; addDeco(l, 15 - i * (LOOP / 18)); }
  for (let i = 0; i < 16; i++) { const l = lotus(); l.position.x = (i % 2 ? 1 : -1) * rand(5.3, 6.7); addDeco(l, 15 - i * (LOOP / 16) + rand(-4, 4)); }
  addDeco(bridge(), -95); addDeco(bridge(), -215);

  const boat = makeBoat(mats);
  scene.add(boat);

  S = { renderer, scene, camera, sky, skyU, starMat, moon, hemi, moonLight, water, rip, deco, boat, glowTex, mats, fx: [],
        geo: {
          body: new THREE.SphereGeometry(0.82, 22, 16), cap: new THREE.CylinderGeometry(0.42, 0.48, 0.18, 14),
          tassel: new THREE.CylinderGeometry(0.035, 0.035, 0.75, 5), pole: new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5),
          sign: new THREE.PlaneGeometry(3.05, 1.52), raft: new THREE.CylinderGeometry(1.15, 1.25, 0.22, 10)
        } };
  resize();
}

function makeBoat(m) {
  const g = new THREE.Group();
  const hullGeo = new THREE.BoxGeometry(1.5, 0.55, 3.6, 2, 2, 8);
  const p = hullGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getZ(i) / 1.8;
    p.setX(i, p.getX(i) * (1 - 0.7 * t * t) * (p.getY(i) < 0 ? 0.75 : 1));
    p.setY(i, p.getY(i) + 0.35 * t * t);
  }
  hullGeo.computeVertexNormals();
  const hull = new THREE.Mesh(hullGeo, new THREE.MeshStandardMaterial({ color: 0xb0392d, roughness: 0.6, flatShading: true }));
  hull.position.y = 0.3;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 2.4), m.gold); trim.position.y = 0.6;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 6), m.gold); head.position.set(0, 0.95, -2.05); head.rotation.x = -1.1;
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x15201b });
  for (const s of [-1, 1]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), eyeMat); eye.position.set(s * 0.15, 1.05, -1.85); g.add(eye); }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7, 5), m.gold); tail.position.set(0, 0.9, 2.0); tail.rotation.x = 1.0;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 5), m.roof); pole.position.set(0, 1.3, 0.9);
  const lan = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff8a3a })); lan.position.set(0, 2.0, 0.9); lan.scale.y = 1.25;
  const light = new THREE.PointLight(0xffb070, 3, 18, 1); light.position.set(0, 2.2, 0.6);
  g.add(hull, trim, head, tail, pole, lan, light);
  return g;
}

function radialTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d"), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function moonTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d"), gr = x.createRadialGradient(128, 128, 30, 128, 128, 128);
  gr.addColorStop(0, "rgba(255,240,214,1)"); gr.addColorStop(0.36, "rgba(255,240,214,1)"); gr.addColorStop(0.4, "rgba(255,220,180,.35)"); gr.addColorStop(1, "rgba(255,200,160,0)");
  x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function rippleTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d");
  x.fillStyle = "#b8b8b8"; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const y = Math.random() * 256, x0 = Math.random() * 256, w = rand(20, 70);
    x.strokeStyle = `rgba(255,255,255,${rand(0.15, 0.5)})`; x.lineWidth = rand(1, 2.5);
    x.beginPath(); x.moveTo(x0, y); x.quadraticCurveTo(x0 + w / 2, y - 3, x0 + w, y); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Paper sign with the answer, sized to fit
function signTexture(text, zh) {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const x = c.getContext("2d");
  x.fillStyle = "#FFF4DE"; x.strokeStyle = "#B0392D"; x.lineWidth = 9;
  x.beginPath(); x.roundRect(8, 8, 496, 240, 30); x.fill(); x.stroke();
  x.strokeStyle = "rgba(176,57,45,.35)"; x.lineWidth = 3;
  x.beginPath(); x.roundRect(24, 24, 464, 208, 20); x.stroke();
  const family = zh ? '"Noto Serif SC", "Songti SC", serif' : 'Figtree, system-ui, sans-serif';
  const words = zh ? [...text] : text.split(/\s+/), join = zh ? "" : " ";
  let size = zh ? 132 : 74, lines;
  for (; size >= 26; size -= 4) {
    x.font = `${zh ? 700 : 650} ${size}px ${family}`;
    lines = []; let cur = "";
    for (const w of words) { const t = cur ? cur + join + w : w; if (!cur || x.measureText(t).width <= 430) cur = t; else { lines.push(cur); cur = w; } }
    if (cur) lines.push(cur);
    if (lines.length * size * 1.12 <= 196 && lines.every(l => x.measureText(l).width <= 440)) break;
  }
  x.fillStyle = "#1d1410"; x.textAlign = "center"; x.textBaseline = "middle";
  const lh = size * 1.12, y0 = 128 - (lines.length - 1) * lh / 2 + (zh ? size * 0.04 : 0);
  lines.forEach((l, i) => x.fillText(l, 256, y0 + i * lh));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function resize() {
  if (!S) return;
  const w = innerWidth, h = innerHeight, a = w / h;
  S.renderer.setSize(w, h, false);
  S.camera.aspect = a;
  // Pull back on narrow screens so all three lanes stay in view
  // and widen the view a little on phones, so the signs aren't tiny
  const back = a < 1 ? (1 - a) * 7 : 0;
  R.fov = a < 1 ? 66 : 58;
  S.camera.fov = R.fov;
  R.cam = { y: 8.2 + back * 0.5, z: 11 + back };
  S.camera.updateProjectionMatrix();
  if (!R.playing) S.renderer.render(S.scene, S.camera);
}

/* ---------- Run state ---------- */
const R = { playing: false, paused: false, cam: { y: 8.2, z: 11 }, fov: 58 };
const THINKS = 5;
window.lanternRiver = R; // handy for checking a run from the console
const tweens = [];
const tween = (dur, fn, done) => tweens.push({ t: 0, dur, fn, done });
const after = (dur, done) => tween(dur, null, done);

// Phones get a slower river: the signs are smaller there
const narrow = () => innerWidth / innerHeight < 0.8;
const baseSpeed = () => GMODES[G.mode].speed * (narrow() ? 0.85 : 1);
const maxSpeed = () => narrow() ? 25 : 30;

async function startRun(deck) {
  if (!deck.length) return;
  if (!ui) buildUI();
  stopAudio();
  ui.root.hidden = false;
  document.documentElement.classList.add("lr-open");
  ui.panel.hidden = false;
  ui.panel.innerHTML = `<div class="lr-card"><p class="lr-loading">Lighting the lanterns…</p></div>`;
  actx();
  try {
    await initScene();
    const zh = deck.map(c => c[0]).join("") + gameWords().map(c => c[0]).join("");
    await Promise.race([document.fonts.load('700 120px "Noto Serif SC"', zh), new Promise(r => setTimeout(r, 2500))]);
    await Promise.race([document.fonts.load('600 70px Figtree', "abc"), new Promise(r => setTimeout(r, 1500))]);
  } catch (e) {
    ui.panel.innerHTML = `<div class="lr-card"><h2>This device can't run the 3D game</h2><p class="lr-sub">Your browser blocked WebGL. The Cards tab still works.</p><div class="lr-btns"><button type="button" class="btn got" data-quit>Back</button></div></div>`;
    ui.panel.querySelector("[data-quit]").onclick = quit;
    return;
  }
  clearGates();
  Object.assign(R, {
    deck, queue: deck.slice(), total: deck.length, cleared: new Set(), missed: [], answered: new Set(),
    hearts: 3, score: 0, combo: 0, bestCombo: 0, right: 0, tries: 0,
    v: baseSpeed(), vTarget: baseSpeed(), lane: 1, x: 0, t: 0, intro: reduceMotion ? 0 : 1.4,
    gate: null, card: null, shake: 0, pal: 0, stage: 0, ending: false, paused: false, mode: G.mode,
    thinks: THINKS, frozen: false, rushing: false, boost: 1
  });
  ui.root.classList.remove("lr-frozen");
  tweens.length = 0;
  ui.panel.hidden = true;
  ui.hint.classList.remove("gone");
  ui.hint.textContent = narrow() ? "Tap the sides to steer · swipe up to speed up" : "← → steer · ↑ speed up · Space freeze to think";
  paintMute(); paintHUD();
  ui.prompt.innerHTML = ""; ui.prompt.className = "lr-prompt";
  applyLayout();
  S.boat.position.set(0, 0, 0);
  applyPalette(0);
  after(reduceMotion ? 0.2 : 0.9, spawnGate);
  after(8, () => ui.hint.classList.add("gone"));
  R.playing = true; R.last = performance.now();
  R.raf = requestAnimationFrame(frame);
}

function frame(now) {
  if (!R.playing || R.paused) return;
  const dt = Math.min(0.05, (now - R.last) / 1000);
  R.last = now;
  update(dt);
  S.renderer.render(S.scene, S.camera);
  R.raf = requestAnimationFrame(frame);
}

function update(dt) {
  R.t += dt;
  R.v += (R.vTarget - R.v) * Math.min(1, dt * 1.5);
  // ↑ rushes the current lantern to you; Space freezes the river (the boat can still steer)
  R.boost += ((R.rushing ? 3.2 : 1) - R.boost) * Math.min(1, dt * 6);
  const move = R.frozen ? 0 : R.v * R.boost * dt;

  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i]; tw.t += dt;
    const k = Math.min(1, tw.t / tw.dur);
    if (tw.fn) tw.fn(k);
    if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
  }

  for (const o of S.deco) { o.position.z += move; if (o.position.z > 8) o.position.z -= LOOP; }
  S.rip.offset.y += move / (420 / 36);

  // Boat glides between lanes and banks into the turn
  const tx = LANES[R.lane];
  R.x += (tx - R.x) * Math.min(1, dt * 11);
  S.boat.position.x = R.x;
  S.boat.rotation.z = (R.x - tx) * 0.09;
  S.boat.rotation.y = (R.x - tx) * 0.07;
  S.boat.position.y = Math.sin(R.t * 2.4) * 0.07;
  S.boat.rotation.x = Math.sin(R.t * 1.7) * 0.025;

  const gt = R.gate;
  if (gt) {
    gt.z += move;
    gt.group.position.z = gt.z;
    gt.lanterns.forEach((l, i) => { if (!l.gone) l.body.position.y = 3.35 + Math.sin(R.t * 2 + i * 1.7) * 0.12; });
    if (!gt.resolved && gt.z >= -1.6) resolve(gt);
    if (gt.resolved && gt.z > 22) { disposeGate(gt); R.gate = null; }
  }
  for (const old of R.leaving || []) { old.z += move; old.group.position.z = old.z; }
  if (R.leaving) R.leaving = R.leaving.filter(o => o.z <= 22 || (disposeGate(o), false));

  updateFx(dt);

  R.pal += (Math.min(3, R.cleared.size / PER_STAGE) - R.pal) * Math.min(1, dt * 0.6);
  applyPalette(R.pal);

  // Camera: swoop down at the start, then follow the boat a little
  const c = S.camera, k = R.intro > 0 ? (R.intro -= dt, Math.max(0, R.intro) / 1.4) : 0, e = k * k;
  c.position.set(R.x * 0.35 + e * 6, R.cam.y + e * 9, R.cam.z + e * 6);
  if (R.shake > 0) { R.shake -= dt; const s = R.shake * 0.9; c.position.x += rand(-s, s); c.position.y += rand(-s, s) * 0.6; }
  c.lookAt(R.x * 0.5, LAYOUTS[R.layout || "signs"].lookY, -18);
  const fov = R.fov + (R.boost - 1) * 3;
  if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
}

function applyPalette(p) {
  const i = Math.min(2, Math.floor(p)), f = p - i, A = PALETTES[i], B = PALETTES[Math.min(3, i + 1)];
  const mix = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), f);
  S.skyU.top.value.copy(mix(A.top, B.top));
  S.skyU.bot.value.copy(mix(A.bot, B.bot));
  S.scene.fog.color.copy(mix(A.fog, B.fog));
  S.water.material.color.copy(mix(A.water, B.water));
  S.moonLight.color.copy(mix(A.light, B.light));
  S.starMat.opacity = A.stars + (B.stars - A.stars) * f;
}

/* ---------- Gates ---------- */
function spawnGate() {
  if (!R.playing || R.ending) return;
  if (!R.queue.length) return finish(true);
  const card = R.queue.shift();
  const { cards, correct } = choices(card);
  const zh = GMODES[R.mode].answer === "zh";
  const group = new THREE.Group();
  const lanterns = cards.map((c, i) => {
    const root = new THREE.Group(); root.position.x = LANES[i];
    const mat = new THREE.MeshStandardMaterial({ color: 0xd23a22, emissive: 0xff5a1f, emissiveIntensity: 1.05, roughness: 0.55 });
    const body = new THREE.Group();
    const ball = new THREE.Mesh(S.geo.body, mat); ball.scale.set(1, 0.88, 1);
    const capT = new THREE.Mesh(S.geo.cap, S.mats.gold); capT.position.y = 0.72;
    const capB = new THREE.Mesh(S.geo.cap, S.mats.gold); capB.position.y = -0.72;
    const tas = new THREE.Mesh(S.geo.tassel, S.mats.gold); tas.position.y = -1.15;
    const glowM = new THREE.SpriteMaterial({ map: S.glowTex, color: 0xff7a35, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 });
    const glow = new THREE.Sprite(glowM); glow.scale.set(4.2, 4.2, 1);
    body.add(ball, capT, capB, tas, glow); body.position.y = 3.35;
    const tex = R.layout === "clean" ? null : signTexture(zh ? c[0] : c[2], zh);
    const signMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
    const sign = new THREE.Mesh(S.geo.sign, signMat); sign.position.set(0, 1.25, 0.25); sign.rotation.x = -0.12;
    sign.visible = !!tex;
    const raft = new THREE.Mesh(S.geo.raft, S.mats.pad); raft.position.y = 0.08;
    root.add(raft, sign, body);
    group.add(root);
    return { root, body, mat, glowM, sign, signMat, tex, card: c, lane: i };
  });
  group.position.z = SPAWN_Z;
  S.scene.add(group);
  R.gate = { group, lanterns, card, correct, z: SPAWN_Z, resolved: false };
  R.card = card; R.reveal = false;
  renderPrompt();
  renderAnswers();
  if (R.mode !== "say") after(0.25, () => { if (R.card === card && R.playing) playCard(card); });
}

function resolve(gt) {
  gt.resolved = true;
  const card = gt.card, right = R.lane === gt.correct, chosen = gt.lanterns[R.lane];
  if (!R.answered.has(card)) { R.answered.add(card); record(card, right); }
  R.tries++;
  const rushed = R.rushing;
  R.rushing = false;
  R.reveal = true; renderPrompt(right);
  renderAnswers(gt.correct);
  if (right) {
    R.right++; R.combo++; R.bestCombo = Math.max(R.bestCombo, R.combo);
    const mult = R.combo >= 10 ? 3 : R.combo >= 5 ? 2 : 1;
    R.score += Math.round((100 + R.v * 4 + (rushed ? 50 : 0)) * mult);
    R.cleared.add(card);
    R.vTarget = Math.min(maxSpeed(), R.vTarget + 0.5);
    sfx.right(R.combo);
    launch(chosen, R.combo);
    gt.lanterns.forEach(l => { if (l !== chosen) dim(l); });
    sink(chosen, 0);
    if (R.mode === "say") after(0.35, () => playCard(card));
    if (R.combo === 5 || R.combo === 10) banner(R.combo === 5 ? "Streak ×2" : "Streak ×3", "gold");
    if (R.combo > 0 && R.combo % 8 === 0 && R.hearts < 5) { R.hearts++; after(0.6, () => banner("+1 life", "gold")); }
    const st = Math.floor(R.cleared.size / PER_STAGE);
    if (st > R.stage && R.queue.length) { R.stage = st; R.vTarget = Math.min(maxSpeed(), R.vTarget + 1); after(0.9, () => { sfx.stage(); banner("Stage " + (st + 1)); }); }
  } else {
    R.combo = 0; R.hearts--;
    if (!R.missed.includes(card)) R.missed.push(card);
    R.queue.splice(Math.min(R.queue.length, 2 + Math.floor(Math.random() * 3)), 0, card);
    R.vTarget = Math.max(baseSpeed(), R.vTarget - 2);
    sfx.wrong();
    if (!reduceMotion) R.shake = 0.45;
    ui.flash.classList.remove("on"); void ui.flash.offsetWidth; ui.flash.classList.add("on");
    dim(chosen, true, 0.3);
    gt.lanterns.forEach((l, i) => { if (l !== chosen && i !== gt.correct) dim(l); });
    pulse(gt.lanterns[gt.correct]);
    after(0.5, () => playCard(card));
  }
  paintHUD();
  if (R.hearts <= 0) { R.ending = true; after(1.3, () => finish(false)); return; }
  R.leaving = (R.leaving || []).concat(gt);
  R.gate = null;
  after(right ? 1.0 : 1.9, spawnGate);
}

// Lanterns that weren't the answer go dark and sink into the river
function dim(l, bad, wait = 0) {
  if (bad) l.mat.color.set(0x4a4a55);
  tween(0.3, k => {
    l.mat.emissiveIntensity = 1.05 * (1 - k) + (bad ? 0.05 : 0.2) * k;
    l.glowM.opacity = 0.9 * (1 - k);
  }, () => sink(l, wait));
}
function sink(l, wait) {
  after(wait, () => tween(0.5, k => {
    const s = Math.max(0.001, 1 - k);
    l.root.scale.setScalar(s); l.root.position.y = -k * 1.5;
    l.signMat.opacity = 1 - k;
  }));
}
// After a wrong answer the right lantern glows gold for a moment, then sinks too
function pulse(l) {
  l.mat.color.set(0xffc04a); l.mat.emissive.set(0xffb030); l.glowM.color.set(0xffd27a);
  tween(0.8, k => { l.body.scale.setScalar(1 + Math.sin(k * Math.PI * 3) * 0.2); }, () => sink(l, 0));
}
// Right answer: the lantern rises into the sky and bursts
function launch(l, combo) {
  l.gone = true;
  const world = new THREE.Vector3(); l.body.getWorldPosition(world);
  S.scene.attach(l.body);
  l.signMat.opacity = 1;
  const y0 = l.body.position.y, z0 = l.body.position.z;
  const gold = combo >= 5;
  if (gold) { l.mat.color.set(0xffc04a); l.mat.emissive.set(0xffa020); l.glowM.color.set(0xffd27a); }
  tween(0.6, k => {
    const e = 1 - (1 - k) * (1 - k);
    l.body.position.y = y0 + e * 2.5; l.body.position.z = z0 - e * 6;
    l.body.rotation.y = k * 3;
  }, () => {
    burst(l.body.position.clone(), gold ? [0xffd27a, 0xffa020, 0xfff1c8] : [0xff6a3a, 0xffc04a, 0xfff1c8], 70 + Math.min(combo, 10) * 12);
    sfx.pop();
    S.scene.remove(l.body);
    l.mat.dispose(); l.glowM.dispose();
  });
}
function burst(at, colors, n) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = [];
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    pos.set([at.x, at.y, at.z], i * 3);
    const th = Math.random() * Math.PI * 2, ph = Math.acos(rand(-1, 1)), sp = rand(6, 12);
    vel.push(new THREE.Vector3(Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp + 2, Math.sin(ph) * Math.sin(th) * sp));
    c.set(pick(colors)); col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 1.5, map: S.glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const pts = new THREE.Points(g, m);
  S.scene.add(pts);
  S.fx.push({ pts, vel, age: 0, life: 1.5 });
}
function updateFx(dt) {
  for (let i = S.fx.length - 1; i >= 0; i--) {
    const f = S.fx[i]; f.age += dt;
    const p = f.pts.geometry.attributes.position;
    f.vel.forEach((v, j) => { v.y -= 5 * dt; v.multiplyScalar(0.985); p.setXYZ(j, p.getX(j) + v.x * dt, p.getY(j) + v.y * dt, p.getZ(j) + v.z * dt); });
    p.needsUpdate = true;
    f.pts.material.opacity = Math.max(0, 1 - f.age / f.life);
    if (f.age >= f.life) { S.scene.remove(f.pts); f.pts.geometry.dispose(); f.pts.material.dispose(); S.fx.splice(i, 1); }
  }
}
function disposeGate(gt) {
  S.scene.remove(gt.group);
  gt.lanterns.forEach(l => { if (l.tex) l.tex.dispose(); l.signMat.dispose(); if (!l.gone) { l.mat.dispose(); l.glowM.dispose(); } });
}
function clearGates() {
  if (!S) return;
  if (R.gate) disposeGate(R.gate);
  (R.leaving || []).forEach(disposeGate);
  R.gate = null; R.leaving = [];
  S.fx.forEach(f => { S.scene.remove(f.pts); f.pts.geometry.dispose(); f.pts.material.dispose(); });
  S.fx.length = 0;
}

/* ---------- HUD ---------- */
function rush() {
  if (!R.playing || R.paused || !R.gate || R.gate.resolved) return;
  if (R.frozen) unfreeze();
  R.rushing = true;
}
// Freeze the river to think: THINKS per run. Space again (or ↑, or a steer into place then Space) lets it go.
function think() {
  if (!R.playing || R.paused) return;
  if (R.frozen) return unfreeze();
  if (!R.gate || R.gate.resolved) return;
  if (!R.thinks) { banner("No freezes left"); return; }
  R.thinks--; R.frozen = true; R.rushing = false;
  ui.root.classList.add("lr-frozen");
  paintHUD();
}
function unfreeze() {
  R.frozen = false;
  ui.root.classList.remove("lr-frozen");
  paintHUD();
}
function steer(d) {
  if (!R.playing || R.paused) return;
  R.lane = Math.max(0, Math.min(2, R.lane + d));
  paintLane();
}

/* Answer labels that stay still at the bottom: left, middle and right, like the lanes */
function applyLayout() {
  R.layout = G.layout;
  ui.root.dataset.layout = R.layout;
  const docked = R.layout === "bottom" || R.layout === "clean" || R.layout === "top";
  if (R.layout === "top") ui.top.after(ui.dock); else ui.hint.after(ui.dock);
  if (docked) ui.dock.prepend(ui.prompt); else ui.top.after(ui.prompt);
  ui.answers.innerHTML = "";
  resize();
}
function renderAnswers(correct) {
  if (R.layout === "signs" || !R.gate && correct == null) return;
  const zh = GMODES[R.mode].answer === "zh";
  if (correct == null) {
    ui.answers.innerHTML = R.gate.lanterns.map(l => `<div class="lr-ans${zh ? " zh" : ""}">${esc(zh ? l.card[0] : l.card[2])}</div>`).join("");
    paintLane();
    return;
  }
  [...ui.answers.children].forEach((b, i) => {
    b.classList.remove("on");
    b.classList.add(i === correct ? "right" : i === R.lane ? "wrong" : "fade");
  });
}
function paintLane() {
  if (R.reveal) return;
  [...ui.answers.children].forEach((b, i) => b.classList.toggle("on", i === R.lane));
}
function hearAgain() { if (R.playing && !R.paused && R.card && (R.mode !== "say" || R.reveal)) { if (state.muted) { setMuted(false); paintMute(); renderPrompt(); } playCard(R.card); } }

function renderPrompt(right) {
  const c = R.card;
  if (!c) return;
  const p = ui.prompt;
  if (R.reveal) {
    p.className = "lr-prompt lr-shown" + (right === false ? " lr-bad" : right ? " lr-good" : "");
    p.innerHTML = `<div class="lr-zh">${esc(c[0])}</div><div class="lr-py">${esc(c[1])}</div><div class="lr-en">${esc(c[2])}</div>`;
    return;
  }
  p.className = "lr-prompt";
  if (R.mode === "hear") {
    p.innerHTML = `<button type="button" class="lr-hear" data-hear>${state.muted ? ICON_MUTED : ICON_SOUND}<span>${state.muted ? "Muted · tap to unmute" : "Hear it again"}</span></button>` +
      (state.muted ? `<div class="lr-py">${esc(c[1])}</div>` : "") + `<div class="lr-q">What does it mean?</div>`;
  } else if (R.mode === "read") {
    p.innerHTML = `<div class="lr-zh">${esc(c[0])}</div><div class="lr-py">${esc(c[1])}</div><div class="lr-q">What does it mean?</div>`;
  } else {
    p.innerHTML = `<div class="lr-en big">${esc(c[2])}</div><div class="lr-q">Which is it in Chinese?</div>`;
  }
}
function paintHUD() {
  ui.think.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg><span>${R.frozen ? "Frozen · Space to go" : R.thinks + " left"}</span>`;
  ui.think.classList.toggle("on", R.frozen);
  ui.think.disabled = !R.thinks && !R.frozen;
  ui.hearts.innerHTML = Array.from({ length: Math.max(R.hearts, 3) }, (_, i) =>
    `<i class="${i < R.hearts ? "" : "lost"}"><svg viewBox="0 0 20 24" width="18" height="22"><rect x="7" y="0" width="6" height="3" fill="#e8b94a"/><ellipse cx="10" cy="12" rx="8.5" ry="9" fill="currentColor"/><rect x="7" y="20" width="6" height="2.5" fill="#e8b94a"/></svg></i>`).join("");
  ui.score.textContent = R.score.toLocaleString();
  const mult = R.combo >= 10 ? 3 : R.combo >= 5 ? 2 : 1;
  ui.combo.textContent = R.combo >= 2 ? `${R.combo} in a row${mult > 1 ? " · ×" + mult : ""}` : "";
  ui.combo.classList.toggle("hot", mult > 1);
  ui.bar.style.width = (R.cleared.size / R.total * 100) + "%";
  ui.count.textContent = R.cleared.size + " / " + R.total;
}
function banner(text, cls) {
  const b = ui.banner;
  b.textContent = text; b.className = "lr-banner" + (cls ? " " + cls : "");
  void b.offsetWidth; b.classList.add("on");
}

/* ---------- Pause, finish, quit ---------- */
function pause() {
  if (!R.playing || R.paused || R.ending) return;
  R.paused = true; cancelAnimationFrame(R.raf); stopAudio();
  ui.panel.hidden = false;
  ui.panel.innerHTML = `<div class="lr-card"><h2>Paused</h2><p class="lr-sub">${R.cleared.size} of ${R.total} words cleared · ${R.score.toLocaleString()} points</p>
    <div class="lr-btns"><button type="button" class="btn again" data-quit>Quit</button><button type="button" class="btn got" data-resume>Resume</button></div></div>`;
  ui.panel.querySelector("[data-resume]").onclick = resume;
  ui.panel.querySelector("[data-quit]").onclick = quit;
  ui.panel.querySelector("[data-resume]").focus();
}
function resume() {
  if (!R.paused) return;
  R.paused = false; ui.panel.hidden = true;
  R.last = performance.now(); R.raf = requestAnimationFrame(frame);
}
function finish(won) {
  if (!R.playing) return;
  R.ending = true;
  if (won) {
    sfx.win();
    // Finale: a few bursts over the river before the results come up
    [0, 0.25, 0.5, 0.8].forEach((d, i) => after(d, () => burst(new THREE.Vector3(rand(-8, 8), rand(10, 15), rand(-30, -20)), [[0xffd27a, 0xffa020], [0xff6a3a, 0xfff1c8], [0x9fd8ff, 0xffffff], [0xf2a7c3, 0xfff1c8]][i], 110)));
    banner("River cleared!", "gold");
  } else sfx.lose();
  after(won ? 1.8 : 0.2, () => showResults(won));
}
function showResults(won) {
  R.playing = false; cancelAnimationFrame(R.raf);
  S.renderer.render(S.scene, S.camera);
  const newBest = R.score > G.best;
  if (newBest) { G.best = R.score; try { localStorage.setItem("lanternBest", String(R.score)); } catch (e) {} }
  const acc = R.tries ? Math.round(R.right / R.tries * 100) : 0;
  const missed = R.missed.map((c, i) => `<div class="lr-mrow"><button type="button" class="lr-mplay" data-mi="${i}" aria-label="Play ${esc(c[0])}">${ICON_SOUND}</button><b>${esc(c[0])}</b><span>${esc(c[1])}</span><em>${esc(c[2])}</em></div>`).join("");
  ui.panel.hidden = false;
  ui.panel.innerHTML = `<div class="lr-card result">
    <h2>${won ? (R.missed.length ? "River cleared" : "Perfect river!") : "Out of lanterns"}</h2>
    <p class="lr-sub">${won ? srcLabel(G.src) : `You cleared ${R.cleared.size} of ${R.total} words`}</p>
    <div class="lr-stats">
      <div><b>${R.score.toLocaleString()}</b><span>${newBest && R.score ? "New best!" : "Score"}</span></div>
      <div><b>${acc}%</b><span>Right first try</span></div>
      <div><b>${R.bestCombo}</b><span>Best streak</span></div>
    </div>
    ${missed ? `<p class="lr-sub left">These tripped you up. They'll come back in Today tomorrow.</p><div class="lr-missed">${missed}</div>` : ""}
    <div class="lr-btns">
      ${R.missed.length ? `<button type="button" class="btn again" data-redo>Play these ${R.missed.length}</button>` : `<button type="button" class="btn again" data-quit>Back</button>`}
      <button type="button" class="btn got" data-again>Play again</button>
    </div>
    ${R.missed.length ? `<button type="button" class="lr-link" data-quit>Back to menu</button>` : ""}
  </div>`;
  ui.panel.querySelectorAll("[data-quit]").forEach(b => b.onclick = quit);
  ui.panel.querySelector("[data-again]").onclick = () => startRun(buildDeck(G.src));
  const redo = ui.panel.querySelector("[data-redo]");
  if (redo) redo.onclick = () => startRun(shuffle(R.missed.slice()));
  ui.panel.querySelectorAll("[data-mi]").forEach(b => b.onclick = () => playCard(R.missed[Number(b.dataset.mi)]));
  ui.panel.querySelector("[data-again]").focus();
}
function quit() {
  R.playing = false; R.paused = false; cancelAnimationFrame(R.raf); stopAudio();
  clearGates();
  ui.root.hidden = true;
  document.documentElement.classList.remove("lr-open");
  renderLauncher();
}

/* ---------- Boot ---------- */
function boot() { renderLauncher(); }
if (document.readyState === "complete") boot(); else addEventListener("load", boot);
