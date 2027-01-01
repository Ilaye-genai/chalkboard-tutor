---
name: simulation
description: How to design teaching simulations
---

Return only one complete HTML file with <head> and <body>.

## 2D or 3D
The request tells you which one. Use it.
* 2D: `const S = Flat();`
* 3D: `const S = Stage();`
Both are already loaded: add NO script src. Both add pause, reset and speed.

## Core rules
* It moves by itself and loops forever. In 2D the kit first draws the picture, then starts the motion; do not build your own intro.
* Label the parts, points, forces and angles the lesson uses, at most 8, each under 4 words. Draw an arc for every angle and show its value. Name still things; use short symbols on moving ones.
* Draw a moving object and its path from the SAME formula, so it never leaves the path.
* Compute everything from formulas, show units, and say if something is exaggerated.
* 2D motion and graphs ALWAYS have `S.axes(...)` with units. Circuits, optics diagrams and plane shapes do not need axes.
* Every length the question asks about or the lesson names (range, height, distance, radius, focal length, extension, wavelength) gets `S.dimension`, with its name and value written on it, so a student who does not know the word can see what it means. A pointer label is not enough. The number of dimensions does not count towards the 8 labels.
* Use dashed guides for other reference lines (normal line, level of the peak).
* No grid or background. Add ground only when something travels along it, with M.ground (below): it reaches past the whole scene and labels its own scale. Never for anything that does not move on a surface. Never set a page background or your own colours.

## Controls
Never make your own panels, buttons, inputs or CSS for them.
const s = S.slider("Angle", 0, 90, 30, v => {...}); const out = S.value("Range"); out("35.3 m")
S.animate((t, dt) => {...}) // t in seconds; loop with t % period

## 2D (world units, y points UP; widths and dot sizes are pixels)
S.axes({x: [0, 40], y: [0, 12], xName: "x (m)", yName: "y (m)"})  // cover the largest values the sliders allow by default
const path = S.line([[x,y],...], color, width, "Path"); path.set(points)
const guide = S.dash([[x1,y1],[x2,y2]], color, "Height"); guide.set(points)
const ball = S.dot(x, y, color, radius, "Ball"); ball.set(x, y)
const r = S.dimension("Range = 35.3 m", x1, y1, x2, y2, offsetPx); r.set(x1, y1, x2, y2, "Range = 31.2 m")
  // (x1,y1) to (x2,y2) is the length measured. offsetPx moves the marker aside: for left-to-right or bottom-to-top, negative puts it below or to the right. Use -48 under an x axis.
const v = S.arrow(x1, y1, x2, y2, color, "Velocity"); v.set(x1, y1, x2, y2)
const a = S.angle("30°", cx, cy, fromDeg, toDeg, radius); a.set(fromDeg, toDeg, "45°")
S.label("Ball", ball) or S.label("text", x, y)
Use these helpers. Do not append your own SVG unless no helper can draw it.

## 3D (THREE r128, no CapsuleGeometry; keep objects about 6 units across)
S.scene.add(mesh); mesh.name = "Piston"; S.label("Piston", mesh)
const a = S.angle("30°", [cx,cy,cz], [ax,ay,az], [bx,by,bz])

## Motion engine (3D only) - use it for 3D vehicles, rolling or sliding things, and collisions
A full scene (ground, objects, timeline) is for when seeing things move on a surface helps. Other 3D ideas (solids, fields, orbits) need no ground.
Colours in a scene: the kit's blues and white only. Tell two objects apart with light and dark blue (0x8ab6ff, 0x1f468c).
ALWAYS measure what the lesson names (distance, height, radius) with a labelled line:
const d = M.dimension("Distance = 20 m", [x1, y, z], [x2, y, z]); d.set(a, b, "new words")   // x, z metres; y scene units
M.dimension("Radius = 0.35 m", ...bike.radiusLine())   // call d.set(...bike.radiusLine(), words) inside draw
const S = Stage(), M = Motion(S, {length: 20, from: 0});   // metres of travel on show; every x, z below is in metres
M.ground({every: 5}); M.marker("A", 0); const B = M.marker("B", 20); B.set(15)
const ball = M.ball({radius: 0.5}); ball.set(x, z); ball.size(r)
const block = M.block(); block.set(x, z)
const bike = M.bicycle(); bike.size(wheelRadius); bike.set(x, wheelAngleRadians)
const path = M.trail(); path.draw(t => x or [x, z], t)
const at = M.line({x0, u, a}); at(t) -> {x, v}     // uniform speed or acceleration; braking stops
M.slope(angleDeg, mu) -> acceleration down a slope (tilt and draw the slope yourself)
const hit = M.collide({m1, m2, r1, r2, p1: [x, z], v1: [vx, vz], p2: [x, z], v2: [0, 0], e: 1, mu: 0});
  // hit.time (null = they miss), hit.at(t) -> {a: {p, v}, b: {p, v}}, hit.after -> {v1, v2}
  // For a glancing hit give p1 and p2 different z values.
const run = M.timeline({duration: () => seconds, events: () => [{t, name: "Collision", pause: true}], draw: t => {...}});
S.animate((t, dt) => run.update(t, dt));   // required; put ALL movement inside draw(t)
Call run.restart() after a slider changes the physics. Label objects with S.label("1 kg", ball.mesh).
Show the results with S.value: distance, time, speeds, momentum before and after.
Object sizes may be enlarged to be seen; say so.

Example (bicycle: a bigger wheel at the same turning rate arrives sooner):
const S = Stage(), M = Motion(S, {length: 100}); let r = 0.35, n = 2;   // radius m, turns per second
M.ground({every: 20}); M.marker("A", 0); M.marker("B", 100);
const bike = M.bicycle(); bike.size(r); S.label("Bicycle", bike.mesh);
const v = () => 2 * Math.PI * r * n, T = () => 100 / v(), speed = S.value("Speed"), took = S.value("A to B");
const show = () => { speed(v().toFixed(2) + " m/s"); took(T().toFixed(1) + " s"); };
const run = M.timeline({duration: T, events: () => [{t: T(), name: "Reached B"}], draw: t => bike.set(v() * t, 2 * Math.PI * n * t)});
S.slider("Wheel radius (m)", 0.25, 0.5, r, x => { r = x; bike.size(r); show(); run.restart(); });
show(); S.animate((t, dt) => run.update(t, dt));

## Colours
2D: only var(--ink) and var(--accent). 3D: light colours.

## Example (projectile, the standard to match)
const S = Flat(), g = 9.81; let u = 20, deg = 30;
const rad = () => deg * Math.PI / 180, T = () => 2 * u * Math.sin(rad()) / g;
const at = t => [u * Math.cos(rad()) * t, u * Math.sin(rad()) * t - g * t * t / 2];
const trail = () => Array.from({length: 81}, (_, i) => at(T() * i / 80));
S.axes({x: [0, 45], y: [0, 12]});
const path = S.line(trail(), "var(--accent)", 3, "Path");
const peak = S.dash([[0, 0], [0, 0]]);
const ball = S.dot(0, 0, "var(--accent)", 8, "Ball"), v = S.arrow(0, 0, 1, 1, "var(--ink)", "Velocity");
const arc = S.angle("30°", 0, 0, 0, 30, 4);
const range = S.dimension("Range", 0, 0, 1, 0, -48), high = S.dimension("Max height", 0, 0, 0, 1, -8);
S.label("Ball", ball); S.label("v", v);
const out = S.value("Time");
function guides() {
  const [x, y] = at(T() / 2);
  path.set(trail()); peak.set([[0, y], [x, y]]); 
  const R = at(T())[0];
  range.set(0, 0, R, 0, "Range = " + R.toFixed(1) + " m");
  high.set(x, 0, x, y, "Max height = " + y.toFixed(2) + " m"); arc.set(0, deg, deg + "°");
}
S.slider("Angle", 5, 45, deg, a => { deg = a; guides(); });
guides();
S.animate(t => {
  const s = t % (T() + 0.5), now = Math.min(s, T()), [x, y] = at(now);
  ball.set(x, y);
  v.set(x, y, x + 0.3 * u * Math.cos(rad()), y + 0.3 * (u * Math.sin(rad()) - g * now));
  out(now.toFixed(2) + " s");
});

## The lesson plan
The brief carries a LESSON PLAN. The tutor is explaining that exact example while you draw, so:
* Draw that scenario. Never swap in a different example.
* Make one S.slider for each parameter, with exactly the given label, start value and range.
* Calculate every position and result from those sliders.
* Draw and label every item listed under SHOW.