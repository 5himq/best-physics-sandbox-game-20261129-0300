// materials.js — the four buildable materials of Crumbleworks and their
// physical properties. Density is mass per unit area (scaled), friction and
// restitution feed the contact solver, and the colour set drives rendering.

export const MATERIALS = {
  wood: {
    label: 'Wood',
    density: 0.0016,
    friction: 0.55,
    restitution: 0.18,
    fill: '#b07a3f',
    edge: '#7c5225',
    grain: '#96652f',
  },
  stone: {
    label: 'Stone',
    density: 0.0042,
    friction: 0.85,
    restitution: 0.08,
    fill: '#8d9299',
    edge: '#5d6167',
    grain: '#767b82',
  },
  rubber: {
    label: 'Rubber',
    density: 0.0011,
    friction: 0.95,
    restitution: 0.86,
    fill: '#e2543e',
    edge: '#a83624',
    grain: '#c94530',
  },
  ice: {
    label: 'Ice',
    density: 0.0013,
    friction: 0.05,
    restitution: 0.32,
    fill: '#a8d8ea',
    edge: '#6fa9c4',
    grain: '#c4e6f2',
  },
};

export const MATERIAL_NAMES = Object.keys(MATERIALS);

export function materialOf(name) {
  return MATERIALS[name] ?? MATERIALS.wood;
}

// Pairwise contact properties: friction mixes geometrically (so ice against
// anything stays slippery) and restitution takes the bouncier of the two.
export function mixFriction(a, b) {
  return Math.sqrt(Math.max(0, a) * Math.max(0, b));
}

export function mixRestitution(a, b) {
  return Math.max(a, b);
}
