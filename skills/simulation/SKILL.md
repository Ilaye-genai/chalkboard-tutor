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
* No floor, grid or background. Never set a page background or your own colours.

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
