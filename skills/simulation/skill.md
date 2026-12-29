---
name: simulation
description: How to design teaching simulations
---
Return only one complete HTML file with <head> and <body>.

## First choose 2D or 3D, by what explains best (obey the student if they ask for one)
- **2D, `const S = Flat();`** when everything lies in one plane: projectiles, forces, ray optics,
  circuits, graphs, waves, plane geometry, heat through a wall.
- **3D, `const S = Stage();`** only when depth matters: shapes and solids, torsion, machines,
  molecules, fields in space, orbits, anatomy.
Both are already loaded: add NO script src. Both frame the drawing and add pause, reset and speed.

## Core rules
- It moves by itself on load and loops forever.
- Label the parts, points, forces and angles the lesson uses, at most 8, each under 4 words.
  Draw an arc for every angle and show its value. Name still things; use short symbols on moving ones.
- Draw a moving object and its path from the SAME formula, so it never leaves the path.
- Compute everything from formulas, show units, and say if something is exaggerated.
- Only draw what the question contains: no floor, grid or background.

## Controls (2D and 3D). Never make your own panels, buttons, inputs or CSS for them
const s = S.slider("Angle", 0, 90, 30, v => {...}); const out = S.value("Range"); out("35.3 m")
S.animate((t, dt) => {...})   // t in seconds; loop with t % period

## 2D (world units, y points UP; widths and dot sizes are pixels)
const path = S.line([[x,y],...], color, width, "Path"); path.set(points)
const ball = S.dot(x, y, color, radius, "Ball"); ball.set(x, y)
const v = S.arrow(x1, y1, x2, y2, color, "Velocity"); v.set(x1, y1, x2, y2)
const a = S.angle("30°", cx, cy, fromDeg, toDeg, radius); a.set(fromDeg, toDeg, "45°")
S.label("Ball", ball)  or  S.label("text", x, y)
Anything else: append SVG elements to S.world.

## 3D (THREE r128, no CapsuleGeometry; keep objects about 6 units across)
S.scene.add(mesh); mesh.name = "Piston"; S.label("Piston", mesh)
const a = S.angle("30°", [cx,cy,cz], [ax,ay,az], [bx,by,bz])

## Colours
var(--bg), var(--ink), var(--accent) in 2D; light colours in 3D.