// main.js — Crumbleworks bootstrap: builds the world, wires the toolbar
// and pointer tools, runs the fixed-step simulation loop, and provides
// the deterministic ?shot= scenes used to take the game's screenshots.

import { World, Beam, vec } from './physics.js';
import { Renderer } from './render.js';
import { FLOOR_Y, WORLD_H, WORLD_W, makeRoom, spawnShape, SCENES } from './scenes.js';

const canvas = document.getElementById('stage');
const renderer = new Renderer(canvas);
const world = new World();
makeRoom(world);
for (const b of world.bodies) b.permanent = true; // the room survives resets

const ui = {
  tool: 'drag',
  shape: 'circle',
  material: 'wood',
  size: 30,
  paused: false,
  mouse: vec(-100, -100),
  beamStart: null,
  beamPreview: null,
  dragLine: null,
  spawnGhost: null,
  lastSpawnAt: 0,
};

// ---------- world management ----------

function resetWorld() {
  world.bodies = world.bodies.filter((b) => b.permanent);
  world.beams = [];
  world.rods = [];
  world.drag = null;
  ui.beamStart = null;
  ui.beamPreview = null;
}

function loadScene(name) {
  resetWorld();
  SCENES[name](world);
  markActive('#scene-buttons', 'scene', name);
  showBanner(`${sceneTitle(name)} — build, break, rebuild.`);
}

const SCENE_TITLES = {
  tower: 'Tower',
  pyramid: 'Pyramid',
  dominoes: 'Dominoes',
  wrecking: 'Wrecking Ball',
  ramprun: 'Ramp Run',
  rain: 'Shape Rain',
};
function sceneTitle(name) { return SCENE_TITLES[name] ?? name; }

// ---------- toolbar wiring ----------

function markActive(containerSelector, dataKey, value) {
  document.querySelectorAll(`${containerSelector} button`).forEach((btn) => {
    btn.classList.toggle('active', btn.dataset[dataKey] === value);
  });
}

function wireGroup(containerSelector, dataKey, onPick) {
  document.querySelectorAll(`${containerSelector} button`).forEach((btn) => {
    btn.addEventListener('click', () => {
      markActive(containerSelector, dataKey, btn.dataset[dataKey]);
      onPick(btn.dataset[dataKey]);
    });
  });
}

wireGroup('#tool-buttons', 'tool', (tool) => { ui.tool = tool; });
wireGroup('#shape-buttons', 'shape', (shape) => { ui.shape = shape; });
wireGroup('#material-buttons', 'material', (material) => { ui.material = material; });
wireGroup('#scene-buttons', 'scene', (name) => loadScene(name));

const sizeSlider = document.getElementById('size-slider');
const sizeValue = document.getElementById('size-value');
sizeSlider.addEventListener('input', () => {
  ui.size = Number(sizeSlider.value);
  sizeValue.textContent = sizeSlider.value;
});

const gravitySlider = document.getElementById('gravity-slider');
const gravityValue = document.getElementById('gravity-value');
gravitySlider.addEventListener('input', () => {
  world.gravity = Number(gravitySlider.value);
  gravityValue.textContent = gravitySlider.value;
});

const blastSlider = document.getElementById('blast-slider');
const blastValue = document.getElementById('blast-value');
blastSlider.addEventListener('input', () => {
  blastValue.textContent = blastSlider.value;
});

const gravityToggle = document.getElementById('gravity-toggle');
function setGravity(on) {
  world.gravityOn = on;
  gravityToggle.innerHTML = on ? '&#11015; Gravity: On' : '&#11015; Gravity: Off';
  gravityToggle.classList.toggle('active', !on);
}
gravityToggle.addEventListener('click', () => setGravity(!world.gravityOn));

const pauseToggle = document.getElementById('pause-toggle');
function setPaused(p) {
  ui.paused = p;
  pauseToggle.innerHTML = p ? '&#9654; Play' : '&#10073;&#10073; Pause';
  pauseToggle.classList.toggle('active', p);
}
pauseToggle.addEventListener('click', () => setPaused(!ui.paused));

document.getElementById('step-once').addEventListener('click', () => {
  if (!ui.paused) setPaused(true);
  world.step(1 / 60);
  consumeImpacts();
});
document.getElementById('clear-all').addEventListener('click', () => resetWorld());

// ---------- banner ----------

const banner = document.getElementById('banner');
let bannerTimer = 0;
function showBanner(text) {
  banner.textContent = text;
  banner.classList.remove('hidden');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => banner.classList.add('hidden'), 2400);
}

// ---------- pointer tools ----------

function canvasPoint(evt) {
  const rect = canvas.getBoundingClientRect();
  return vec(
    (evt.clientX - rect.left) * (WORLD_W / rect.width),
    (evt.clientY - rect.top) * (WORLD_H / rect.height),
  );
}

canvas.addEventListener('pointerdown', (evt) => {
  const p = canvasPoint(evt);
  ui.mouse = p;
  canvas.setPointerCapture(evt.pointerId);
  if (ui.tool === 'drag') {
    const body = world.bodyAt(p);
    if (body) {
      body.wake();
      const local = rotateInv({ x: p.x - body.pos.x, y: p.y - body.pos.y }, body.angle);
      world.drag = { body, local, target: { ...p } };
    }
  } else if (ui.tool === 'spawn') {
    spawnAt(p);
    ui.lastSpawnAt = performance.now();
  } else if (ui.tool === 'ramp') {
    ui.beamStart = p;
    ui.beamPreview = { a: p, b: p };
  } else if (ui.tool === 'erase') {
    const body = world.bodyAt(p);
    if (body) { world.removeBody(body); return; }
    const beam = world.beamAt(p);
    if (beam) world.removeBeam(beam);
  } else if (ui.tool === 'bomb') {
    const radius = Number(blastSlider.value);
    world.explode(p.x, p.y, radius, 26);
    renderer.addExplosion(p.x, p.y, radius);
  }
});

canvas.addEventListener('pointermove', (evt) => {
  const p = canvasPoint(evt);
  ui.mouse = p;
  if (world.drag) world.drag.target = { ...p };
  if (ui.beamStart) ui.beamPreview = { a: ui.beamStart, b: p };
  if (ui.tool === 'spawn' && evt.buttons > 0 && performance.now() - ui.lastSpawnAt > 110) {
    spawnAt(p);
    ui.lastSpawnAt = performance.now();
  }
});

function endPointer(evt) {
  const p = canvasPoint(evt);
  if (world.drag) world.drag = null;
  if (ui.beamStart) {
    const a = ui.beamStart;
    const length = Math.hypot(p.x - a.x, p.y - a.y);
    if (length > 26) world.addBeam(new Beam(a, p, 7));
    ui.beamStart = null;
    ui.beamPreview = null;
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('contextmenu', (evt) => evt.preventDefault());

canvas.addEventListener('wheel', (evt) => {
  if (ui.tool !== 'spawn') return;
  evt.preventDefault();
  ui.size = Math.max(14, Math.min(64, ui.size + (evt.deltaY < 0 ? 3 : -3)));
  sizeSlider.value = String(ui.size);
  sizeValue.textContent = String(ui.size);
}, { passive: false });

function rotateInv(v, angle) {
  const c = Math.cos(-angle), s = Math.sin(-angle);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

function spawnAt(p) {
  const y = Math.min(p.y, FLOOR_Y - ui.size - 2);
  const body = spawnShape(world, ui.shape, ui.material, p.x, y, ui.size);
  body.angle = (Math.random() - 0.5) * 0.4;
  return body;
}

// ---------- keyboard ----------

const TOOL_KEYS = { d: 'drag', s: 'spawn', r: 'ramp', e: 'erase', b: 'bomb' };
window.addEventListener('keydown', (evt) => {
  if (evt.repeat) return;
  const key = evt.key.toLowerCase();
  if (key === ' ') {
    evt.preventDefault();
    setPaused(!ui.paused);
  } else if (TOOL_KEYS[key]) {
    ui.tool = TOOL_KEYS[key];
    markActive('#tool-buttons', 'tool', ui.tool);
  } else if (key === 'g') {
    setGravity(!world.gravityOn);
  } else if (key === 'c') {
    resetWorld();
  }
});

// ---------- simulation loop ----------

const statBodies = document.getElementById('stat-bodies');
const statBeams = document.getElementById('stat-beams');
const statFps = document.getElementById('stat-fps');
const chaosFill = document.getElementById('chaos-fill');

function consumeImpacts() {
  for (const impact of world.lastImpacts) {
    if (!impact.ring) renderer.addImpact(impact.x, impact.y, impact.strength);
  }
}

function totalChaos() {
  let e = 0;
  for (const b of world.bodies) {
    if (b.isStatic || b.invMass === 0) continue;
    const m = 1 / b.invMass;
    e += 0.5 * m * (b.vel.x * b.vel.x + b.vel.y * b.vel.y);
  }
  return e;
}

let lastTime = performance.now();
let accumulator = 0;
let fpsFrames = 0;
let fpsTime = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (dt > 0.1) dt = 0.1;
  fpsFrames++;
  fpsTime += dt;
  if (fpsTime >= 0.5) {
    statFps.textContent = String(Math.round(fpsFrames / fpsTime));
    fpsFrames = 0;
    fpsTime = 0;
  }
  if (!ui.paused) {
    accumulator += dt;
    const stepDt = 1 / 60;
    let steps = 0;
    while (accumulator >= stepDt && steps < 3) {
      world.step(stepDt);
      consumeImpacts();
      accumulator -= stepDt;
      steps++;
    }
    if (steps === 3) accumulator = 0;
    renderer.updateEffects(dt);
  }
  // UI overlays for the renderer.
  const overlays = { beamPreview: ui.beamPreview, dragLine: null, spawnGhost: null };
  if (world.drag) {
    overlays.dragLine = { from: world.drag.body.pos, to: ui.mouse };
  }
  if (ui.tool === 'spawn') {
    overlays.spawnGhost = { x: ui.mouse.x, y: ui.mouse.y, size: ui.size, shape: ui.shape };
  }
  renderer.draw(world, overlays);
  updateStats();
}

function updateStats() {
  let dynamics = 0;
  for (const b of world.bodies) if (!b.isStatic) dynamics++;
  statBodies.textContent = String(dynamics);
  statBeams.textContent = String(world.beams.length);
  const chaos = Math.min(100, Math.log10(1 + totalChaos()) * 22);
  chaosFill.style.width = `${chaos}%`;
}

// ---------- screenshot scenes ----------
// ?shot=<name> builds a scene, runs the simulation a fixed number of
// steps so the action is mid-flight, then freezes: the toolbar and the
// composed scene are exactly what the screenshots show.

function preroll(steps) {
  world.allowSleep = false;
  for (let i = 0; i < steps; i++) world.step(1 / 60);
  world.allowSleep = true;
  consumeImpacts();
  renderer.updateEffects(0.1);
}

function setupShot(name) {
  banner.classList.add('hidden');
  if (name === 'collapse') {
    loadSceneSilent('wrecking');
    preroll(215);
  } else if (name === 'ramprun') {
    loadSceneSilent('ramprun');
    preroll(150);
  } else if (name === 'rain') {
    loadSceneSilent('rain');
    preroll(70);
  } else {
    // cover: the tower scene, a stone ball mid-flight toward the tower,
    // loose shapes tumbling, and a player-drawn beam in place.
    loadSceneSilent('tower');
    world.addBeam(new Beam(vec(120, 560), vec(430, 640), 7));
    const ball = spawnShape(world, 'circle', 'stone', 560, 210, 30);
    ball.vel = vec(330, 40);
    const crate = spawnShape(world, 'box', 'wood', 350, 120, 24);
    crate.vel = vec(60, 0);
    crate.angVel = 1.4;
    spawnShape(world, 'circle', 'rubber', 180, 300, 20).vel = vec(120, -60);
    preroll(44);
  }
  setPaused(true);
  updateStats();
}

function loadSceneSilent(name) {
  resetWorld();
  SCENES[name](world);
  markActive('#scene-buttons', 'scene', name);
}

// ---------- start ----------

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  setupShot(shot);
} else {
  loadScene('tower');
}
requestAnimationFrame(frame);
