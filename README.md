# Crumbleworks — a physics sandbox game

![Bounty](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)
![Rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/5himq/best-physics-sandbox-game-20261129-0300/rank.svg)
![Reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/5himq/best-physics-sandbox-game-20261129-0300/reward.svg)

Build it, stack it, swing a wrecking ball through it, then blow it up.
Crumbleworks is a 2D physics sandbox that runs entirely from static files —
no build step, no network, no libraries. The rigid-body engine is written
from scratch for this game.

**Bounty:** [Build the best physics sandbox game](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300) on make.fun ($100 in USDC, top 50 paid).

## Screenshots

![Cover — the tower, a drawn beam, and a stone ball mid-flight](screenshots/1-cover.jpg)

![The wrecking ball caught mid-collapse](screenshots/2-collapse.jpg)

![Ramp Run — a rod-linked cart and its flying cargo](screenshots/3-ramprun.jpg)

![Shape Rain piling up on the catch beams](screenshots/4-rain.jpg)

## Play it

```sh
node serve.ts --port 8124
# open http://localhost:8124/
```

Or open `game/index.html` through any static file server. Everything is
plain HTML/CSS/JS modules; there is nothing to install.

## What you can do

- **Drag** — grab any body and throw it; the drag is a real spring joint in
  the physics world, so heavy stone feels heavy.
- **Spawn** — click to drop the selected shape: circle, box, plank,
  pentagon, hexagon, or triangle.
- **Beam** — drag out solid ramps and platforms; they collide with
  everything and can be erased.
- **Erase** — click bodies or beams to remove them.
- **Bomb** — click to detonate: a radial impulse with an adjustable blast
  radius, plus dust, shockwave rings, and camera shake.
- **Materials** — wood, stone, rubber, and ice, each with its own density,
  friction, and bounciness (mixed pairs combine both materials' traits).
- **World controls** — gravity on/off (zero-g drift), gravity strength,
  pause, single-step, and clear.
- **Six preset scenes** — Tower, Pyramid, Dominoes (a full toppling run),
  Wrecking Ball (a crane, a rod-suspended stone ball, and a crate column),
  Ramp Run (zig-zag ramps and a two-wheel cart linked by a rod), and
  Shape Rain (a catch-basin downpour).
- **Live readouts** — body and beam counts, FPS, and a "Chaos" meter fed by
  the engine's impact events.

## The engine

`game/src/physics.js` is an original impulse-based rigid-body engine:

- Circles and convex polygons with SAT narrowphase; polygon-vs-polygon
  contacts use Box2D-lite style reference-face clipping, which produces the
  two-point face contacts that keep tall stacks stable.
- Sequential-impulse solver (10 iterations × 2 substeps) with warm
  starting, restitution, Coulomb friction, penetration bias with slop, and
  body sleeping.
- Distance-constraint rods (the wrecking ball, the cart axles) and a
  spring constraint for dragging.
- Broadphase by bounding-circle rejection; the whole world steps in well
  under a frame at 60 fps.

Layout: `game/index.html` + `game/style.css` for the UI,
`game/src/materials.js` (material table), `game/src/physics.js` (engine),
`game/src/scenes.js` (preset scenes), `game/src/render.js` (canvas
renderer with per-material textures and impact effects), and
`game/src/main.js` (input, tools, game loop). The `?shot=` URLs load
deterministic pre-rolled scenes used for the screenshots above.

## License

MIT — see `LICENSE`.
