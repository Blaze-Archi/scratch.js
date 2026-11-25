# scratch.js

**Write JavaScript, get a real Scratch 3 project.** `scratch.js` compiles a (large) subset of
JavaScript into an `.sb3` file that opens in the official Scratch editor
([scratch.mit.edu](https://scratch.mit.edu/projects/editor/)) and TurboWarp. The output is ordinary
Scratch blocks (custom blocks, variables, lists, pen), so people can open the project, read it and remix it.

```js
// examples/tree.js (the file also sets a night-sky backdrop)
const ANGLE = 24;

/** Draw one branch and its two sub-branches, then walk back to where we started. */
function branch(length, depth) {
  if (depth === 0) return;
  setPenSize(depth * 1.4);
  setPenColor(depth > 2 ? rgb(92 + depth * 4, 58 + depth * 2, 34) : rgb(70, 170 + depth * 25, 90));
  penDown();
  move(length);
  turnLeft(ANGLE);
  branch(length * 0.74, depth - 1);
  turnRight(ANGLE * 2);
  branch(length * 0.74, depth - 1);
  turnLeft(ANGLE);
  penUp();
  move(-length);
}

sprite('Gardener', { visible: false }, () => {
  whenFlagClicked(() => {
    eraseAll();
    goToXY(0, -175);
    pointInDirection(0);
    branch(78, 10);
  });
});
```

```
$ node bin/scratchjs.js examples/tree.js -o dist/tree.sb3
wrote dist/tree.sb3 (3.8 KB, 1 sprite(s), 68 blocks)
```

<p align="center"><img src="docs/tree.png" width="420" alt="The fractal tree running in Scratch"></p>

The showcase is **[Nobe](#nobe--a-soft-body-driving-game)**, a BeamNG-style soft-body driving game
written in JavaScript and compiled to `dist/Nobe.sb3` (about 6,100 blocks): a crumpling pickup truck seen
through a real-time **3D renderer** made of pen strokes (or the classic 2D side view), a real inline-5
engine sound with an automatic gearbox, and a desert canyon test track. It runs with a keyboard or a touch
screen, so it works on phones, tablets and Chromebooks.

## Quick start

```sh
npm install                                   # acorn (parser) + dev deps for the tests
node bin/scratchjs.js examples/hello.js       # -> examples/hello.sb3
node bin/scratchjs.js game.js -o out/Game.sb3 --stats
npm test                                      # differential tests in the official Scratch VM
```

Then open the `.sb3` in Scratch with **File → Load from your computer**.

API:

```js
import { compile, compileFile } from 'scratch.js';
const { project, sb3, warnings } = compileFile('game.js'); // project = project.json object
fs.writeFileSync('game.sb3', sb3());
```

## How it works

```
JS source ─► acorn AST ─► binder (scopes, call graph, recursion, effects)
          ─► type inference (num / str / bool, integer-ness)
          ─► lowering to a block IR (constant folding, inlining, hoisting)
          ─► sb3 emitter (compact input format, shadows, menus, mutations)
          ─► zip (project.json + md5-named assets)
```

The file format follows the official serializer in `@scratch/scratch-vm`
(`src/serialization/sb3.js`), and block inputs and shadows follow scratch-gui's toolbox
(`make-toolbox-xml.js`). Both come from the Scratch Foundation's
[scratch-editor](https://github.com/scratchfoundation/scratch-editor) packages. (There is no
"scratch-studio" repository; these are the official editor sources.)

### Tested against real Scratch

* **Differential tests** (`test/differential.test.js`). Every program in `test/programs/` runs twice:
  once as plain JavaScript in Node, once compiled and run in the **official Scratch VM**. Then every list is
  compared. The programs cover arithmetic, strings, recursion (fib, Ackermann, Hanoi, mutual recursion),
  loops with `break`/`continue`, `switch`, sorting (bubble sort, quicksort), binary search, prime sieves
  and more.
* **Schema and structure tests** (`test/structure.test.js`). Every output is validated with the official
  `scratch-parser` sb3 schema. The block graph is also checked: parents and `next` links, variable and list
  references, procedure calls, and that only hexagonal blocks sit in hexagonal slots.
* **Event tests** (`test/events.test.js`). Clones, broadcasts and motion run in the VM.
* **Editor check.** Projects were loaded into the live editor at scratch.mit.edu with Playwright and
  played there. This caught a real bug: short block ids such as `"of"` collide with scratch-gui's fixed
  palette ids, so the compiler now emits Scratch-style random-looking ids.

<p align="center"><img src="docs/editor-code.png" width="640" alt="Nobe's compiled main loop in the Scratch editor"></p>

## The language

A program is a JavaScript module containing declarations plus `stage(...)` and `sprite(...)` calls.

```js
let score = 0;            // global variable (lives on the Stage)
const best = [];          // global list
const SPEED = 4;          // compile-time constant, inlined everywhere

function clamp(v, lo, hi) {            // shared function: becomes a custom block in every
  return Math.max(lo, Math.min(hi, v)); // sprite that uses it (single-return functions are inlined)
}

stage({ backdrops: ['assets/sky.svg'] }, () => {
  whenFlagClicked(() => { score = 0; });
});

sprite('Player', { costumes: ['assets/cat.svg'], x: 0, y: -100 }, () => {
  let lives = 3;          // "for this sprite only" variable (each clone gets its own copy)

  whenFlagClicked(() => {
    while (true) {        // non-warp scripts yield once per loop iteration = one frame
      if (keyPressed('left arrow')) me.x -= SPEED;
      if (keyPressed('right arrow')) me.x += SPEED;
    }
  });

  function hit(damage) {  // custom block "hit %s", run without screen refresh
    lives -= damage;
    if (lives <= 0) broadcast('game over');
  }
});
```

### Declarations

| JavaScript | Scratch |
|---|---|
| top-level `let x = 1` | Stage variable (initial value stored in the project) |
| `let x` inside `sprite(...)` | sprite-local variable ("for this sprite only") |
| `let xs = [1, 2]`, `new Array(n).fill(0)` | list (initial items stored in the project) |
| `const K = 2 * Math.PI` | compile-time constant, folded and inlined |
| `const CFG = { speed: 3 }` | compile-time object: `CFG.speed` becomes `3` |
| `let`/`const` inside a function | sprite variable named `fn.name` (non-reentrant, see recursion) |
| `import './other.js'` | other modules are merged in, so you can split big projects |

Initial values must be constants. Like in Scratch, variables keep their values between green-flag
clicks, so reset them in a `whenFlagClicked` handler.

A top-level variable or list that only one sprite uses is stored in that sprite instead of the Stage
(unless the project uses clones, which would each get their own copy). Scratch looks up a sprite's own
variables first, so this makes every access a little cheaper.


### Functions → custom blocks

* Every function becomes a **custom block** with "run without screen refresh" ticked. Put
  `"use screen refresh";` as the first statement to turn that off (for animations that use `wait`).
* `return value` is compiled to `set fn.return to value` + `stop this script`. Calls inside expressions are
  hoisted, and left-to-right evaluation order is preserved.
* Functions whose body is a single `return expr` are **inlined** (no custom block at all).
* **Recursion** works. The compiler finds recursive call cycles and saves and restores the caller's
  locals on a stack list around each recursive call.
* Default parameters work. Parameters you reassign are copied into a local first (Scratch arguments are read-only).
* Boolean parameters become hexagonal `%b` inputs.
* A `/** JSDoc */` comment above a function or handler becomes a Scratch comment.

### Events

`whenFlagClicked`, `whenKeyPressed(key)`, `whenThisSpriteClicked`, `whenStageClicked`,
`whenBackdropSwitchesTo(name)`, `whenGreaterThan('timer' | 'loudness', n)`, `whenIReceive(message)`,
`whenCloneStarts`. Each takes a function as its last argument.

### Statements and expressions

* `if`/`else`, `while`, `do…while`, `for`, `for…of` (lists and strings), `switch`, `break`, `continue`,
  `return`, `&&`/`||`/`??` (short-circuit, even with side effects), `?:`, `+=` and friends, `++`/`--`,
  template strings.
* `for (let i = a; i < b; i++)` with an unchanging bound becomes a plain `repeat (n)`. If the counter is
  mostly used as a list index, it is stored 1-based so `xs[i]` costs no extra block.
* The same **index bias** applies to any local variable or custom-block argument that is mostly used as a
  list index. Scratch lists start at 1, so `xs[k]` normally costs a `+ 1` block every time it runs. A
  biased variable is stored as k + 1, uses are weighted by loop depth, and each variable gets whichever
  choice is cheaper. Patterns like `const a = ba[i] - 1; px[a]` or `fill(pts[s] - 1)` then cost nothing at
  all.
* Constant folding and algebraic simplification (`(i - 1) + 1` → `i`), plus dead-code removal for
  constant conditions.
* `Math.*` (radians, like JS: `Math.sin(x)` becomes `sin (x * 57.29…)`), `Math.min/max/sign/trunc/atan2/hypot`.
  Degree helpers `sind`, `cosd`, `tand`, `asind`, `acosd`, `atand`, `atan2d` map straight onto Scratch's blocks.
* Strings: `s.length`, `s[i]`, `s.charAt(i)`, `s.includes(t)`, `String(x)`, `Number(s)`, `parseInt`, `join(a, b, …)`.
* Lists: `xs[i]`, `xs[i] = v`, `xs.length`, `xs.length = 0`, `push`, `pop`, `shift`, `unshift`, `splice`,
  `includes`, `indexOf`, `at`, `fill`, `forEach`, and `xs = [ … ]` to refill.
* Colours: `rgb(r, g, b)` and `rgba(r, g, b, a)` (constant colours become colour-picker values).

### Blocks

| Category | Functions |
|---|---|
| Motion | `move`, `turnRight`, `turnLeft`, `goTo('mouse' \| 'random' \| sprite)`, `goToXY`, `glideTo`, `glideToXY`, `pointInDirection`, `pointTowards`, `changeX`, `setX`, `changeY`, `setY`, `ifOnEdgeBounce`, `setRotationStyle`, `xPosition()`, `yPosition()`, `direction()` |
| Looks | `say(msg[, secs])`, `think(msg[, secs])`, `switchCostume`, `nextCostume`, `switchBackdrop`, `switchBackdropAndWait`, `nextBackdrop`, `changeSize`, `setSize`, `changeEffect(effect, n)`, `setEffect`, `clearEffects`, `show`, `hide`, `goToFront`, `goToBack`, `goForwardLayers`, `goBackwardLayers`, `costumeNumber()`, `costumeName()`, `backdropNumber()`, `backdropName()`, `size()` |
| Sound | `playSound`, `playSoundUntilDone`, `stopAllSounds`, `changeSoundEffect('pitch' \| 'pan', n)`, `setSoundEffect`, `clearSoundEffects`, `changeVolume`, `setVolume`, `volume()` |
| Events | `broadcast(msg)`, `broadcastAndWait(msg)` |
| Control | `wait(secs)`, `waitUntil(cond)`, `repeat(n, () => {…})`, `forever(() => {…})`, `stopAll()`, `stopOtherScripts()`, `createClone([sprite])`, `deleteThisClone()` |
| Sensing | `touching('mouse' \| 'edge' \| sprite)`, `touchingColor`, `colorTouchingColor`, `distanceTo`, `ask`, `answer()`, `keyPressed(key)`, `mouseDown()`, `mouseX()`, `mouseY()`, `setDragMode`, `loudness()`, `timer()`, `resetTimer()`, `sensingOf(property, sprite)`, `current(unit)`, `daysSince2000()`, `username()` |
| Pen | `eraseAll`, `stamp`, `penDown`, `penUp`, `setPenColor`, `changePen(param, n)`, `setPen(param, n)`, `changePenSize`, `setPenSize` |
| Variables | `showVariable(v)`, `hideVariable(v)`, `showList(xs)`, `hideList(xs)`, `monitor(v, { x, y, mode })` (top level) |

`me` gives property-style access to the sprite: `me.x += 5`, `me.direction = 90`, `me.size`, `me.costume`,
`me.costumeName`, `me.visible = false`, `me.ghost = 50` (any graphic effect), `me.volume`.

### Assets

```js
sprite('Car', {
  costumes: ['assets/car.svg', { name: 'wreck', file: 'assets/wreck.png', center: [40, 20] },
             { name: 'dot', svg: '<svg …>…</svg>' }],
  sounds: ['assets/engine.wav'],
  x: 0, y: 0, size: 100, direction: 90, visible: true, rotationStyle: 'left-right', costume: 'wreck',
}, () => { … });
```

SVG, PNG and JPG costumes and WAV and MP3 sounds are supported. Assets are stored by MD5, as Scratch does.

### Scratch semantics you inherit

These differences from JavaScript are deliberate: the output is honest Scratch.

* String comparison is case-insensitive (`'A' == 'a'`), and `<`/`>` compare numbers numerically.
* `%` is Scratch's floored modulo (`-1 % 3 === 2`).
* Scratch rounds `sin`/`cos` to 10 decimal places.
* Text and numbers are interchangeable, and `+` concatenates only when one side is known to be a string
  (the compiler tracks types and warns when it cannot tell).
* Scripts are threads. Loops in event handlers yield once per iteration (one frame), while functions run
  to completion. Function locals are shared between clones' threads only if a function yields mid-way.
* No objects or closures at runtime. Use lists ("structure of arrays") and plain functions.

## Nobe — a soft-body driving game

`dist/Nobe.sb3`, source in `games/nobe/nobe.js`.

<p align="center">
  <img src="docs/nobe-3d-chase.png" width="400" alt="3D chase camera at the rail crossing">
  <img src="docs/nobe-3d-creek.png" width="400" alt="Jumping the creek, seen from the front">
  <img src="docs/nobe-3d-crash.png" width="400" alt="After the crash test, in 3D">
  <img src="docs/nobe-3d-hill.png" width="400" alt="Low chase camera on the dirt hill">
  <img src="docs/nobe-3d-beams.png" width="400" alt="Beam stress view in 3D">
  <img src="docs/nobe-3d-touch.png" width="400" alt="Touch controls on a phone or tablet">
  <img src="docs/nobe-title.png" width="400" alt="Nobe title card">
  <img src="docs/nobe-drive.png" width="400" alt="The classic 2D side view">
</p>

Nobe is a soft-body driving game in the spirit of BeamNG.drive. The truck is a mesh of **nodes** (point masses)
joined by **beams**. Beams stretch and compress, **bend permanently** past their yield point, and **snap**
past their breaking point. Hit the crash-test wall at 100+ km/h and the front end folds up, the cab glass
shatters and broken panels tear off.

### The truck

The pickup is a **1:1 trace of the truck costume from the "Alpha physics engine test" project**: the same
outline, the same `#464646` body, 5 px black strokes, red tail lamp, grey headlamp over the orange front,
see-through tinted cab glass, the grey windshield pillar and the exhaust. The tyre is that project's tyre
costume, byte for byte (`games/nobe/source/truck-body.svg` and `truck-tire.svg`).

* 19 nodes and 53 beams: body panels, a strong ladder frame through the wheel arches, cross braces that keep
  panels from folding inside out, and a suspension of locating arms and damped springs.
* Every line, lamp and panel of the costume is pinned to the mesh panel it lies on (barycentric weights),
  so the artwork bends, dents and tears with the physics. The glass is a translucent costume stamped along
  the window line.

### The 3D view

Nobe starts in 3D. **C** (or the **CAM** button) cycles the camera: chase (3/4 from behind), front, high,
low chase, and the classic **2D** side view. **Q** / **E** orbit the camera, **Z** zooms. The physics is the
same 2D soft body either way. The renderer only uses the pen and costume stamps, so it runs in the
official Scratch player with no extensions.

**How it draws**

* **The 2D track is extruded across the screen.** The road is a slab: land to the horizon behind it, the
  road (lane lines, rail crossing, guardrails), and the earth cross-section at the front, which is the 2D
  game's look. Every 3D point is a 2D point plus a depth, so a node's camera rotation is computed once and
  shared by all its depth copies (near side, far side, tyres).
* **Thick strokes instead of triangles.** The road is one pen stroke per terrain segment, placed along
  the road's middle and as wide as the road is on screen. The raised land beside it works the same way.
  Only cliffs get exact quads. Flat land is a single stamp that hazes toward the horizon. The creek is a
  channel of strokes running along z to the horizon.
* **The truck.** The truck costume's artwork (fills, black lines, lamps, glass) is projected onto its near
  side. Each outline edge becomes a face across the truck's width: roof, hood, windshield, rear window,
  tailgate with tail lamps, front with headlamps and the orange bumper. Faces are shaded by the sun and
  culled with a 2D cross product. They are sorted by depth (at most 7 of them) and outlined with one
  chained black stroke. The tyres are the original costume, pre-squashed for the viewing angle with the
  spin baked in (36 costumes). Dents, torn-off panels and the beam view all work in 3D.
* **No general sorting.** The draw order falls out of the extrusion: sky, land, decorations, road,
  creek, truck, then the front of the slab. The crash wall goes before or after the truck depending on
  which side the camera is on.
* **Level of detail.** The land uses a coarser outline (2 px) than the road (0.5 px). Split points, which
  let perspective taper long straight roads, are dropped far from the camera. Decorations sit in three
  depth rows, and the far rows are the first thing the adaptive quality drops.

**Efficiency.** Everything was measured as block executions per frame while driving, in the official VM:

| | 2D view | 3D view |
|---|---|---|
| first working version | 35,700 | 70,100 |
| now | 33,300 | 50,000 |
| of which physics | 21,000 | 21,000 |
| pen draw calls (lines + dots + stamps) | about 190 | about 400 |

* **Land and terrain:**
  * flat land as one stamp;
  * separate land and road vertex sets;
  * one projection pass that keeps only the road and draws the land straight away;
  * world-space steep tests, so exact quads are only used on cliffs.
* **Strokes:** chained polylines everywhere (each `pen down` draws an extra dot); the truck's black edges
  as one stroke in outline order; guardrails as one zigzag stroke.
* **Truck:** lamp rectangles as single fat strokes (this helps the 2D view too); underside faces skipped
  while the truck is upright and the camera is above it.
* **Physics:** a snapped beam keeps zero stiffness instead of being tested every substep (both views).
* **Compiler:** the index bias described above, plus folding `x + (y - 1) + 1` into `x + y`. Both help any
  scratch.js project, not just Nobe.

### The engine sound

The engine is a real **inline-5 recording** (`games/nobe/source/i5-loop.wav`: one seamless 2-second loop,
66 engine cycles at about 3,950 RPM). `games/nobe/tools/engine-audio.js` turns it into three loops:

* **mid** (3,950 RPM): the recording itself.
* **low** (1,900 RPM) and **idle** (850 RPM): re-timed with linear prediction and pitch-synchronous overlap-add.
  * The LPC filter keeps the exhaust's tone.
  * The firing pulses are spread out to the lower RPM, so idle still sounds like the same engine.
  * It isn't a slowed-down tape: the tone stays within 1–3 dB of the original. Slowing the sample would
    have lost 15–30 dB of the high end.

In the game, an **automatic 6-speed gearbox** turns wheel speed into RPM. It has a torque converter that
flares at launch, load-based shift points, a clunk on every shift, and a rev limiter that bounces in the air.

* The engine voices crossfade between the three loops and pitch them to the exact RPM.
* Loudness follows load.
* Each loop restarts just before its end, into a short tail, so there are no gaps.

The other sounds are synthesized by `games/nobe/tools/sfx.js`: starter motor, tyre squeal, body scrape,
thuds, metal crunches, glass, exhaust pops on lift-off, gear clunks and a two-tone horn.

The sound was checked by recording the official Scratch player's WebAudio output while driving. There were
no gaps, the main harmonic followed the simulated RPM through every shift, and impacts no longer clip.

### Controls

**Keyboard:** ↑/W throttle · ↓/S brake, then reverse · ←/→ lean in the air · Space handbrake · H horn ·
R reset at the last checkpoint · B beam-stress view · X crash test · C camera (3D views and 2D) ·
Q/E orbit the 3D camera · Z zoom · M mute · P pause and help.

**Touch (phones, tablets, touch-screen Chromebooks):** tap the title card to start. On-screen controls
appear as soon as you touch the stage, and they hide again when a keyboard key is pressed.

* Hold the big **GAS** and **BRAKE** pedals to drive. Scratch only follows one finger, so when the truck is
  high in the air the pedals also tilt it: GAS lifts the nose, BRAKE drops it.
* Buttons on the right: **RESET**, **BEAMS**, **CRASH** (crash test), **CAM** (camera), **HORN** (hold)
  and **HELP**.
* If the truck ends up stuck on its roof, the game flashes **TAP RESET** (or **PRESS R**).

### The track and the look

* **Track:** a desert canyon test track. Start lot → road with speed humps → rail crossing → table-top
  dirt jump → wooden kicker over a creek → boulder moguls → big dirt hill → dry wash → highway crash-test
  runway → concrete wall. Checkpoints sit along the way.
  * The jumps are sized for 55–90 km/h: low lips with a straight launch section, and long landing slopes.
* **Scenery:** a golden-hour sky; hazy mesas and buttes on a far parallax layer; red-rock cliffs with
  junipers on a nearer one; US-style road signs, fences, guardrails and utility poles.
  * The ground is drawn in layers: earth, a soil or road-base band, the driving surface seen slightly
    from above, and a centre line on the asphalt.
* **Effects:** a soft shadow under the truck, dust and tyre smoke, sparks when the body scrapes, camera
  shake on impacts, brake-light glow and a vignette.
* **HUD:** a tachometer with gear and speed readouts, and a damage display whose silhouette turns from
  green through yellow to red.

### Performance (Chromebooks)

* Each frame is one "run without screen refresh" custom block. Physics uses three substeps per frame.
* Measured in the official player, in a test container that draws WebGL in software (slower than a real
  Chromebook's GPU):
  * Both views hold a locked 30 FPS at full detail.
  * With Chromium's CPU throttled 4×, the 2D view gets about 18 FPS and the 3D view about 11. In both,
    the adaptive quality has stepped all the way down by then.
* If the frame rate drops, the game first drops the vignette, particles and small plants (in 3D also the
  far decorations, the raised land and the guardrails), then a physics substep, then the far scenery. It
  climbs back when there is time to spare.
* Cheap tricks that keep it light (the 3D ones are in [The 3D view](#the-3d-view)):
  * the terrain outline is pre-simplified, so a flat road is one stroke;
  * the earth under it is a single stamp;
  * truck outlines and seams are chained polylines;
  * the sound sprites only talk to the audio engine when a value changes.

### Rebuild and test

```sh
node games/nobe/tools/gen-assets.js   # costumes, sounds, terrain and vehicle tables
node bin/scratchjs.js games/nobe/nobe.js -o dist/Nobe.sb3 --stats
node test/sim-nobe.mjs dist/Nobe.sb3 "space@5,x@60,up@61-200" 200   # headless crash test in the Scratch VM
AUTOPILOT=1 node test/sim-nobe.mjs dist/Nobe.sb3 "space@5,up@40-1500" 1100   # full course
node test/sim-nobe.mjs dist/Nobe.sb3 "m:0:0@3,m:186:-122@10-600" 600   # tap to start, hold the GAS pedal
```

`test/sim-nobe.mjs` plays the game in the official Scratch VM, one frame per step, and logs position,
speed, gear, RPM, damage and the sound voices. It can hold keys (`up@10-300`), touch the screen at stage
coordinates (`m:X:Y@from-to`) and set variables (`set:checkpoint:1@8`). With `AUTOPILOT=1` it also uses the
lean keys to keep the truck level.

## CLAWD profile picture

<img src="assets/avatar/clawd-avatar.png" width="160" alt="CLAWD avatar">

`assets/avatar/clawd-avatar.png` (512 px), `clawd-avatar-1024.png` and the source `clawd-avatar.svg`
show a pixel-art Clawd, winking and waving Scratch's green flag. It's generated by `assets/avatar/make-avatar.js`.

## Layout

```
bin/scratchjs.js        CLI
src/compiler.js         parsing, project structure, binder, call graph, type inference
src/lower.js            JS AST -> block IR (control flow, functions, lists, strings, math)
src/builtins.js         the Scratch block API
src/blockspec.js        block shapes and input/shadow types
src/emit.js             IR -> sb3 JSON
src/assets.js, zip.js   costumes/sounds and the .sb3 zip writer
test/                   differential, schema, structure, event and error tests
examples/               hello.js, tree.js
games/nobe/             the Nobe game (source, generated tables, assets, tools)
dist/                   compiled .sb3 files
```

MIT licensed.
