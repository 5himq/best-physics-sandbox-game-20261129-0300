// scenes.js — shape factory and the preset scenes of Crumbleworks.
// Every scene builds into a World whose floor top surface is FLOOR_Y.

import { Body, Beam, Rod, boxVerts, regularVerts, vec } from './physics.js';

export const WORLD_W = 1280;
export const WORLD_H = 800;
export const FLOOR_Y = 752;

// The room: floor and two walls, all static stone. No ceiling — the sky
// is open so rain and throws can arc in.
export function makeRoom(world) {
  const t = 48;
  world.addBody(Body.box(WORLD_W / 2, FLOOR_Y + t / 2, WORLD_W + 2 * t, t, 'stone'));
  world.addBody(Body.box(-t / 2 + 4, WORLD_H / 2, t, WORLD_H * 2, 'stone'));
  world.addBody(Body.box(WORLD_W + t / 2 - 4, WORLD_H / 2, t, WORLD_H * 2, 'stone'));
}

// Spawn one shape of the given kind. `size` is the radius / half-extent
// scale the toolbar slider sets.
export function spawnShape(world, shape, material, x, y, size, opts = {}) {
  let body;
  if (shape === 'circle') {
    body = new Body({ kind: 'circle', x, y, radius: size, material });
  } else if (shape === 'box') {
    body = new Body({ kind: 'poly', x, y, verts: boxVerts(size * 2, size * 2), material });
  } else if (shape === 'plank') {
    body = new Body({ kind: 'poly', x, y, verts: boxVerts(size * 3.4, size * 0.62), material });
  } else if (shape === 'triangle') {
    body = new Body({ kind: 'poly', x, y, verts: regularVerts(3, size * 1.25), material });
  } else if (shape === 'pentagon') {
    body = new Body({ kind: 'poly', x, y, verts: regularVerts(5, size * 1.15), material });
  } else if (shape === 'hexagon') {
    body = new Body({ kind: 'poly', x, y, verts: regularVerts(6, size * 1.15), material });
  } else {
    body = new Body({ kind: 'circle', x, y, radius: size, material });
  }
  if (opts.vel) body.vel = { ...opts.vel };
  if (opts.angVel) body.angVel = opts.angVel;
  if (opts.angle) body.angle = opts.angle;
  world.addBody(body);
  return body;
}

function block(world, x, y, w, h, material, angle = 0) {
  const b = new Body({ kind: 'poly', x, y, angle, verts: boxVerts(w, h), material });
  world.addBody(b);
  return b;
}

// A neat tower of wooden crates with stone caps, waiting to be knocked down.
// Two aligned columns carry every level, so the tower stands until the
// player breaks it.
export function sceneTower(world) {
  const baseX = 900;
  const w = 46, h = 34;
  const levels = 8;
  for (let i = 0; i < levels; i++) {
    const y = FLOOR_Y - h / 2 - i * (h + 1);
    const mat = i % 3 === 2 ? 'stone' : 'wood';
    block(world, baseX - 25, y, w, h, mat);
    block(world, baseX + 25, y, w, h, mat);
  }
  const topY = FLOOR_Y - levels * (h + 1) - 8;
  block(world, baseX, topY, 170, 16, 'wood');
  spawnShape(world, 'circle', 'rubber', baseX, topY - 26, 17);
  // Buttresses at the base.
  block(world, baseX - 92, FLOOR_Y - 12, 60, 24, 'stone');
  block(world, baseX + 92, FLOOR_Y - 12, 60, 24, 'stone');
  // A couple of loose toys on the floor to play with.
  spawnShape(world, 'circle', 'wood', 240, FLOOR_Y - 26, 26);
  spawnShape(world, 'box', 'rubber', 330, FLOOR_Y - 24, 24);
  spawnShape(world, 'pentagon', 'ice', 420, FLOOR_Y - 26, 26);
}

// A stone pyramid with a rubber ball perched on top.
export function scenePyramid(world) {
  const cx = 640;
  const w = 52, h = 30;
  const rows = 6;
  for (let r = 0; r < rows; r++) {
    const count = rows - r;
    const y = FLOOR_Y - h / 2 - r * (h + 1);
    for (let i = 0; i < count; i++) {
      const x = cx + (i - (count - 1) / 2) * (w + 2);
      block(world, x, y, w, h, r % 2 ? 'wood' : 'stone');
    }
  }
  const topY = FLOOR_Y - rows * (h + 1);
  spawnShape(world, 'circle', 'rubber', cx, topY - 20, 19);
  spawnShape(world, 'circle', 'stone', 180, FLOOR_Y - 30, 30);
  spawnShape(world, 'plank', 'wood', 1080, FLOOR_Y - 12, 30, { angle: 0.0 });
}

// A line of domino planks and a starter ball on a stub ramp.
export function sceneDominoes(world) {
  const startX = 210;
  const gap = 62;
  const w = 13, h = 92;
  for (let i = 0; i < 13; i++) {
    block(world, startX + i * gap, FLOOR_Y - h / 2, w, h, i % 2 ? 'ice' : 'wood');
  }
  // Final domino is a big stone slab that crashes onto a rubber ball pile.
  block(world, startX + 13 * gap, FLOOR_Y - 55, 18, 110, 'stone');
  spawnShape(world, 'circle', 'rubber', startX + 13 * gap + 60, FLOOR_Y - 16, 16);
  spawnShape(world, 'circle', 'rubber', startX + 13 * gap + 95, FLOOR_Y - 16, 16);
  spawnShape(world, 'circle', 'rubber', startX + 13 * gap + 78, FLOOR_Y - 44, 16);
  // Starter: a stone ball that the player drops or rolls into the first tile.
  spawnShape(world, 'circle', 'stone', startX - 90, FLOOR_Y - 24, 24);
}

// A crane, a wrecking ball on a rod, and a crate tower in its swing path.
export function sceneWrecking(world) {
  const craneX = 400;
  // Crane post and jib (static).
  const post = Body.box(craneX, FLOOR_Y - 190, 26, 380, 'stone');
  world.addBody(post);
  const jib = Body.box(craneX + 130, FLOOR_Y - 386, 300, 22, 'stone');
  world.addBody(jib);
  block(world, craneX - 40, FLOOR_Y - 12, 130, 24, 'stone');
  // The ball hangs from the jib tip, displaced so it starts mid-swing.
  const anchor = vec(craneX + 245, FLOOR_Y - 375);
  const ball = spawnShape(world, 'circle', 'stone', anchor.x + 155, anchor.y + 140, 34);
  ball.vel = vec(-70, 0);
  world.addRod(Rod.toWorld(ball, vec(0, 0), anchor));
  // Crate tower in the swing path: a single column, so the ball ploughs
  // through it instead of perching on top.
  const tx = 760;
  for (let i = 0; i < 6; i++) {
    const y = FLOOR_Y - 17 - i * 35;
    block(world, tx, y, 74, 34, i % 2 ? 'stone' : 'wood');
  }
  spawnShape(world, 'circle', 'rubber', 1050, FLOOR_Y - 20, 20);
  spawnShape(world, 'box', 'ice', 1120, FLOOR_Y - 22, 22);
}

// Zigzag beams, a wheeled cart at the top, and balls to chase it down.
export function sceneRampRun(world) {
  const beams = [
    [70, 150, 520, 260],
    [760, 300, 1210, 400],
    [70, 470, 520, 570],
    [760, 600, 1150, 690],
  ];
  for (const [x1, y1, x2, y2] of beams) {
    world.addBeam(new Beam(vec(x1, y1), vec(x2, y2), 8));
  }
  // The cart: a wooden chassis on two stone wheels, joined by rods.
  const cartX = 130, cartY = 96;
  const chassis = block(world, cartX, cartY, 110, 18, 'wood');
  const wheelL = spawnShape(world, 'circle', 'stone', cartX - 36, cartY + 24, 17);
  const wheelR = spawnShape(world, 'circle', 'stone', cartX + 36, cartY + 24, 17);
  world.addRod(new Rod(chassis, vec(-36, 8), wheelL, vec(0, 0)));
  world.addRod(new Rod(chassis, vec(36, 8), wheelR, vec(0, 0)));
  world.addRod(new Rod(wheelL, vec(0, 0), wheelR, vec(0, 0)));
  // Cargo and chasers.
  spawnShape(world, 'box', 'rubber', cartX, cartY - 26, 15);
  spawnShape(world, 'circle', 'rubber', 300, 60, 20);
  spawnShape(world, 'circle', 'ice', 420, 40, 16);
  spawnShape(world, 'pentagon', 'wood', 900, 200, 24);
  // A catch pen of crates at the bottom.
  for (let i = 0; i < 3; i++) block(world, 1060 + i * 4, FLOOR_Y - 17 - i * 35, 120, 34, 'wood');
}

// A sky full of mixed shapes, frozen at build time; they fall as one when
// the simulation runs.
export function sceneRain(world) {
  const shapes = ['circle', 'box', 'pentagon', 'hexagon', 'triangle'];
  const mats = ['wood', 'stone', 'rubber', 'ice'];
  let k = 0;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 9; col++) {
      const x = 120 + col * 128 + (row % 2) * 50;
      const y = 90 + row * 110;
      const shape = shapes[(k * 7 + row) % shapes.length];
      const mat = mats[(k * 3 + col) % mats.length];
      spawnShape(world, shape, mat, x, y, 20 + ((k * 13) % 14));
      k++;
    }
  }
  // Two catch beams to break the fall.
  world.addBeam(new Beam(vec(300, 470), vec(620, 520), 8));
  world.addBeam(new Beam(vec(700, 430), vec(1020, 490), 8));
}

export const SCENES = {
  tower: sceneTower,
  pyramid: scenePyramid,
  dominoes: sceneDominoes,
  wrecking: sceneWrecking,
  ramprun: sceneRampRun,
  rain: sceneRain,
};
