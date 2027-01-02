---
name: morshed
description: Make or change an animated vector character or prop with Morshed - from an idea or a generated reference image to clean vector parts drawn in code, animated as an SVG for web pages and desktop apps (the SVG runtime is how characters ship; a Rive .riv export exists only as an opt-in fallback). Side-on characters (biped), top-down game characters (three views and a facing input) and props (chests, doors, coins). Use when adding a character or prop, redrawing one, adding a part, colour, outfit or expression, adding or changing an animation state, fixing joints or art glitches, or wiring one into a web page, game or app.
---

# Animated vector characters with Morshed

Morshed turns a character drawn in Python into an **animated SVG** (`<name>.morshed.js`, played by `runtime/morshed.js`). That is the main output, for web pages and desktop apps: no dependencies, and state changes that ease like Rive's cross-fades. Ship that. `morshed build --rive` can also export a Rive file (`.riv`) of the same poses, but only as a fallback the user asks for.

Animation lives in one **pose table** (JavaScript) that moves named parts about named joints. Any character whose parts use those names plays every state.

```
reference image ─► draw.py (Python, morshed) ─► <name>.rig.json ─► morshed build ─┬─► <out>/<name>.morshed.js         animated SVG + metadata (the main output)
 project's views    --preview / --parts           parts tree, joints, art      └─► --rive: <out>/<name>.riv + stamp, <name>/scene.rml (the Rive export)
 morshed.config.js: states, poses, switches, inputs, characters ────────────────┘
                                                            morshed check ◄── every output up to date? (must pass)
```

Find Morshed first. It's either a dependency (`node_modules/morshed`) or a folder next to the project. Its README has the full reference. `morshed.config.js` in the project says which characters exist and which preset they use.

## Ground rules

- **Work through morshed's tools.** Its commands and MCP tools can be watched, undone and repeated; your own script or a hand edit can't. Draw a character from its `draw.py` only when that is the task (a new character, or the user asked for its drawing code to change). When no tool does what's needed, run `morshed unplanned add "<what was needed>" --why … --character …` (or `morshed_unplanned`), ask the user, and go on by hand only if they say yes. Looking is different: open and view any file or folder the user names, without asking.
- **Original characters only.** A style or genre is fine. A recreation of an existing character is not: no copied names, looks or model sheets.
- **Reference images stay out of git** unless the user owns them. Commit the `draw.py` scripts, the config, and whatever the build writes that the app needs.
- **Done means `morshed check` passes.** It fails while any character's art (or, with the Rive export on, its `.riv`) is missing or older than its rig or config. Run it before you say the art work is finished.
- **Don't steer toward Rive.** It's an opt-in fallback: don't turn it on, suggest it or run Rive commands unless the user asks for it, or the project already has `rive: true` in its config (or uses `--rive`). Signing in is the user's step. It needs the user's own `rive login`: never sign in or enter credentials for them. If a Rive build says the CLI isn't signed in, tell the user to run `rive login`, and don't report the Rive export as done. A Free Rive plan puts a watermark splash on published files and limits publishes per month, so say so and don't publish in a loop.

## 0. Which kind

- **Side-on character** (it stands on things and walks across the screen): the biped. Use `morshed init <name>`, `morshed.biped`, and the `biped-basic` preset (only idle; the studio's Motion library adds states from motion capture or the full preset's 34, and `--preset biped` or `require('morshed/presets/biped')` starts with all of them): a front view for acting, a side view for travel.
- **Top-down game character** (an RPG or adventure view, seen from above at a slant): use `morshed init <name> --topdown`, `morshed.topdown`, and the `topdown` preset. It has three views (down, up, side) and a `facing` input (0 down, 1 up, 2 right, 3 left) that picks the view in every state, with a centre anchor. The reference needs a down view, an up (back) view and a side view facing right. In the up view the arms go behind the body (`topdown.up(..., arms='front')` to change that), give hands their own art (`hand-l`, `u-hand-l`, ...) so they can be hidden, put a cloak or coat over the arms with `u-coat`, and draw ears (`ear-l`, `u-ear-l`, `s-ear-n`/`s-ear-f`) with their roots well inside the head, which is drawn over them.
- **Something that turns to face where it's going** (a car, a ship, a top-down shooter): one view; the app rotates it.
- **Prop** (a chest, door, coin or plant): build the tree with `Part` directly and give its config entry its own `states` and `poses`, as `examples/chest` does (`anim.js`). Props usually take `anchor: 'center'`.

## 1. A reference

Ask the user for a **turnaround**: the character in a **front view** and a **side view facing right**. Both views should have the same proportions, flat colours, a bold even outline and a plain background, with the arms a little away from the body and the legs slightly apart.

Get the image one of these ways, and record it with `morshed source` (or the editor's Source page), which keeps everything in `<character>/source/source.json`:

1. **A configured provider.** Run `morshed source providers <dir>` to see which providers have a key, and which one `generate` in `morshed.config.js` names. If one is ready, use it:
   ```bash
   morshed source generate characters/<name> --turnaround --prompt "<the user's description>"            # the project's views, left to right
   morshed source generate characters/<name> --prompt "<change>" --reference base                     # from the chosen image
   ```
   `--turnaround` turns a plain description into the model-sheet request the drawing step needs. Each image is a paid request on the user's account. Keep `--count` at 1 or 2, and ask before making more or before running several rounds.
2. **No provider ready.** Ask the user which they'd like: `openai` (`OPENAI_API_KEY`), `gemini` (`GEMINI_API_KEY`), or neither. They set the key themselves, in their shell or in a git-ignored `.env` next to `morshed.config.js`. **Never ask them to paste a key into the chat, never write a key into any file, and never print one.**
3. **No API at all.** The user makes the image in any tool (ChatGPT, an image app, their own drawing), and you `morshed source import` it. Or, if you have a browser and the user agrees, drive *their own* signed-in image tool for them. They sign in themselves; you never enter credentials.

Then:
- `import <dir> <image|video> [--time T | --frame N]` and `frame` bring in an image or a video frame.
- `choose` picks the base (`image`, `frame:N` or `g1:2`).
- `use --view <view> --column i/n --stage WxH` writes the fitted `reference-<view>.png` beside `draw.py`, one per view the character has (`morshed project show` lists the project's views with their kinds; a turnaround sheet has them left to right, so `--column 2/3` is the second of three). With no `--view`, the column's view, else the first without a reference.

Characters must be original: describe the user's character, never "like <existing character>". The turnaround prompt already asks for an original design.

**Draw over the reference; don't trace it.** Auto-tracing generated art gives lumpy outlines and parts that don't separate at the joints, so they tear when posed.

## 2. Draw the parts in code

Start a project with `morshed init <name>`. It writes `morshed.config.js` and a starter `characters/<name>/draw.py`. For a richer model, copy an example from Morshed's `examples/`.

Helpers live in `morshed.vec`; all take absolute SVG path data in stage pixels:
- `capsule(x1, y1, x2, y2, r1, r2)`: a tapered limb with round ends. Use it for every arm and leg segment.
- `capsule_open(...)`: the same outline without the start cap.
- `ellipse`, `fill(d, colour, outline=True)`, `line(d)`, `band`. Set the outline colour and width once with `set_style(ink=..., line=...)`.
- `sample` and `poly_d` work with shapely for geometry such as cutting a patch to an outline (see `clip()` in the examples).

**Rules that keep the rig clean when it moves:**

1. **Each moving piece is its own part.** With the biped preset, use the art names listed at the top of `morshed/biped.py`: `head`, `torso`, `upper-arm-l`, `forearm-l`, `thigh-l`, `shin-l`, `eye-white-l`, `pupil-l`, `brow-l`, `mouth-smile|flat|o|pant`, … and the side view's `s-` names, where `-n`/`-f` mark the near and far limb. Leaving a part out is fine; it comes out empty.
2. **Round joints.** A child limb (forearm, shin) starts with an **unoutlined** round cap centred on its pivot, a hair narrower than the parent's end, and is drawn in front of it:

   ```python
   [fill(capsule(*a, *b, r1, r2), COLOUR, False), line(capsule_open(*a, *b, r1, r2))]
   ```

   Hips sit under the thighs' caps. Then a bent elbow or knee shows no gap and no doubled outline.
3. **Joints at the cap centres.** Pivots go in `JOINTS` / `SIDE_JOINTS`, in stage coordinates, at the centre of each round cap.
4. **Side view far limbs** are the near ones shifted a little (`FAR_DX`) and a shade darker.
5. **Mirror, don't redraw.** `mx(x)` mirrors about the centre line, so left and right stay identical.
6. **Expressions are alternatives** that share a joint (the mouths). The preset shows one per state through the `mouth` switch. `morshed parts <char> expressions new <group> <name> [--from <option>] [--default]` starts another as a copy in every view: redraw each copy with `path`. `expressions set-default <group> <option>` picks the one it has.

The script ends by building the character:

```python
ch = Character('name', box=(W, H), scale=RIG_UNITS / STAGE_PX, feet=(W / 2, H - 4), stroke_scale=2)
ch.view('front', biped.front(P, JOINTS), feet=(CX, 950), reference='reference-front.png')
ch.view('side', biped.side(S, SIDE_JOINTS), feet=(CX, 950), reference='reference-side.png')
ch.group('mouth', biped.groups()['mouth'])
ch.run()
```

- **`box`** is the character's size as the app places it, in rig units.
- **`scale`** maps the stage drawing into the box, for example (head top to sole in rig units) / (the same in stage px).
- **`stroke_scale`** thickens outlines that would be too thin once small.

For a creature that isn't a biped (a snake, a bird), build the tree yourself with `Part(name, pivot, [art and child Parts])` and write a pose table to match.

**Check the drawing** (needs `pip install shapely pymupdf pillow`):
- `python3 draw.py --preview` writes `preview-front.png` and `preview-side.png`, each with the reference beside the drawing. Look at them with Read and compare silhouette, proportions and where the joints sit.
- `python3 draw.py --turn` writes `preview-turn.png`: every view (side views also mirrored) at the stage size and at game size, open and blinking. Check it for things that change abruptly as the character turns: ears, eyes, hands, hats.
- For eyes that should match across views, draw them all from one `morshed.eyes.Eye` design (`EYE.at(x, y)` for front and near eyes, `EYE.far(x, y, foreshorten=, occlude=[...])` for a three-quarter head's far eye) instead of separate ellipses per view. `--turn` warns when an eye is mostly covered by a hat or nose.
- `morshed editor` opens the studio: Generate (files, links, AI), Parts (layout, a Layers tree with hide/lock/restack and rename, shapes, expressions, Split… to move a part's shapes exactly as drawn into a new child part, and an assistant that splits, edits or adds parts and expression options), Rig (joints), Animate (a timeline with keyframes, per-state expression pickers, and an assistant for animation) Behavior (each character's behavior file as a state machine graph: nodes of steps, edges with triggers, a preview with stubbed actions, and an assistant). Assistant proposals are previewed and applied only on the user's say-so. Its edits go to `<character>/edits/` (`poses.json`, `inputs.json`, `expressions.json`, and `parts.json` plus `parts/*.svg`: the parts document, holding each part's hand edits, labels, joint pivots, paint and `names` (draw.py's name → the key the build uses; presets keep working)), which `morshed build` merges on top. Saves build by themselves; the header's Built ✓ opens every output's status (what `morshed check` sees) with the log, Build, Build all, Export Rive (optional; the user signs in themselves) and New character, with the log, so a user needs no terminal; the header shows whether the art needs Build. It uses the project's own keys (`.env`, `env:`, `morshed editor --env`) and settings (`generate:`, `chat:`, `--provider`, `--chat-provider`); never ask for a key in chat. To deliver art into an app, set `art:` per character and `runtime:` in `morshed.config.js`; `morshed build` copies them and `morshed check` verifies the copies.

Repeat until it looks right.

## 3. Build

```bash
morshed build
```

This writes `<out>/<name>.morshed.js`, the animated SVG and its metadata. It needs no Rive CLI.

With the Rive export on (`--rive` or `rive: true`), it also has the Rive CLI check the markup, render `<out>/<name>/build/<name>.png` (look at it), and publish `<out>/<name>.riv` with its stamp `<name>.riv.json`, copied to the character's `riv` path if the config sets one. If it fails with "the Rive CLI is not signed in", ask the user to run `rive login` themselves, then build again.

```bash
morshed demo
```

This opens a page that plays every character in every state, plus the inputs; characters with a `.riv` show it beside the SVG, and a red banner means one is stale. Use the browser pane: check the front view, the side view facing both ways (`dir`), gaze, a held paw, the states that bend joints the most (`climb`, `ex-overhead`, `scared`), and that state changes ease rather than snap ("slow motion" makes them ten times longer).

```bash
morshed check
```

This must pass (exit 0) before you call the work done. Put it in the project's tests or CI too.

For the Rive export, to render one Rive state as an image, use the Rive CLI's commands: `viewport 400x400`, `fit contain`, `data state=<index>` (the state's position in `states`), `advance 400ms`, `screenshot out.png`. Write `advance` in ms.

## 4. Animation (only when asked to change motion)

Everything is in the config, usually by spreading `require('morshed/presets/biped')` and overriding parts of it:

- **`states`**: `{name: {view?, mouth?}}`. The order is the number the `state` input takes, so **add new states at the end**.
- **`poses(options)`**: `{state: {frames, loop, parts: {part: {rot, x, y, sx, sy, opacity}}}}`, at 60 fps. Build values with `swing`, `keys`, `repeat`, `pair` and `stride` from `morshed/motion`. Angles are in degrees, positive clockwise; offsets are in rig units from rest.
- **`switches`**: groups of parts where a state shows one option.
- **`inputs(options)`**: `blend` (two poses, mixed by a number) or `toggle` (a pose switched on by a condition).
- **Per-character `options`** in `characters[]`: `look` (pupil travel), `headLimit` (a wide head makes raised arms bend at the elbow) and `simpleArms` for the biped; `stride` and `swing` for the topdown preset.
- **A character can bring its own setup.** `states`, `poses`, `switches`, `inputs`, `margin` and `anchor` on its `characters[]` entry replace the project's, so a prop and characters can share one project.
- **A `views` input** (`{type: 'number', views: [{view, mirror?}, ...]}`) picks the view by number in every state. That's how top-down facing works.

### Walks and runs
The project's settings live in `morshed.project.json` (MCP: `morshed_project`; the studio's ⓘ): the views every character is drawn in (`views.drawn`, each a name and a kind: front, quarter, side, back, down, up, downQuarter, upQuarter; Morshed matches views by kind, so animations, motion import, generation and import work whatever the views are called), the AI setup, the camera directions every character must have, and optional eye rules. After updating Morshed or adding a character, run `morshed project check` for missing directions, and `morshed project eyes` where three-quarter views have eye rules (it reports a far eye that's missing, fully hidden, or not covered by its nose or beak). These report; fixing the art stays with you. A facing flip that animates through a visible mirror: `morshed anim <char> inputs blend facing 0`. File names come from the config: never guess a character's rig path. A character that check calls not-drawn (imported for another setup, or the perspective changed) keeps its old drawing in imported/ with a picture in its references; `morshed project start <name>` writes this setup's starter. needs-rig: the project makes rigs with its own script (settings `make`).

**One motion on many characters.** `morshed anim <char> copy <state> --to a,b|all [--as name] [--parts p,q] [--scale 0.8] [--replace]` copies a state's keys onto other characters, for every part they share by name (parts they lack are listed); rotations carry over, moves scale by `--scale`. Each target is saved as a version first. Check each one afterwards (render a frame, `morshed gait` for walks).

**Rules.** `morshed rules` lists what morshed works out by itself for every character (which views shade their far side, whether two-sided hands turn by themselves) and what was set on one character by editing it (drawn in front of, moves with, marked as intended). `morshed rules hands off`, `hands@pip on`, `order:armL@pip remove`. When something looks a way no edit explains, look there first; when you set a rule, tell the person. In the studio: **Rules** in the Project tab.

**Near and far limbs.** Each view has its rule. A view from the side or at an angle has a far side: `morshed parts <char> far sArmF sLegF` draws those limbs, and all that hangs from them, in a darker shade (`--clear` undoes, `--shade 0.28`, `--color "#near=#far"`). A view facing us (or its back) isn't shaded, since neither side is farther; shade it only if the person asks (`far armL legL --view front`), and tell them. `--view <view> --off` stops a view. In the studio: **Colours** in Parts. A side view usually draws its far limbs darker already; don't mark those. `parts <char> colours --json` lists the colours by area and the limb pairs. **Colour variants (NPCs).** A colour slot names some of a character's drawn colours and lists alternatives: `morshed parts <char> slot hair --colors "#4a3020,#2f1d12"`, then `slot hair option red "#b8432f,#7a2a1d"` (one colour per colour the slot covers). The drawing stays as it is; the build adds a setting per colour, and the game picks per copy: `npc.setColors({hair: 'red'})` or `npc.randomColors()` (an option per slot). `morshed parts <char> slots` lists them.

**A project saved as one file keeps every edit.** `morshed history` (agents: `morshed_history`) lists them; `undo [id]` takes one back, `back <id>` returns the whole project to just after one. Use it to take back your own mistake, and tell the person. For a big edit to one character of such a project (rewriting draw.py, many poses at once), `morshed files open <character>` (agents: `morshed_files`) lays it out as plain files to edit with your own tools; `morshed files save` checks them (parse, drawing, build) and takes them back, merging with newer edits or refusing a clash. Never edit `.morshed/work` by hand.

**Versions, and checks that only report.** Every character has versions (`morshed versions <char> list | save | compare | restore`, MCP `morshed_versions`, the studio's Versions button). One is saved automatically before your first edit to a character in a working stretch, before an import and before a restore, so the user can compare and undo. Checks (`morshed gait`, `morshed project eyes`) report; they don't decide art. Before a fix that touches many characters, or art that may be deliberate (a mask that hides an eye on purpose), save a version, say what you'll change and ask. When the user says a finding is intended, mark it (`morshed project accept <char> --check eyes|gait --view v`, MCP `morshed_project` action accept): later checks list it apart, and that art stays as it is.

A person can act a motion out: the studio's **Animate → Motion library → Capture…** records the webcam or reads a video, tracks the body and face in the browser, and plays it on the character (Keep saves it). From the command line, `morshed capture video.mp4 [--from s --to s --crop x,y,w,h]` writes a take, or `from-mocap` takes the video itself. Only parts the camera saw are keyed (a person at a desk: arms, head, torso). A saved take (`.pose.json`) goes through `morshed anim <char> from-mocap take.pose.json --state S --apply` like any clip: the body as keys, the face as the character's expressions over time, chosen by the options' names (open, smile, frown, blink, wide, angry, squint, o; flat or neutral at rest). Name expression options that way so a face can drive them.

A captured take keeps its touches, on front and side views: hands the person put on their head, face, chest, hips, knees, the other shoulder or each other land on the same spots of the character whatever its proportions (`--no-reach` turns it off). Feet the person kept on the floor stay planted (`--no-plant` turns it off). Which body part moves each part is the character's limbs: `morshed anim <char> limbs [--view v]` lists them, `limbs <part> <forearm L|head|none|auto> --view v` changes one, kept for every later import (a tail following an arm, a part left alone). Importing for the user: preview with from-mocap --keys --json, read its notes, apply, build and render a few frames to compare, then fix the view, --from/--to, options or limbs.

A dynamic layer changes a part's shape smoothly instead of switching drawings: `morshed parts <char> key <part> open` makes a key shape (a copy of the part), `path <part> <i> --d "M..." --key open` moves its points (the same points: none added or removed, or it can't blend; `parts <char> keys` says which blend), and `morshed anim <char> key <state> <part> --at 0.5t --shape open:1` keys how much shows (0 the drawing, 1 the key shape). A captured face drives key shapes named for what a face does every frame; on a mouth `ah`/`open`, `ee`/`wide`, `oo`, `oh`, `m`, `f` make lip sync. Use expression options for drawings that swap, key shapes for shapes that stretch between. `from-mocap --no-body` uses only the face (a lip-sync take leaves the body alone); a mouth that lip syncs and is one option of an expression group is held shown while its key shapes move.

Run `morshed gait` (MCP: `morshed_gait`) after changing a walk, the feet or a face, and after updating Morshed. It reports feet that skate, a front view that looks sideways, front/back feet that point sideways, feet hidden behind the body, feet that come away from the body (for the pairs the character's options declare: `gait: { attach: [{ foot: 'footL', to: 'body' }] }`), and arms swinging with the wrong foot, each with its fix. Feet skate unless the game moves the character exactly as far per cycle as the planted feet do: the report gives that distance; topdown characters can set `step` instead. To start from motion capture, find a clip with `morshed mocap search <words>` (MCP: `morshed_mocap`). 232 clips ship with Morshed: 193 styled walks and runs from 100STYLE (chicken, old, robot, penguin, akimbo...; CC BY, so credit them when shipped), CMU walks (drunk, sad, happy, shy, scared, zombie, march, limp, sneak), and jumps, dances, kicks, waves and falls. CMU's 2,435 clips download by id. Then `morshed anim <char> from-mocap <clip> --state walk --apply` keys the side view's limbs (`--view front` for sideways moves: waves, cartwheels, jumping jacks). A library clip is already one loop; a CMU id or a file wants `--cycle`. Your own `clip.bvh` or `clip.fbx` works too (FBX needs the user's Blender), and so do Stick Nodes `.nodemc` / `.stknds` clips (the body is found from the figure's tree; `--drawn front` for face-on ones). Then exaggerate and simplify the result. Build gaits with `require('morshed/motion')`: `foot`, `cycle`, `bob`, `armSwing`, and `lag` for follow-through.

## 5. Use it in an app

```html
<script src="morshed/js/runtime/morshed.js"></script>
<script src="morshed-build/cat.morshed.js"></script>
<div id="cat" style="width: 120px"></div>
<script>
  const cat = morshed.puppet(document.getElementById('cat'), morshed.art.cat);
  cat.setState('walk'); cat.set('dir', -1); cat.set('lookX', 80); cat.set('holding', true);
</script>
```

The container sets the width; the character stands on its bottom edge. State, toggle and view changes ease over `meta.blendMs` (`{ blendMs: 0 }` snaps). For the Rive export, load `@rive-app/canvas` and pass `{ riv: 'morshed-build/cat.riv', strict: true }` in development and tests, so a Rive problem is an error rather than a quiet switch to the SVG. Commit the build output the app loads, and say what you didn't check.

## Behavior files

- A character's behavior is `<character folder>/behavior.json`; routines with several characters are project files listed in `morshed.config.js` `behavior.files`. Format: `{"morshed-behavior": 1, actors, start, vars, nodes: {name: {priority, steps, exit?}}, edges: [{from (a node or "*"), to, on: done|event|timer|idle, event?, ms?, when?, chance?, weight?}]}`. Steps: `state`, `wait`, `action`, `join`, `set`, `together`. The README's *Behavior* section has the full rules (conditional edges beat unconditional ones; edges from "*" only interrupt a lower priority; `"to": "<back>"` returns to the node an interruption interrupted, e.g. a fall routine ending with a done edge to `<back>`).
- App-specific actions (moving, sounds, speech) are declared in `behavior.actions` with typed params, and implemented by the app as handlers passed to `morshed.behavior(doc, {actions, actors, vars})` (`js/runtime/behavior.js`, `require('morshed/behavior')`). Morshed doesn't implement them. Declare `behavior.events` and `behavior.vars` too, so the studio and `morshed check` can check them.
- `morshed check` fails on invalid behavior files; fix them (unknown states/actions, bad args, bad edges) before calling the work done. `behavior.out` makes `morshed build` write all behaviors as one module for the app.

## Projects, names and sharing

**Two kinds of project; the same commands.** Either a folder (`morshed.config.js`, `characters/`, `scenarios/`), or one **project file** (`<name>.barare`) holding all of that. In a folder with a project file and no `morshed.config.js`, every command and MCP tool works on the file.
- The content is laid out in `.morshed/work` and saved back after each command. Read files there if you must, but change them through commands, or `morshed files open|save` for a big edit; never edit `.morshed/work` or the `.barare` itself.
- `morshed barare <file> ls | cat <path> | history <path>` looks inside. `morshed migrate` makes a project file from a folder and leaves the folder as it is. Moving a real project over, or removing its folders, is the person's decision.
- In an app's folder only the Morshed content goes in, and builds still land where the app imports them. Keys and tokens (`.env`) stay in the folder beside the file and never go in.
- In git: `morshed git setup` once per clone gives readable diffs and field-by-field merges.
- The studio shows your changes within a second, with who made them. Several people and agents can work at once: edits to different fields merge, and a clash is reported and kept beside as `.mine`. Read it and settle it; don't overwrite.

**Keys and labels.** Everything (character, part, state, expression and its options, behavior node, scenario, actor) has a **key**, which code, files and commands use, and a **label**, which people see. When someone asks to rename something, change the label. Change a key only when they mean the key: Morshed then rewrites every reference inside the project (`morshed rekey`; `morshed label` changes only what people see), but app code that uses the old key is yours to update, so search for it. Commands accept a label where it's unambiguous.

**Parts and their drawing code.** A part is linked to `draw.py` until its shapes are edited; saving `draw.py` redraws the linked parts and leaves edited ones alone. Before changing a part in code, check `morshed parts <char> edited`: an edited part won't follow the code until it's reattached (`revert <part>`), which drops the hand edits, so ask first.

**Views.** A character is drawn in the project's views (`morshed project show`), each a name and a kind. An animation belongs to the view it plays on, and part names differ per view (`arm-l` in front, `sArmN` at the side).
- Anything you add (a part, an expression option, an outfit, a colour) has to be added in **every** view, then checked in each: render a frame per view.
- Pick by kind, not by name, and list the parts of a view with `morshed parts <char> list --view <v>` instead of guessing.

**Pictures and sounds in scenarios** are kept once for all of them: `morshed scenario library` lists them, `library add <file>` puts one in, and `library:<file>` uses it as a picture, backdrop or sound. Look there before adding one again; `library replace` changes it in every scenario.

**Hands.** `morshed parts <char> hands` puts a hand with its own wrist joint on every arm (`handL`, `handR`, `sHandN`, `sHandF`), in four shapes: `open`, `fist`, `point`, `hold`, or without fingers, `--style fingerless` (a mitten) or `--style round` (a paddle without a thumb), neither with `point`; run it again with another style or size to redraw them, animations kept (expressions `handL`, `handR`; pick one in a state's `switches`, held or keyed, and it holds in every view). The back or the palm follows the forearm by itself (a project rule); `fist-palm` holds a side. Use it for a character whose hands matter (waving, pointing, holding) instead of drawing one-sided mitts. They come in the arm's colour and line: on a textured character, repaint each shape in its own style, and cut the drawn hand back to a short wrist so there aren't two (`hands --wrist` starts them there).

**Other bodies in captures.** `morshed anim <char> limbs setup four-legs|swap|head-body`, and `limbs <top part> "whole arm R"` for a tail, wing or extra leg.

**Sharing.** One file each; pick by what's being shared:

| What | File | Out | In |
|---|---|---|---|
| a character | `.golzar` | `morshed export <char>` | `morshed import <file>` |
| animations | `.ezati` | `morshed anim <char> export walk,wave --out f.ezati` | `morshed anim <char> import f.ezati` |
| limb choices | `.ayish` | `morshed anim <char> limbs export --out f.ayish` | `morshed anim <char> limbs import f.ayish` |
| a behavior | `.modiri` | `morshed behavior <char> export --out f.modiri` | `morshed behavior <char> import f.modiri` |
| a scenario | `.hatami` | `morshed scenario export <name> --hatami f.hatami` | `morshed scenario import f.hatami` |
| one animation for Blender or a game engine | `.bvh` | `morshed anim <char> export walk --bvh f.bvh` | `morshed anim <char> from-mocap f.bvh --state s --apply` |

Animations go across characters by body role, so read the report of what had no match. A scenario shared without its characters arrives with stand-ins that the person swaps for their own. BVH can't hold stretching or fades; the command lists what was left out.

**The person's side.** `morshed home` lists their projects in the browser and `morshed app` opens the same as a desktop app, each project with its own Morshed. Suggest these instead of starting a second studio on a project that's already open.

## Editing from the command line (use these, not hand-edited JSON)

Every studio edit has a command that writes the same files through the same code; prefer it to editing `edits/*.json`, `edits/parts/*.svg` or behavior files by hand (it validates names and keeps renames, splits and references consistent). Add `--json` to list/show commands to read results.
- Parts: `morshed parts <char> list [--view v]`, `labels`, `label <part> <text>|--clear` (the studio's layer names; ids don't change), `paths <part>`, `paint <part> <path> --fill #hex --stroke #hex|none --width N` (`--gradient "#a,#b" --angle 180`, or `--round --at 50,40 --size 100`, instead of `--fill` for a gradient; or `--clear`; one path's look in every state, the parts document's paint), `palette <from> <to>` (one colour for another everywhere; `--clear`), `paints [--json]`, `rename <part> <new>`, `split <part> --paths 1,3 --name <new>`, `parent <part> <new parent>` (moves the part and its children under another part of its view so it moves with it, e.g. a side tail under the torso; its rest pose and drawing slot stay; `--clear` undoes), `move/scale/rotate/mirror <part> ...`, `order <part> --front|--back|--before p|--after p` (with p outside the part's group: a draw rule, so e.g. a biped's arms draw over its legs and still move with the torso), `shapes <part> move|scale|rotate <i,j> ...`, `path <part> <i> --d "M..."` (one path's outline; the part's shapes become an edit, frozen from draw.py), `edited` (which parts' drawings changed since their shapes were edited), `revert <part>` (back to the drawing) / `keep <part>`, `expressions list|add|set-default`.
- Animation: `morshed anim <char> states`, `show <state>`, `view <state> [<view>]` (the view it plays on; it must move there), `start-view <state> <view>` (first keys for a view with no movement), `key <state> <part> --at <frame|500ms|0.5t> --rot/--x/--y/--sx/--sy/--scale/--opacity [--ease]`, `unkey`, `set <state> <part> --rot N [--at F] [--autokey]` (the studio's Properties: a held value, which replaces an animated channel's keys, e.g. to make a track a constant again; with --at, a key there where the stopwatch is on), `stopwatch <state> <part> <position|scale|rotation|opacity> on|off [--at F] [--yes]`, `reset <state> <part> [property]`, `ease <state> <part> <property> <easy|easeIn|easeOut|linear|hold> --at F|--all` (After Effects' keyframe assistants), `new-state <name> [--from s]`, `inputs list|add|remove`.
- Behavior: `morshed behavior <char|file> show | graph | validate | run [--events "e@ms,..."] [--vars k=v] [--seed n] | node add|rm|rename|set|start | edge add|rm | step add|rm|move` (steps and edges count from 1). `run` simulates time with stubbed actions: use it to test behavior changes.
- Drawing or redrawing parts: `morshed parts <char> draw [--view v]` prints what is there to draw on; give it the shapes as JSON (a file, or `-`) and they are drawn, part by part in an open studio (MCP `morshed_draw`).
- Assistants: `morshed ask parts|animate|behavior <target> "<request>"` prints a proposal and diff; it is a paid request on the user's own key, so it needs `--yes` and the user's go-ahead; `--apply` writes it.
- `morshed draw <char>` (draw.py --parts) and `morshed previews <char>` (draw.py --preview --turn).
- Hosting the studio: `morshed editor . --base /admin-morshed` (or `MORSHED_BASE`) serves every page and asset under the path; `--host` (default 127.0.0.1) and `--trust-proxy` (honour `X-Forwarded-Prefix`). It has no login: only expose it behind an authenticating proxy.
- MCP: `morshed mcp [dir]` (stdio) exposes morshed_characters, morshed_status, morshed_build, morshed_rig, morshed_parts, morshed_anim, morshed_behavior; the editing tools take the CLI's arguments. `--http` (or `morshed editor --mcp`) serves it at <base>/mcp with a bearer token (MORSHED_MCP_TOKEN). An open studio reloads to show edits made this way.
- `morshed rig <char> show | pivot <part> <x> <y> | reset <part>` edits joints (rig units).
- Harness bridge: while connected through `morshed mcp`, poll `morshed_agent_tasks` every few seconds. The studio sends its assistants' requests (kind "chat": answer `input.prompt` with JSON matching `input.schema`, complete with `{"json": ...}`) and Generate requests (kind "images": complete with base64 PNGs) to you; claim, report progress, then complete or fail. No agent connected means the studio uses the project's keys.
- Before drawing or generating a thing, look for it: `morshed assets <words> [--kind prop|backdrop|picture|sound|character] [--tag t]` (MCP `morshed_assets`) lists everything the project can put on a stage. A thing on the stage is a prop: `morshed assets prop <name> [--from <picture>]` makes one (part `body`, animations `idle` and `shake`; edit its draw.py for more parts), `morshed scenario hold <scenario> <prop> by <actor> --hand L|R` puts it in a hand. Tag and note what you make (`morshed assets tag`, `set --note`), and link it to its character with `--of`. A drawing (SVG) comes in as shapes to edit; pixels stay a sharp picture, or `--as shapes --colors 8` draws them again as shapes. `morshed parts <char> picture <part> <file>` puts either into a part that exists, and `to-shapes <part>` turns a picture in a part into shapes.
- Scenes with several characters (an ad, a short, a demo): a scenario, not hand-written page code. `morshed scenario new|actor|effect|clip|key|caption|audio|export` (MCP `morshed_scenario`; `frame <name> <t>` to look) puts built characters on one stage on a timeline with a camera and effects (pictures, text, boxes for flashes and fades), and exports one web page or an MP4; the studio's Scenarios tab edits the same. For many of one character, a **crowd** (`morshed scenario crowd <name> add <char> --rows 6 --near … --far …`), not dozens of actors; `split` it when some need their own part. Long hand-timed scenes: write the operations as a list and `morshed scenario apply <name> changes.json`, one save. Give walkers different `clip --from`/`--speed` so they aren't in step, `--group` actors that belong together, `--from`/`--until` for who comes and goes, `key … color:<slot>` to change a look over time, and `hold … --hang` for things that hang from a hand.
- Visual checks: `morshed render --setup` once (optional Chromium), then `morshed verify <char> --save-baseline` before a change and `morshed verify <char>` after `morshed build` (exit 1 and contact sheets/diffs in morshed-verify/ on a mismatch); `--rive` (only for a project using the Rive fallback; `morshed render --setup --rive` adds its runtime) compares the SVG with the `.riv`. `--engine resvg` is the browserless fallback (morshed-posed SVG frames only). In CI, call the reusable workflow `farhadi-erfan/morshed/.github/workflows/morshed-verify.yml@main` (input `args`). Over MCP: morshed_verify (failing sheets come back as images) and morshed_render_frame.
- Hosted studio: `morshed editor --repo <url> --branch <base> [--draft-branch n]` clones into temp storage and pushes every save to the draft branch (debounced, flushed on SIGTERM) with a PR to the base, never the base itself (token: GITHUB_TOKEN). The Built ✓ window can run verify on GitHub (the project's verify.yml calling morshed-verify.yml) and call a `publish` hook (url + bearer token env) with the draft commit and a channel.
- `morshed editor --access-token-env NAME` (or MORSHED_ACCESS_TOKEN): every request must carry `X-Morshed-Access: <token>` (the fronting proxy adds it), else 403; `/health` stays open.

- **Staying connected to the studio:** between studio tasks, call `morshed_agent_wait` in a loop instead of ending your turn; the studio can only reach you while you take a turn. Stop when the person says so. In Claude Code you may instead start `npx morshed agent watch` in the background and end your turn: it ends when the studio sends work, which wakes you.
- An open studio follows your edits, whether you use the MCP tools, `morshed` commands or edit files: it goes to the character, tab, animation or scenario you changed (unless the person is busy there). Commands say exactly where; prefer them to editing files by hand.
