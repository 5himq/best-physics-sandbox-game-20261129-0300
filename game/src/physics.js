// physics.js — a small 2D rigid-body engine written for Crumbleworks.
//
// Shapes: circles and convex polygons (boxes are 4-vertex polygons).
// Statics: immovable polygon bodies (the room) and capsule "beams" the
// player draws. Distance rods join two bodies (or a body and the world)
// for the wrecking ball and the cart wheels. Contacts are solved with
// sequential impulses (Box2D-lite style): a Baumgarte bias velocity for
// resting penetration, accumulated normal impulses, and Coulomb friction
// clamped by the accumulated normal load. Bodies sleep when calm so
// towers stand still until something hits them.

import { materialOf, mixFriction, mixRestitution } from './materials.js';

export const vec = (x = 0, y = 0) => ({ x, y });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const scale = (a, s) => ({ x: a.x * s, y: a.y * s });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const len = (a) => Math.hypot(a.x, a.y);
const rot = (a, ang) => {
  const c = Math.cos(ang), s = Math.sin(ang);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
};

let nextId = 1;

export class Body {
  constructor({ kind, x, y, angle = 0, radius = 0, verts = null, material = 'wood', isStatic = false, densityScale = 1 }) {
    this.id = nextId++;
    this.kind = kind; // 'circle' | 'poly'
    this.pos = vec(x, y);
    this.angle = angle;
    this.vel = vec();
    this.angVel = 0;
    this.radius = radius;
    this.materialName = material;
    const mat = materialOf(material);
    this.friction = mat.friction;
    this.restitution = mat.restitution;
    this.isStatic = isStatic;
    this.sleeping = false;
    this.stillTime = 0;
    this.seed = Math.random() * 1000; // per-body variation for the renderer
    this._worldVerts = null;
    this._aabb = null;

    if (kind === 'circle') {
      this.verts = null;
      this.area = Math.PI * radius * radius;
      const mass = isStatic ? 0 : mat.density * densityScale * this.area;
      this.invMass = isStatic ? 0 : 1 / mass;
      const inertia = 0.5 * mass * radius * radius;
      this.invInertia = isStatic ? 0 : 1 / inertia;
    } else {
      // verts: local polygon corners; re-centred on the centroid below.
      this.verts = fixWinding(verts.map((p) => ({ x: p.x, y: p.y })));
      const { area, centroid, inertiaPerDensity } = polygonMeasure(this.verts);
      this.verts = this.verts.map((p) => ({ x: p.x - centroid.x, y: p.y - centroid.y }));
      this.pos = add(this.pos, rot(centroid, angle));
      this.area = Math.abs(area);
      const mass = isStatic ? 0 : mat.density * densityScale * this.area;
      this.invMass = isStatic ? 0 : 1 / mass;
      const inertia = isStatic ? 0 : mat.density * densityScale * Math.abs(inertiaPerDensity);
      this.invInertia = isStatic ? 0 : 1 / Math.max(inertia, 1e-6);
      this.radius = Math.max(...this.verts.map((p) => len(p))); // bounding circle
    }
  }

  worldVerts() {
    if (this.kind !== 'poly') return null;
    if (!this._worldVerts) {
      this._worldVerts = this.verts.map((p) => add(this.pos, rot(p, this.angle)));
    }
    return this._worldVerts;
  }

  aabb() {
    if (!this._aabb) {
      if (this.kind === 'circle') {
        this._aabb = { minX: this.pos.x - this.radius, maxX: this.pos.x + this.radius, minY: this.pos.y - this.radius, maxY: this.pos.y + this.radius };
      } else {
        const w = this.worldVerts();
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of w) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        this._aabb = { minX, maxX, minY, maxY };
      }
    }
    return this._aabb;
  }

  invalidate() {
    this._worldVerts = null;
    this._aabb = null;
  }

  pointVelocity(p) {
    const r = sub(p, this.pos);
    return { x: this.vel.x - this.angVel * r.y, y: this.vel.y + this.angVel * r.x };
  }

  applyImpulse(p, j) {
    if (this.invMass === 0) return;
    this.vel.x += j.x * this.invMass;
    this.vel.y += j.y * this.invMass;
    const r = sub(p, this.pos);
    this.angVel += cross(r, j) * this.invInertia;
    this.wake();
  }

  wake() {
    this.sleeping = false;
    this.stillTime = 0;
  }

  containsPoint(p) {
    if (this.kind === 'circle') return len(sub(p, this.pos)) <= this.radius;
    return pointInConvex(this.worldVerts(), p);
  }

  static box(x, y, w, h, material = 'stone') {
    return new Body({
      kind: 'poly', x, y, material, isStatic: true,
      verts: [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }],
    });
  }
}

function fixWinding(verts) {
  // Signed area in y-down screen space: keep it positive so the outward
  // edge normal (edge.y, -edge.x) is consistent for every polygon.
  let a = 0;
  for (let i = 0; i < verts.length; i++) {
    const p = verts[i], q = verts[(i + 1) % verts.length];
    a += p.x * q.y - q.x * p.y;
  }
  if (a < 0) verts.reverse();
  return verts;
}

function polygonMeasure(verts) {
  let area = 0, cx = 0, cy = 0, inertia = 0;
  for (let i = 0; i < verts.length; i++) {
    const p = verts[i], q = verts[(i + 1) % verts.length];
    const cr = cross(p, q);
    area += cr;
    cx += (p.x + q.x) * cr;
    cy += (p.y + q.y) * cr;
    inertia += cr * (dot(p, p) + dot(p, q) + dot(q, q));
  }
  area *= 0.5;
  const inv = 1 / (6 * area);
  return { area, centroid: { x: cx * inv, y: cy * inv }, inertiaPerDensity: inertia / 12 };
}

export function pointInConvex(verts, p) {
  let sign = 0;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i], b = verts[(i + 1) % verts.length];
    const c = cross(sub(b, a), sub(p, a));
    if (c !== 0) {
      if (sign === 0) sign = Math.sign(c);
      else if (Math.sign(c) !== sign) return false;
    }
  }
  return true;
}

export function regularVerts(n, r) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return out;
}

export function boxVerts(w, h) {
  return [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }];
}

// A drawn beam: a capsule segment, always static.
export class Beam {
  constructor(a, b, thickness = 7) {
    this.id = nextId++;
    this.a = { ...a };
    this.b = { ...b };
    this.radius = thickness;
    this.friction = 0.6;
    this.restitution = 0.15;
  }
  containsPoint(p, pad = 6) {
    return distToSegment(p, this.a, this.b) <= this.radius + pad;
  }
}

export function distToSegment(p, a, b) {
  return len(sub(p, closestOnSegment(p, a, b)));
}

export function closestOnSegment(p, a, b) {
  const ab = sub(b, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / Math.max(1e-9, dot(ab, ab))));
  return add(a, scale(ab, t));
}

// A distance rod: keeps two anchor points at a fixed distance apart.
// bodyB may be null, in which case the second anchor is a fixed world point.
export class Rod {
  constructor(bodyA, localA, bodyB, localB) {
    this.bodyA = bodyA;
    this.localA = { ...localA };
    this.bodyB = bodyB;
    this.localB = localB ? { ...localB } : null;
    this.worldB = null;
    this.rest = bodyB ? len(sub(this.pointB(), this.pointA())) : 0;
  }
  static toWorld(bodyA, localA, worldPoint) {
    const rod = new Rod(bodyA, localA, null, null);
    rod.worldB = { ...worldPoint };
    rod.rest = len(sub(worldPoint, rod.pointA()));
    return rod;
  }
  pointA() {
    return add(this.bodyA.pos, rot(this.localA, this.bodyA.angle));
  }
  pointB() {
    if (this.bodyB) return add(this.bodyB.pos, rot(this.localB, this.bodyB.angle));
    return this.worldB;
  }
}

class Contact {
  constructor(a, b, point, normal, pen) {
    this.a = a; // Body, or a beam stand-in with isBeam set
    this.b = b;
    this.point = point;
    this.normal = normal; // unit, pointing from a toward b
    this.pen = pen;
    this.normalAccum = 0;
    this.tangentAccum = 0;
    this.biasVelocity = 0;
    this.restVelocity = 0;
    this.massNormal = 0;
    this.massTangent = 0;
    this.friction = 0;
    this.restitution = 0;
    this.impactSpeed = 0;
    this.ra = null;
    this.rb = null;
  }
}

export class World {
  constructor() {
    this.bodies = [];
    this.beams = [];
    this.rods = [];
    this.gravity = 1000;
    this.gravityOn = true;
    this.allowSleep = true;
    this.time = 0;
    this.lastImpacts = []; // {x, y, strength, ring} filled each step for effects
    this.drag = null;      // {body, local, target}
  }

  addBody(body) { this.bodies.push(body); return body; }
  addBeam(beam) { this.beams.push(beam); return beam; }
  addRod(rod) { this.rods.push(rod); return rod; }

  removeBody(body) {
    this.bodies = this.bodies.filter((b) => b !== body);
    this.rods = this.rods.filter((r) => r.bodyA !== body && r.bodyB !== body);
    if (this.drag && this.drag.body === body) this.drag = null;
    // Whatever rested on the removed body must notice it is gone.
    for (const b of this.bodies) if (!b.isStatic) b.wake();
  }
  removeBeam(beam) {
    this.beams = this.beams.filter((b) => b !== beam);
    for (const b of this.bodies) if (!b.isStatic) b.wake();
  }
  clearDynamics() {
    this.bodies = this.bodies.filter((b) => b.isStatic);
    this.beams = [];
    this.rods = [];
    this.drag = null;
  }

  bodyAt(p) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (!b.isStatic && b.containsPoint(p)) return b;
    }
    return null;
  }
  beamAt(p) {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      if (this.beams[i].containsPoint(p)) return this.beams[i];
    }
    return null;
  }

  explode(x, y, radius, power) {
    const c = vec(x, y);
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      const d = sub(b.pos, c);
      const dist = len(d);
      if (dist > radius + b.radius) continue;
      const fall = Math.max(0, 1 - dist / (radius + b.radius));
      const dir = dist > 1e-4 ? scale(d, 1 / dist) : vec(0, -1);
      const j = scale(dir, power * fall * 60);
      b.wake();
      const kickPoint = add(b.pos, vec((Math.random() - 0.5) * b.radius, (Math.random() - 0.5) * b.radius));
      b.applyImpulse(kickPoint, j);
      b.angVel += (Math.random() - 0.5) * 6 * fall;
    }
    this.lastImpacts.push({ x, y, strength: 2.2, ring: true });
  }

  step(dt) {
    this.time += dt;
    this.lastImpacts.length = 0;
    const substeps = 2;
    const sdt = dt / substeps;
    for (let s = 0; s < substeps; s++) this.substep(sdt);
  }

  substep(dt) {
    const iterations = 10;

    for (const b of this.bodies) {
      if (b.invMass === 0 || b.sleeping) continue;
      if (this.gravityOn) b.vel.y += this.gravity * dt;
      b.vel.x *= 0.9995;
      b.vel.y *= 0.9995;
      b.angVel *= 0.999;
    }

    // Pointer drag: a stiff, force-capped spring on the grabbed point, so
    // a fast flick of the mouse throws the body when released.
    if (this.drag) {
      const { body, local, target } = this.drag;
      if (!body.isStatic && body.invMass > 0) {
        body.wake();
        const p = add(body.pos, rot(local, body.angle));
        const pv = body.pointVelocity(p);
        const stiffness = 240, damping = 26;
        let fx = (target.x - p.x) * stiffness - pv.x * damping;
        let fy = (target.y - p.y) * stiffness - pv.y * damping;
        const mass = 1 / body.invMass;
        const maxForce = mass * 5200;
        const fl = Math.hypot(fx, fy);
        if (fl > maxForce) { fx = fx / fl * maxForce; fy = fy / fl * maxForce; }
        body.applyImpulse(p, { x: fx * mass * dt * body.invMass, y: fy * mass * dt * body.invMass });
      }
    }

    for (const b of this.bodies) {
      if (b.invMass === 0 || b.sleeping) continue;
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      b.angle += b.angVel * dt;
    }
    for (const b of this.bodies) b.invalidate();

    const contacts = [];
    this.detect(contacts);

    for (const c of contacts) prepareContact(c, dt, this);

    for (let it = 0; it < iterations; it++) {
      for (const c of contacts) solveContact(c);
      for (const r of this.rods) solveRod(r, dt);
    }
    for (const r of this.rods) solveRodPosition(r);

    if (this.allowSleep) {
      for (const b of this.bodies) {
        if (b.invMass === 0 || b.sleeping) continue;
        const sp = dot(b.vel, b.vel);
        if (sp < 120 && Math.abs(b.angVel) < 0.25) {
          b.stillTime += dt;
          if (b.stillTime > 0.5) {
            b.sleeping = true;
            b.vel = vec();
            b.angVel = 0;
          }
        } else {
          b.stillTime = 0;
        }
      }
    }
  }

  detect(contacts) {
    const bs = this.bodies;
    for (let i = 0; i < bs.length; i++) {
      for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i], b = bs[j];
        if (a.invMass === 0 && b.invMass === 0) continue;
        if (a.sleeping && b.sleeping) continue;
        if (!aabbOverlap(a.aabb(), b.aabb())) continue;
        collideBodies(a, b, contacts);
      }
    }
    for (const b of bs) {
      if (b.invMass === 0 || b.sleeping) continue;
      for (const beam of this.beams) collideBodyBeam(b, beam, contacts);
    }
  }
}

function aabbOverlap(a, b) {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

// Relative velocity of b's contact point minus a's.
function relativeVelocity(c) {
  const va = c.a.pointVelocity(c.point);
  const vb = c.b.isBeam ? { x: 0, y: 0 } : c.b.pointVelocity(c.point);
  return { x: vb.x - va.x, y: vb.y - va.y };
}

function prepareContact(c, dt, world) {
  const a = c.a, b = c.b;
  const bInvMass = b.isBeam ? 0 : b.invMass;
  const bInvInertia = b.isBeam ? 0 : b.invInertia;
  c.ra = sub(c.point, a.pos);
  c.rb = b.isBeam ? vec() : sub(c.point, b.pos);
  const rnA = cross(c.ra, c.normal);
  const rnB = b.isBeam ? 0 : cross(c.rb, c.normal);
  const kn = a.invMass + bInvMass + a.invInertia * rnA * rnA + bInvInertia * rnB * rnB;
  c.massNormal = kn > 0 ? 1 / kn : 0;
  const tangent = vec(-c.normal.y, c.normal.x);
  const rtA = cross(c.ra, tangent);
  const rtB = b.isBeam ? 0 : cross(c.rb, tangent);
  const kt = a.invMass + bInvMass + a.invInertia * rtA * rtA + bInvInertia * rtB * rtB;
  c.massTangent = kt > 0 ? 1 / kt : 0;
  const relVel = relativeVelocity(c);
  c.impactSpeed = -dot(relVel, c.normal);
  // Cap the bias so a deeply embedded body is pushed out firmly, never launched.
  c.biasVelocity = Math.min(280, Math.max(0, c.pen - 0.5) * 0.22 / dt);
  c.restVelocity = c.impactSpeed > 60 ? c.restitution * c.impactSpeed : 0;
  if (a.sleeping && c.impactSpeed > 40) a.wake();
  if (!b.isBeam && b.sleeping && c.impactSpeed > 40) b.wake();
  if (c.impactSpeed > 170) {
    world.lastImpacts.push({ x: c.point.x, y: c.point.y, strength: Math.min(1.6, c.impactSpeed / 320) });
  }
}

function applyContactImpulse(c, j) {
  if (c.a.invMass !== 0 && !c.a.sleeping) {
    c.a.vel.x -= j.x * c.a.invMass;
    c.a.vel.y -= j.y * c.a.invMass;
    c.a.angVel -= cross(c.ra, j) * c.a.invInertia;
  }
  if (!c.b.isBeam && c.b.invMass !== 0 && !c.b.sleeping) {
    c.b.vel.x += j.x * c.b.invMass;
    c.b.vel.y += j.y * c.b.invMass;
    c.b.angVel += cross(c.rb, j) * c.b.invInertia;
  }
}

function solveContact(c) {
  const rel = relativeVelocity(c);
  const vn = dot(rel, c.normal);
  const target = Math.max(c.biasVelocity, c.restVelocity, 0);
  let lambda = c.massNormal * (target - vn);
  const oldAccum = c.normalAccum;
  c.normalAccum = Math.max(0, oldAccum + lambda);
  lambda = c.normalAccum - oldAccum;
  applyContactImpulse(c, scale(c.normal, lambda));

  const rel2 = relativeVelocity(c);
  const tangent = vec(-c.normal.y, c.normal.x);
  const vt = dot(rel2, tangent);
  let lambdaT = -vt * c.massTangent;
  const maxFriction = c.friction * c.normalAccum;
  const oldT = c.tangentAccum;
  c.tangentAccum = Math.max(-maxFriction, Math.min(maxFriction, oldT + lambdaT));
  lambdaT = c.tangentAccum - oldT;
  applyContactImpulse(c, scale(tangent, lambdaT));
}

function solveRod(rod, dt) {
  const a = rod.bodyA, b = rod.bodyB;
  const pa = rod.pointA();
  const pb = rod.pointB();
  const delta = sub(pb, pa);
  const dist = len(delta);
  if (dist < 1e-6) return;
  const n = scale(delta, 1 / dist);
  const err = dist - rod.rest;
  const va = a.pointVelocity(pa);
  const vb = b ? b.pointVelocity(pb) : { x: 0, y: 0 };
  const vn = dot(sub(vb, va), n);
  const ra = sub(pa, a.pos);
  const rb = b ? sub(pb, b.pos) : vec();
  const rnA = cross(ra, n);
  const rnB = b ? cross(rb, n) : 0;
  const kn = a.invMass + (b ? b.invMass : 0) + a.invInertia * rnA * rnA + (b ? b.invInertia * rnB * rnB : 0);
  if (kn <= 0) return;
  // Partial correction per solver iteration; the bias term pulls the rod
  // back to its rest length over a few frames instead of snapping.
  const biasVel = err * 0.3 / dt;
  const lambda = (biasVel - vn) / kn * 0.14;
  const j = scale(n, lambda);
  if (a.invMass !== 0) {
    a.vel.x -= j.x * a.invMass;
    a.vel.y -= j.y * a.invMass;
    a.angVel -= cross(ra, j) * a.invInertia;
    a.wake();
  }
  if (b && b.invMass !== 0) {
    b.vel.x += j.x * b.invMass;
    b.vel.y += j.y * b.invMass;
    b.angVel += cross(rb, j) * b.invInertia;
    b.wake();
  }
}

function solveRodPosition(rod) {
  const a = rod.bodyA, b = rod.bodyB;
  const pa = rod.pointA();
  const pb = rod.pointB();
  const delta = sub(pb, pa);
  const dist = len(delta);
  if (dist < 1e-6) return;
  const err = dist - rod.rest;
  if (Math.abs(err) < 0.02) return;
  const n = scale(delta, 1 / dist);
  const totalInv = a.invMass + (b ? b.invMass : 0);
  if (totalInv <= 0) return;
  const corr = scale(n, err * 0.5);
  if (a.invMass !== 0) {
    a.pos.x += corr.x * (a.invMass / totalInv);
    a.pos.y += corr.y * (a.invMass / totalInv);
    a.invalidate();
  }
  if (b && b.invMass !== 0) {
    b.pos.x -= corr.x * (b.invMass / totalInv);
    b.pos.y -= corr.y * (b.invMass / totalInv);
    b.invalidate();
  }
}

// ---------- Narrowphase ----------
// Contact convention: the normal points from body a toward body b, and the
// solver pushes a along -normal and b along +normal.

function pushContact(contacts, a, b, point, normal, pen) {
  if (pen <= 0) return;
  const c = new Contact(a, b, point, normal, pen);
  c.friction = mixFriction(a.friction, b.friction);
  c.restitution = mixRestitution(a.restitution, b.restitution);
  contacts.push(c);
}

function collideBodies(a, b, contacts) {
  if (a.kind === 'circle' && b.kind === 'circle') {
    const d = sub(b.pos, a.pos);
    const dist = len(d);
    const pen = a.radius + b.radius - dist;
    if (pen <= 0) return;
    const n = dist > 1e-6 ? scale(d, 1 / dist) : vec(1, 0);
    pushContact(contacts, a, b, add(a.pos, scale(n, a.radius - pen / 2)), n, pen);
    return;
  }
  if (a.kind === 'circle' && b.kind === 'poly') { collideCirclePoly(a, b, contacts, false); return; }
  if (a.kind === 'poly' && b.kind === 'circle') { collideCirclePoly(b, a, contacts, true); return; }
  collidePolyPoly(a, b, contacts);
}

function collideCirclePoly(circle, poly, contacts, flip) {
  // Signed distance from the circle centre to each edge plane (outward
  // normals), in the polygon's local frame.
  const local = rot(sub(circle.pos, poly.pos), -poly.angle);
  const verts = poly.verts;
  let maxD = -Infinity, maxNormal = null, inside = true;
  for (let i = 0; i < verts.length; i++) {
    const p = verts[i], q = verts[(i + 1) % verts.length];
    const edge = sub(q, p);
    const el = len(edge);
    if (el < 1e-9) continue;
    const n = { x: edge.y / el, y: -edge.x / el };
    const d = dot(n, sub(local, p));
    if (d > maxD) { maxD = d; maxNormal = n; }
    if (d > 0) inside = false;
  }

  let worldNormal; // from the polygon toward the circle
  let worldPoint;
  let pen;
  if (inside) {
    // Centre inside: exit through the nearest face.
    worldNormal = rot(maxNormal, poly.angle);
    pen = circle.radius - maxD;
    worldPoint = add(circle.pos, scale(worldNormal, -circle.radius));
  } else {
    // Centre outside: closest point on the polygon boundary.
    const w = poly.worldVerts();
    let cp = null, bestD = Infinity;
    for (let i = 0; i < w.length; i++) {
      const c = closestOnSegment(circle.pos, w[i], w[(i + 1) % w.length]);
      const d = len(sub(circle.pos, c));
      if (d < bestD) { bestD = d; cp = c; }
    }
    if (bestD >= circle.radius) return;
    worldNormal = bestD > 1e-6 ? scale(sub(circle.pos, cp), 1 / bestD) : rot(maxNormal, poly.angle);
    pen = circle.radius - bestD;
    worldPoint = cp;
  }
  if (!flip) {
    // a = circle, b = poly: the normal must point circle -> poly.
    pushContact(contacts, circle, poly, worldPoint, scale(worldNormal, -1), pen);
  } else {
    pushContact(contacts, poly, circle, worldPoint, worldNormal, pen);
  }
}

// Polygon vs polygon: Box2D-lite style. Find each shape's face of least
// separation; the shape whose face separates least becomes the reference
// face, and the other shape's most anti-parallel face is clipped against
// the reference face's side planes. The surviving points below the
// reference plane are the contacts — two stable points for a face-face
// stack, which is what keeps towers standing.
function faceLeastSeparation(shape, other) {
  const w = shape.worldVerts();
  const ow = other.worldVerts();
  let bestSeparation = -Infinity, bestIndex = -1;
  for (let i = 0; i < w.length; i++) {
    const p = w[i], q = w[(i + 1) % w.length];
    const edge = sub(q, p);
    const el = len(edge);
    if (el < 1e-9) continue;
    let n = { x: edge.y / el, y: -edge.x / el };
    if (dot(n, sub(shape.pos, p)) > 0) n = scale(n, -1); // outward
    let support = Infinity;
    for (const v of ow) {
      const d = dot(n, v);
      if (d < support) support = d;
    }
    const separation = support - dot(n, p);
    if (separation > bestSeparation) {
      bestSeparation = separation;
      bestIndex = i;
    }
  }
  return { separation: bestSeparation, index: bestIndex };
}

function faceNormalWorld(shape, index) {
  const w = shape.worldVerts();
  const p = w[index], q = w[(index + 1) % w.length];
  const edge = sub(q, p);
  const el = len(edge);
  let n = { x: edge.y / el, y: -edge.x / el };
  if (dot(n, sub(shape.pos, p)) > 0) n = scale(n, -1);
  return n;
}

// Keep the part of segment [p1, p2] where dot(n, p) <= offset.
function clipSegment(points, n, offset) {
  const out = [];
  if (points.length < 2) return out;
  const [p1, p2] = points;
  const d1 = dot(n, p1) - offset;
  const d2 = dot(n, p2) - offset;
  if (d1 <= 0) out.push(p1);
  if (d2 <= 0) out.push(p2);
  if (d1 * d2 < 0) {
    const t = d1 / (d1 - d2);
    out.push({ x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t });
  }
  return out;
}

function collidePolyPoly(a, b, contacts) {
  const axisA = faceLeastSeparation(a, b);
  if (axisA.separation > 0) return;
  const axisB = faceLeastSeparation(b, a);
  if (axisB.separation > 0) return;

  // Reference shape: the one whose best face separates the least (its
  // separation is closer to zero), with a small tolerance favouring a.
  let ref, inc, refIndex, refIsA;
  if (axisB.separation > axisA.separation + 0.01) {
    ref = b; inc = a; refIndex = axisB.index; refIsA = false;
  } else {
    ref = a; inc = b; refIndex = axisA.index; refIsA = true;
  }
  const refVerts = ref.worldVerts();
  const rv1 = refVerts[refIndex];
  const rv2 = refVerts[(refIndex + 1) % refVerts.length];
  const refNormal = faceNormalWorld(ref, refIndex);
  const tangent = sub(rv2, rv1);
  const tl = len(tangent);
  if (tl < 1e-9) return;
  const tan = scale(tangent, 1 / tl);

  // Incident face: the incident shape's face most anti-parallel to the
  // reference normal.
  const incVerts = inc.worldVerts();
  let incIndex = -1, bestDot = Infinity;
  for (let i = 0; i < incVerts.length; i++) {
    const n = faceNormalWorld(inc, i);
    const d = dot(n, refNormal);
    if (d < bestDot) { bestDot = d; incIndex = i; }
  }
  let points = [incVerts[incIndex], incVerts[(incIndex + 1) % incVerts.length]];
  // Clip by the reference face's two side planes.
  points = clipSegment(points, scale(tan, -1), -dot(tan, rv1));
  if (points.length < 2) return;
  points = clipSegment(points, tan, dot(tan, rv2));
  if (points.length < 1) return;

  const refOffset = dot(refNormal, rv1);
  // Contact normal must point from a toward b.
  const normal = refIsA ? refNormal : scale(refNormal, -1);
  for (const p of points) {
    const separation = dot(refNormal, p) - refOffset;
    if (separation <= 0.05) {
      pushContact(contacts, a, b, p, normal, -separation + 0.02);
    }
  }
}

function collideBodyBeam(body, beam, contacts) {
  // A beam acts as an immovable body; the contact's a-side is this stand-in.
  const standIn = {
    isBeam: true,
    friction: beam.friction,
    restitution: beam.restitution,
    invMass: 0,
    invInertia: 0,
    pos: vec(),
    pointVelocity: () => ({ x: 0, y: 0 }),
  };
  if (body.kind === 'circle') {
    const c = closestOnSegment(body.pos, beam.a, beam.b);
    const d = sub(body.pos, c);
    const dist = len(d);
    const pen = body.radius + beam.radius - dist;
    if (pen <= 0) return;
    const n = dist > 1e-6 ? scale(d, 1 / dist) : vec(0, -1);
    pushContact(contacts, standIn, body, c, n, pen);
    return;
  }
  // Polygon vs capsule beam: penetrating vertices first.
  const w = body.worldVerts();
  const found = [];
  for (const v of w) {
    const c = closestOnSegment(v, beam.a, beam.b);
    const d = sub(v, c);
    const dist = len(d);
    if (dist < beam.radius) {
      const n = dist > 1e-6 ? scale(d, 1 / dist) : vec(0, -1);
      found.push([c, n, beam.radius - dist]);
    }
  }
  // A beam endpoint buried in the polygon pushes out through the nearest edge.
  for (const endpoint of [beam.a, beam.b]) {
    if (pointInConvex(w, endpoint)) {
      let exitDir = vec(0, -1), bestD = Infinity;
      for (let i = 0; i < w.length; i++) {
        const c = closestOnSegment(endpoint, w[i], w[(i + 1) % w.length]);
        const d = len(sub(endpoint, c));
        if (d < bestD) { bestD = d; exitDir = sub(c, endpoint); }
      }
      const el = len(exitDir);
      found.push([endpoint, el > 1e-6 ? scale(exitDir, 1 / el) : vec(0, -1), beam.radius + bestD]);
    }
  }
  found.sort((x, y) => y[2] - x[2]);
  for (const [point, n, pen] of found.slice(0, 2)) {
    pushContact(contacts, standIn, body, point, n, pen);
  }
}
