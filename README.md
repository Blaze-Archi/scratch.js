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

There is also **[Rattle Run](#rattle-run--a-physics-obstacle-course-driving-game)** (`dist/RattleRun.sb3`), a
physics obstacle-course game: 16 levels, 8 vehicles, seesaws, rope bridges, lifts, swings and crates, all on
a rigid-body physics engine written in the same JavaScript dialect.

And **[Nobe Drive](#nobe-drive--free-roam-3d-node-beam-driving)** (`dist/NobeDrive.sb3`) is a free-roam
version with a true 3D node-beam truck, a separate triangle mesh drawn with stamps, two maps (a grid-lined
test ground and a city), a touch joystick, an orbit camera, slow motion and a beam view.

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

## Rattle Run — a physics obstacle-course driving game

`dist/RattleRun.sb3`, source in `games/rattle/` (`rattle.js`, `physics.js`, and the level tools).

<p align="center">
  <img src="docs/rattle-title.png" width="400" alt="Rattle Run title screen">
  <img src="docs/rattle-select.png" width="400" alt="Level select">
  <img src="docs/rattle-seesaw.png" width="400" alt="The buggy on a seesaw">
  <img src="docs/rattle-bridge.png" width="400" alt="A rope bridge sagging under the car">
  <img src="docs/rattle-logs.png" width="400" alt="The monster truck rolling over logs in the snow">
  <img src="docs/rattle-lift.png" width="400" alt="The rover riding a lift at night">
  <img src="docs/rattle-touch.png" width="400" alt="Touch pedals">
  <img src="docs/rattle-clear.png" width="400" alt="Level cleared">
</p>

Get each vehicle to the checkered flag without landing on its roof. It's in the genre of physics
obstacle-course driving games like Drive Mad, with its own levels, vehicles and look. Every level is a
short course built around one idea: a jump, a seesaw, a rope bridge, a lift, crumbling blocks, a swing, logs or
crates. The vehicle changes from level to level, and each one handles differently.

### Playing

* **Keyboard:** → (or D, ↑, W) gas · ← (or A, ↓, S) back, which brakes and then reverses. In the air, gas
  tips the nose up and back tips it down. R restarts, P pauses, M opens the level menu.
* **Touch:** tap to start, tap a level. Hold the right side of the screen for gas and the left side for back.
  The GAS and BACK pedals appear once you touch the stage. The buttons at the top right restart the level and
  open the menu.
* You crash if the roof or the driver's head touches the ground. Driving off the course also ends the run, and
  the level restarts a moment later.
* Crates smash when you hit them fast enough; slower, you just shove them. Lifts wait for you to drive on.
  Crumbling blocks fall half a second after you touch them.
* Levels unlock one by one, and the menu shows your best time on each. **U** on the level menu unlocks them all.

| # | Level | World | Vehicle | |
|---|---|---|---|---|
| 1 | First Gear | meadow | Pebble (hatchback) | hills and a small kicker |
| 2 | Hop Skip | meadow | Pickup | two gap jumps and a stair climb |
| 3 | Seesaw | meadow | Buggy | two seesaws over pits |
| 4 | Crate Escape | meadow | Pebble | crate walls to smash through, then a jump |
| 5 | Dune Hopper | desert | Buggy | dunes and a canyon jump |
| 6 | Rope Bridge | desert | Pebble | two rope bridges, one going downhill |
| 7 | Rock Crawl | desert | Rover | boulders and steep hills |
| 8 | Mesa Lift | desert | Tractor | a lift up a cliff, then the descent |
| 9 | Ice Rink | snow | Pickup | icy slopes with almost no grip |
| 10 | Log Jam | snow | Stomper (monster truck) | logs bedded in the ground, a big hill |
| 11 | Crumble | snow | Buggy | blocks that drop out from under you |
| 12 | Long Haul | snow | Bus | gaps narrower than its wheelbase |
| 13 | Swing Set | night | Pebble | platforms hanging on ropes |
| 14 | Going Up | night | Rover | a lift up, a lift down |
| 15 | Scoot | night | Scooter | a tippy two-wheeler over bumps and a jump |
| 16 | Grand Tour | night | Stomper | a bridge, a seesaw, a big jump and a crate pile |

The pickup is the truck costume from the "Alpha physics engine test" project (the same one Nobe uses), and the
engine sound is Nobe's inline-5 recording. Everything else (vehicles, scenery, sounds, levels) is generated
by the tools in `games/rattle/tools/`.

### The physics (`games/rattle/physics.js`)

A rigid-body engine in the position-based (XPBD) style, written in the scratch.js dialect so the game
compiles it and the Node tools can run the very same file.

* **Bodies:** circles, boxes, and compound bodies (a vehicle's chassis is a set of circles, some of them
  marked as its roof or head). Each frame has four substeps. Each substep:
  1. moves the bodies;
  2. pulls hinges and suspension back into line;
  3. pushes bodies out of whatever they overlap;
  4. reads the velocities back from how far everything moved.

  Angles are in degrees, so they map straight onto Scratch's `sin` and `cos` blocks.
* **Contacts** have Coulomb friction. A contact point isn't allowed to slide during a substep, up to the
  friction coefficient times the push.
  * After that, a velocity pass cancels any separating speed the push created. Without it, a light crate
    squeezed between a wheel and the ground would shoot into the air.
  * Box against box uses separating axes; box corners are rounded.
* **Wheels** are real bodies on a sprung, damped suspension axis with bump stops. The motor drives each
  wheel's spin relative to the chassis.
  * Traction isn't scripted. The spinning tyre's contact point wants to slide, and friction pushes the car
    forward.
  * The motor's reaction torque gives wheelies, and the air control tips the vehicle in mid-air.
* **Hinges, ropes and movers:**
  * Hinges are pin joints; a second pass runs near the vehicle, where a bridge carries the load. Ropes
    only pull.
  * Scripted movers: lifts wait until something touches them, ride up, wait, and come back.
  * Crumbling blocks turn dynamic after a delay. Fast-moving crates shatter.
* **Keeping it cheap in Scratch:**
  * The level's segments are bucketed into 32-px columns. Each frame, the vehicle gathers the nearby
    segments once, and each collision circle filters that short list.
  * A sweep-and-prune broad phase finds body pairs.
  * Anything that has come to rest falls asleep. A hinged group (bridge, seesaw, swing) sleeps and wakes as
    one.
  * Levels are pre-settled by the generator, so everything starts asleep and costs nothing until you get
    close.

### Levels and drawing

* **Building levels:** `tools/levels.js` describes each level with a small builder (`tools/builder.js`):
  ground paths with hills, kickers, landings and dips, plus boulders, ramps, crates, seesaws, bridges, lifts,
  swings, logs, crumbling blocks and scenery.
* **The generator** (`tools/gen-assets.js`):
  * fixes polygon windings;
  * writes the collision segments and column buckets;
  * settles the loose objects with the real physics;
  * draws each level into 480×360 SVG terrain tiles: soil, surface stripe, outline, texture, trees, signs,
    flags. Tiles that are solid ground share one costume, and empty ones are skipped.
* **Drawing a frame:** one hidden sprite stamps everything in painter's order:
  1. two parallax layers over the sky backdrop;
  2. at most four terrain tiles;
  3. crates and planks;
  4. ropes and suspension struts (pen);
  5. the chassis and wheels;
  6. dust and splinters;
  7. the HUD.

  That's about 30 draw calls per frame.
* **Fencing:** Scratch "fences" sprites so they can't leave the stage, which would shift stamps near the
  edge. So the sprite moves while wearing a huge transparent costume, then switches to the real costume and
  stamps.

### Testing and performance

* `games/rattle/tools/validate.mjs` drives every level in Node, using the game's own physics and data and a
  simple autopilot (hold gas, level out in the air, ease off in a wheelie). All 16 levels are cleared.
* `test/sim-rattle.mjs` plays the compiled project in the **official Scratch VM**. The same autopilot clears
  every level there too, and finish times match the Node runs within a few frames.
* Block executions per frame (official VM, while driving):

  | Level type | Blocks per frame |
  |---|---|
  | plain levels | about 15,000 |
  | crate levels | about 21,000 |
  | swings | about 24,000 |
  | while crossing a rope bridge | about 39,000 |

* In the official player (a test container that draws WebGL in software), every level holds a locked
  30 FPS. With Chromium's CPU throttled 4×, plain levels get about 18 FPS (the same as Nobe's 2D view) and the heaviest
  (the rope bridges) about 14.

### Rebuild and test

```sh
npm run build:rattle                                  # assets + data, then dist/RattleRun.sb3
node games/rattle/tools/validate.mjs all              # autopilot on every level (Node, same physics)
node games/rattle/tools/validate.mjs 6 --film out.png # filmstrip of a level
AUTO=1 node test/sim-rattle.mjs dist/RattleRun.sb3 "level:6@2" 600   # in the official Scratch VM
node test/sim-rattle.mjs dist/RattleRun.sb3 "m:0:0@3,m:-138:100@8,m:150:-100@20-330" 340   # touch only
```

## Nobe Drive — free-roam 3D node-beam driving

`dist/NobeDrive.sb3` (about 8,550 blocks), source in `games/nobedrive/` (`nobedrive.js`, `physics.js`,
`render.js` and the tools that build the truck, the maps, the costumes and the thumbnail).

<p align="center">
  <img src="docs/nobedrive-menu.png" width="400" alt="The map menu: GRIDMAP or CITY">
  <img src="docs/nobedrive-avenue.png" width="400" alt="Main Avenue: shops and flats with windows, street trees and lamps">
  <img src="docs/nobedrive-downtown.png" width="400" alt="Downtown: glass towers round the roundabout">
  <img src="docs/nobedrive-suburbs.png" width="400" alt="The suburbs, from the orbit camera in photo mode">
  <img src="docs/nobedrive-park.png" width="400" alt="The city park with its pond">
  <img src="docs/nobedrive-site.png" width="400" alt="The industrial yard: sheds and stacked containers">
  <img src="docs/nobedrive-grid.png" width="400" alt="The Gridmap test ground">
  <img src="docs/nobedrive-tacho.png" width="400" alt="The tachometer with seven-segment speed and gear, and the damage arc">
  <img src="docs/nobedrive-crash.png" width="400" alt="After a 130 km/h crash into the test block: the front crushed, both front wheels torn off">
  <img src="docs/nobedrive-beams.png" width="400" alt="Beam view after the crash: bent beams in red">
  <img src="docs/nobedrive-touch.png" width="400" alt="Touch joystick and buttons">
  <img src="docs/nobedrive-thumbnail.png" width="400" alt="The project thumbnail">
</p>

A free-roam game with the Nobe pickup. Unlike Nobe, whose node-beam body is a 2D side view extruded into 3D,
the truck here is a **true 3D node-beam structure**, and what you see is a **separate triangle mesh** that
rides on it.

### Playing

The game opens on a **map menu**: click a map, tap it, or press 1 or 2. The city waits behind the menu while
the camera circles the truck.

| Keyboard | |
| --- | --- |
| Arrows or WASD | drive, brake / reverse, steer |
| Space | handbrake |
| H | horn |
| R | reset the truck where it stands |
| 1–6 | jump to a place on the map (T: back to the first) |
| N | back to the map menu |
| C | camera (low chase, high chase, far) |
| O | orbit camera: drag with the mouse to swing round the truck and look from higher or lower |
| V | photo mode: hide the HUD |
| L | slow motion (a quarter speed) |
| B | beam view: beams over the truck, beams only, off |
| G | drop or shut the tailgate |
| Q / E | turn the camera 45° round the truck |
| M | full map (the minimap in the corner shows the 200 m round the truck) |
| P | pause and help |

On a touch screen you drive with a **joystick**: put your finger down anywhere on the lower part of the
screen and the stick centres under it. Push up to drive, down to brake and then reverse, sideways to
steer, all by how far you push. ORBIT, MAP, CAM and RESET are along the top, MAPS (the map menu), SLOW,
BEAMS and GATE under them. With **ORBIT** on, a drag anywhere but on the stick (bottom left) swings the
camera round the truck and up or down. Scratch only reports one finger, so you look around and drive one
at a time.

The dashboard is Nobe's **tachometer**: a needle over 0–7000 RPM with the red zone from the redline, and
the gear and speed in seven-segment digits. **Damage** is an arc beside it that fills from green through
yellow to red, with the percentage next to it. The gearbox is a 6-speed automatic. Steering gets slower
with speed, and damage builds from bent and snapped beams.

### The maps

Both maps are 940 m squares with a low wall round the edge. Number keys jump to the places named here.

* **GRIDMAP**, a test ground on concrete marked with a 10 m grid (bold lines every 50 m):
  * the **jump park** has kickers, a launch ramp, a table-top, a mega ramp with a gap and a landing
    slope, a platform, quarter pipes, a spine, steps and speed bumps;
  * at **crash test**, a runway ends in a concrete block, with parked cars, barriers and a pole to hit;
  * the **off-road** yard has hills, moguls and a rock garden;
  * **handling** has a skid pad, a slalom, a banked turn and a washboard;
  * the **drag strip** has a start line and a marker every 100 m;
  * signboards name each area.
* **CITY**, a 10 × 10 grid of blocks inside a ring road, with avenues (double yellow lines) and side streets:
  * **downtown** has glass towers around a roundabout with a monument;
  * **midtown** has shops and flats with window grids, shop windows and awnings, and a plaza with a
    fountain, palms and the town hall;
  * the **suburbs** have houses with gable roofs, lawns and trees;
  * there is a **park** with a pond, paths and a hill, a **stadium** whose stands you can drive up and fly
    off, a mall and car park, a filling station, an **industrial** yard with sheds and stacked
    containers, and a **construction site** with a crane, dirt mounds and ramps;
  * parked cars line the avenues;
  * street lamps, traffic lights, street trees, bins, hydrants, signs, cones and barriers fill the
    streets. Hit a lamp post, sign or cone and it falls over (and takes a little of your speed); it
    stands up again once it is far behind you.

### The physics (`games/nobedrive/physics.js`)

* **The node-beam truck.** 24 nodes and 78 beams in 3D, solved by position-based Verlet:
  * a frame, cab and bed that bend (plastic yield) and snap;
  * four trailing arms;
  * four springs, with bump stops, droop limits and damping.
  The tyres sit on the hub nodes. Each has a friction circle, drive and brake, and its own grip.
* **Two modes.**
  * *Rigid mode*: while nothing is about to hit the body, its nodes move as one rigid shape. The shape is
    fitted to where the springs and arms pushed it, using an angular-impulse rotation fit. The suspension
    and tyres stay fully simulated. This runs 2 substeps per frame, about 10k blocks.
  * *Nobe mode*: when a body node is about to touch a wall, a ramp or the ground, the full beam network runs
    at 3 substeps, with plastic bending and breaking (about 40k blocks).
  The truck switches back to rigid mode about 20 frames after the contact ends. Velocities and the bent
  shape are kept across the switch.
* **Parts.** The hood, the tailgate and both bumpers are pieces on their own nodes, after the hubs,
  linked to the body by links of a few kinds: a *link* keeps its length, a *cable* only pulls, a *strut*
  only pushes, a *latch* holds two nodes together until it lets go, and a *bolt* holds until a wall or
  the ground pushes its corner in hard (then all of that corner's bolts go). So:
  * the hood has a crease across its middle, propped up by struts, and folds up when the front is
    pushed back;
  * the tailgate hinges on the tail frame, is held shut by latches (G, or a hard hit, opens them) and
    hangs level on its cables;
  * a bumper can lose a corner and dangle, or come off and lie on the road.
* **Wheels come off.** A wheel is torn off when:
  * it has lost its spring or both its arms. A spring tears when stretched far past its droop limit, or
    when the hub is crushed far into the body;
  * or, while the body is bending, its hub has stayed more than 0.6 m from its place in the truck's frame
    for 6 frames. That means the suspension is wrecked.

  A loose wheel loses its spring and its arms, and stops driving and steering. It rolls on along its own
  heading, slows, tips over and lies flat. It still meets the ground and the walls near it. The truck
  drives on with the wheels it has left, scraping where one is missing.
  Parts are solved once a frame against the body (the body does not feel them: they are light), and
  ride on the rigid body while nothing is loose.
* **Slow motion** shortens the time step (velocities are kept, as when the substep count changes).
* **The camera** stays out of solids. The line from the truck out to the camera is tested at five points,
  and the camera stops short of the first one inside a solid (a wall it crashed into, a building it backed
  up to). It comes in at once and eases back out.
* **The world** is made of convex solids (boxes, houses, cars, ramps, tables, walls) and flats. The
  physics only tests the solids found through a 32 m grid near the truck. Props that fall over are found
  through a second grid and are not solid: hitting one only drags the truck back a little.

### The rendering (`games/nobedrive/render.js`)

* **The visual mesh.** 82 vertices, each pinned to up to four body nodes with affine weights (within 4 mm
  of the model), so the mesh dents and twists with the beams. In rigid mode it is posed with one matrix
  per frame.
* **Triangles from stamps.** Each triangle is split at its altitude into two right triangles. Each right
  triangle is one stamp of a costume, picked from 91 angles (1° apart), then scaled, rotated and coloured
  with the colour and brightness effects. No pen fill is needed. Small triangles use a second set (3°
  apart, a fatter bleed, on a square canvas so Scratch's 5 px minimum lets them go smaller), and the
  tiniest are pen strokes. Polygons are clipped to a box whose diagonal stays under the biggest costume
  Scratch will draw (1.5 stages wide).
* **Beam view** draws the node-beam truck as pen lines: green to red by stress and bend, springs blue,
  latches and bolts yellow.
* **Lamps and outlines.** The lamps are thin quads just outside the panels, drawn right after the panel
  they sit on. Each black outline (a pen stroke) knows the one or two faces next to it, and is drawn right
  after the last of them that faces the camera, so faces drawn later hide it where they should.
* **Culling.** Back faces are culled from their screen winding, and polygons that cross the screen edge or
  the near plane are clipped.
* **The world.** The sky, horizon and hills are backdrops (one set per map) and a panorama. The orbit
  camera's pitch is free, so it stamps a sky costume and a ground costume instead.
  * Things in view are gathered from a 64 m grid every few frames, then drawn far to near. Each map has
    its own section of the grid in the same lists.
  * Buildings sort by their far end, so a car parked in front of a long building is drawn after it.
  * A solid right next to the truck is put in front of it or behind it by its faces' planes.
  * Ground patches always go in the same order. The truck's shadow is solid, in a darker shade of the
    ground under it.
* **Windows and doors** are pen lines drawn on a building's face right after the face itself. They only
  go on faces that look out into the street, and not within 2.5 m of the camera, where one would be a
  blob filling the screen.
  * Towers get full-height window columns: a vertical line keeps its width right in perspective.
  * Flats and shops get columns cut into windows by lines in the wall's own lit colour, but only up close.
  * Round pen ends are squared off the same way.
  * Houses get windows and a door, sheds get roller doors, and container stacks get their seams.
* **The minimap** is drawn with the pen, because Scratch cannot clip a stamp to a window. It shows the
  200 m round the truck, north up, and scrolls as the truck drives.
  * Each ground patch and bigger solid is a rectangle filled with pen strokes up to 10 px thick, cut to
    the window. A frame over the window's edge hides the round ends of strokes cut off there.
  * Rectangles come from the map's 64 m grid. Each cell lists ground patches before what stands on them,
    so drawing cell by cell keeps the layers right.
  * The list of rectangles near the truck is rebuilt every 8 frames. The truck is an arrow pointing its
    way.
* **Props** (trees, lamps, traffic lights, signs, cones ...) are billboard costumes with the base at the
  rotation centre, each with its own draw distance; one that has been knocked over is turned on its side.
* **The Gridmap's grid** is pen lines clipped to the view (Liang–Barsky in camera space) and cut into
  pieces whose depth at most doubles, so each piece's pen width is about right.
* **Adaptive quality.** Below 17 FPS the draw distances and detail drop; above 26 FPS they come back. The
  city's draw distances are a little shorter than the Gridmap's.

### Performance

Block counts per frame below are every block executed (reporters included), counted in the official VM
while driving.

| Where | Full quality | Quality 1 | Quality 0 |
| --- | --- | --- | --- |
| Gridmap | 56–80k | | |
| City, suburbs, park, stadium, industry | 90–130k | | |
| City, downtown and midtown avenues | 140–165k | 100–120k | 70–95k |
| (of which the minimap) | 3–9k | | |
| The old single map's main street (for comparison) | 83k | | |

In the Scratch editor in the cloud container these were measured on (software graphics), the Gridmap holds
about 27 FPS at full quality. Downtown runs at about 14–18 FPS on quality 1 or 0, the same as the old
map's main street measured there at the same time. A machine with a real GPU does better. The game drops
quality by itself on slow machines.

### Rebuild and test

```bash
npm run build:nobedrive                                     # costumes + data, then dist/NobeDrive.sb3
node games/nobedrive/tools/world.mjs out                    # map stats, and out-1.svg / out-2.svg top-down maps
node games/nobedrive/tools/thumbnail.mjs shot.png games/nobedrive/thumbnail.png  # title over a photo-mode screenshot
node games/nobedrive/tools/t-drive.mjs                      # physics scenarios in Node (accel, brake, turn, lane, wall, jump)
node games/nobedrive/tools/t-settle.mjs                     # the truck settling on its springs
node games/nobedrive/tools/truck-build.mjs                  # visual mesh pins
```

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
games/rattle/           Rattle Run (game, physics engine, level builder and tools)
games/nobedrive/        Nobe Drive (game, 3D node-beam physics, triangle renderer, map and tools)
dist/                   compiled .sb3 files
```

MIT licensed.
