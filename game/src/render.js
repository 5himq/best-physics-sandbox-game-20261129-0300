// render.js — canvas renderer for Crumbleworks. Draws the workshop
// backdrop, the room, drawn beams, rods, and every body with a material
// finish (wood grain, stone speckle, rubber sheen, ice shine), plus the
// transient effects: impact rings, dust puffs and explosion flashes.

import { materialOf } from './materials.js';
import { FLOOR_Y, WORLD_H, WORLD_W } from './scenes.js';

// Tiny deterministic PRNG so a body's grain/speckle is stable per frame.
function rng(seed) {
  let s = (seed * 2654435761) % 4294967296;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = []; // dust
    this.rings = [];     // impact rings {x, y, r, maxR, alpha}
    this.flashes = [];   // explosion flashes {x, y, r, alpha}
  }

  addImpact(x, y, strength) {
    this.rings.push({ x, y, r: 4, maxR: 14 + strength * 26, alpha: 0.55 });
    const n = Math.min(10, 3 + Math.floor(strength * 6));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 30 + Math.random() * 90 * strength;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        life: 0.5 + Math.random() * 0.4,
        age: 0,
        size: 1.5 + Math.random() * 2.5,
      });
    }
  }

  addExplosion(x, y, radius) {
    this.flashes.push({ x, y, r: radius * 0.4, maxR: radius, alpha: 0.85 });
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 80 + Math.random() * 260;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.6 + Math.random() * 0.5,
        age: 0,
        size: 2 + Math.random() * 3,
        hot: true,
      });
    }
  }

  updateEffects(dt) {
    for (const p of this.particles) {
      p.age += dt;
      p.vy += 300 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
    for (const r of this.rings) {
      r.r += (r.maxR - r.r) * Math.min(1, dt * 10);
      r.alpha *= Math.pow(0.02, dt);
    }
    this.rings = this.rings.filter((r) => r.alpha > 0.03);
    for (const f of this.flashes) {
      f.r += (f.maxR - f.r) * Math.min(1, dt * 9);
      f.alpha *= Math.pow(0.005, dt);
    }
    this.flashes = this.flashes.filter((f) => f.alpha > 0.03);
  }

  draw(world, ui) {
    const ctx = this.ctx;
    this.drawBackdrop(ctx);
    for (const beam of world.beams) this.drawBeam(ctx, beam);
    for (const rod of world.rods) this.drawRod(ctx, rod);
    // Shadows first, then bodies in build order.
    for (const body of world.bodies) if (!body.isStatic) this.drawShadow(ctx, body);
    for (const body of world.bodies) this.drawBody(ctx, body);
    if (ui.beamPreview) this.drawBeamPreview(ctx, ui.beamPreview);
    if (ui.dragLine) this.drawDragLine(ctx, ui.dragLine);
    if (ui.spawnGhost) this.drawSpawnGhost(ctx, ui.spawnGhost);
    this.drawEffects(ctx);
  }

  drawBackdrop(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    g.addColorStop(0, '#232733');
    g.addColorStop(0.75, '#1a1d26');
    g.addColorStop(1, '#14161c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    // Blueprint grid.
    ctx.strokeStyle = 'rgba(120, 140, 180, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += 40) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, FLOOR_Y); }
    for (let y = 0; y <= FLOOR_Y; y += 40) { ctx.moveTo(0, y + 0.5); ctx.lineTo(WORLD_W, y + 0.5); }
    ctx.stroke();
    // Floor slab.
    const fg = ctx.createLinearGradient(0, FLOOR_Y, 0, WORLD_H);
    fg.addColorStop(0, '#3d4149');
    fg.addColorStop(0.12, '#2e323a');
    fg.addColorStop(1, '#22252c');
    ctx.fillStyle = fg;
    ctx.fillRect(0, FLOOR_Y, WORLD_W, WORLD_H - FLOOR_Y);
    ctx.fillStyle = 'rgba(245, 197, 66, 0.5)';
    for (let x = 8; x < WORLD_W; x += 46) {
      ctx.save();
      ctx.translate(x, FLOOR_Y + 22);
      ctx.rotate(-0.5);
      ctx.fillRect(0, 0, 22, 6);
      ctx.restore();
    }
    ctx.fillStyle = '#565d68';
    ctx.fillRect(0, FLOOR_Y, WORLD_W, 3);
  }

  drawShadow(ctx, body) {
    const h = Math.max(0, FLOOR_Y - (body.pos.y + body.radius));
    const t = Math.max(0, 1 - h / 420);
    if (t <= 0.02) return;
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${0.30 * t})`;
    ctx.beginPath();
    ctx.ellipse(body.pos.x, FLOOR_Y + 6, body.radius * (0.7 + 0.4 * t), 6 + 3 * t, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  bodyPath(ctx, body) {
    ctx.beginPath();
    if (body.kind === 'circle') {
      ctx.arc(body.pos.x, body.pos.y, body.radius, 0, Math.PI * 2);
    } else {
      const w = body.worldVerts();
      ctx.moveTo(w[0].x, w[0].y);
      for (let i = 1; i < w.length; i++) ctx.lineTo(w[i].x, w[i].y);
      ctx.closePath();
    }
  }

  drawBody(ctx, body) {
    const mat = materialOf(body.materialName);
    this.bodyPath(ctx, body);
    ctx.fillStyle = body.isStatic ? '#4a4f58' : mat.fill;
    ctx.fill();
    ctx.save();
    this.bodyPath(ctx, body);
    ctx.clip();
    if (body.isStatic) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(body.aabb().minX, body.aabb().minY, body.aabb().maxX - body.aabb().minX, 5);
    } else if (body.materialName === 'wood') {
      this.drawWoodGrain(ctx, body);
    } else if (body.materialName === 'stone') {
      this.drawStoneSpeckle(ctx, body);
    } else if (body.materialName === 'rubber') {
      this.drawSheen(ctx, body, 'rgba(255,255,255,0.35)');
    } else if (body.materialName === 'ice') {
      this.drawSheen(ctx, body, 'rgba(255,255,255,0.55)');
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(body.aabb().minX, body.aabb().minY, body.aabb().maxX - body.aabb().minX, (body.aabb().maxY - body.aabb().minY) / 2);
    }
    // Orientation tick so rotation reads at a glance.
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(body.pos.x, body.pos.y);
    ctx.lineTo(body.pos.x + Math.cos(body.angle) * body.radius * 0.8, body.pos.y + Math.sin(body.angle) * body.radius * 0.8);
    ctx.stroke();
    ctx.restore();
    this.bodyPath(ctx, body);
    ctx.strokeStyle = body.isStatic ? '#33373e' : mat.edge;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (body.sleeping) {
      ctx.fillStyle = 'rgba(230, 238, 255, 0.75)';
      ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
      ctx.fillText('z', body.pos.x + body.radius * 0.45, body.pos.y - body.radius * 0.5);
    }
  }

  drawWoodGrain(ctx, body) {
    const rand = rng(Math.floor(body.seed));
    ctx.strokeStyle = materialOf('wood').grain;
    ctx.lineWidth = 1.6;
    const bb = body.aabb();
    const lines = 3 + Math.floor(rand() * 3);
    for (let i = 0; i < lines; i++) {
      const y = bb.minY + (bb.maxY - bb.minY) * (0.2 + 0.6 * rand());
      ctx.beginPath();
      ctx.moveTo(bb.minX + 2, y);
      ctx.bezierCurveTo(
        bb.minX + (bb.maxX - bb.minX) * 0.3, y + (rand() - 0.5) * 5,
        bb.minX + (bb.maxX - bb.minX) * 0.7, y + (rand() - 0.5) * 5,
        bb.maxX - 2, y,
      );
      ctx.stroke();
    }
  }

  drawStoneSpeckle(ctx, body) {
    const rand = rng(Math.floor(body.seed) + 7);
    ctx.fillStyle = materialOf('stone').grain;
    const bb = body.aabb();
    const n = 10 + Math.floor(rand() * 10);
    for (let i = 0; i < n; i++) {
      const x = bb.minX + rand() * (bb.maxX - bb.minX);
      const y = bb.minY + rand() * (bb.maxY - bb.minY);
      ctx.fillRect(x, y, 2.4, 2.4);
    }
  }

  drawSheen(ctx, body, colour) {
    ctx.save();
    ctx.translate(body.pos.x, body.pos.y);
    ctx.rotate(body.angle);
    const grad = ctx.createRadialGradient(-body.radius * 0.35, -body.radius * 0.4, 2, 0, 0, body.radius * 1.15);
    grad.addColorStop(0, colour);
    grad.addColorStop(0.55, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-body.radius, -body.radius, body.radius * 2, body.radius * 2);
    ctx.restore();
  }

  drawBeam(ctx, beam) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = beam.radius * 2 + 3;
    ctx.beginPath();
    ctx.moveTo(beam.a.x, beam.a.y + 3);
    ctx.lineTo(beam.b.x, beam.b.y + 3);
    ctx.stroke();
    const g = ctx.createLinearGradient(beam.a.x, beam.a.y - beam.radius, beam.a.x, beam.a.y + beam.radius);
    g.addColorStop(0, '#9aa3ad');
    g.addColorStop(0.5, '#6e767f');
    g.addColorStop(1, '#4c525a');
    ctx.strokeStyle = g;
    ctx.lineWidth = beam.radius * 2;
    ctx.beginPath();
    ctx.moveTo(beam.a.x, beam.a.y);
    ctx.lineTo(beam.b.x, beam.b.y);
    ctx.stroke();
    ctx.fillStyle = '#2f3339';
    for (const p of [beam.a, beam.b]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawRod(ctx, rod) {
    const a = rod.pointA();
    const b = rod.pointB();
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y + 2);
    ctx.lineTo(b.x, b.y + 2);
    ctx.stroke();
    ctx.strokeStyle = '#c8b280';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.fillStyle = '#8a6d3b';
    ctx.beginPath();
    ctx.arc(a.x, a.y, 3.4, 0, Math.PI * 2);
    ctx.arc(b.x, b.y, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawBeamPreview(ctx, preview) {
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(245, 197, 66, 0.9)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(preview.a.x, preview.a.y);
    ctx.lineTo(preview.b.x, preview.b.y);
    ctx.stroke();
    ctx.restore();
  }

  drawDragLine(ctx, line) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 217, 100, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(line.from.x, line.from.y);
    ctx.lineTo(line.to.x, line.to.y);
    ctx.stroke();
    ctx.restore();
  }

  drawSpawnGhost(ctx, ghost) {
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = '#ffd964';
    ctx.fillStyle = 'rgba(245, 197, 66, 0.25)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (ghost.shape === 'circle') {
      ctx.arc(ghost.x, ghost.y, ghost.size, 0, Math.PI * 2);
    } else {
      ctx.rect(ghost.x - ghost.size, ghost.y - ghost.size, ghost.size * 2, ghost.size * 2);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawEffects(ctx) {
    for (const f of this.flashes) {
      const grad = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, f.r);
      grad.addColorStop(0, `rgba(255, 240, 190, ${f.alpha})`);
      grad.addColorStop(0.4, `rgba(255, 160, 60, ${f.alpha * 0.7})`);
      grad.addColorStop(1, 'rgba(255, 120, 40, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const r of this.rings) {
      ctx.strokeStyle = `rgba(255, 230, 170, ${r.alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of this.particles) {
      const t = 1 - p.age / p.life;
      ctx.fillStyle = p.hot ? `rgba(255, ${140 + Math.floor(80 * t)}, 60, ${t})` : `rgba(190, 180, 160, ${t * 0.8})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
