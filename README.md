# Morshed

Draw a character as clean vector parts in Python, rig and animate it from one pose table, and get an **animated SVG**: one small file, no dependencies, smooth state changes, for any web page or desktop app. **The animated SVG and its runtime are how you ship a Morshed character.**

> Morshed keeps a Rive export (`.riv`) as an opt-in **fallback**, for a runtime that can't play the SVG. It's off unless you ask for it (`morshed build --rive`, or `rive: true` in the config), and nothing else in Morshed needs the Rive CLI or a Rive account. See [The Rive export](#the-rive-export).

![The two example characters, front and side views](docs/examples.png)

> **Called rigkit before 0.34.** Everything has the new name; the old command, settings files, tool names and `RIGKIT_…` variables are still understood, so a project from then opens as it is.

It also handles top-down game characters, seen from three sides with a `facing` input, and props with states of their own:

![A top-down character from the front, back and side, and a treasure chest](docs/topdown.png)

And it scales up to multi-character animation: a 43-second cartoon commercial in which seven characters share one rig and one pose table, with props, a camera and sound, played live in the browser and rendered to video ([watch it with sound](docs/boredgames-ad.mp4), [the example](examples/boredgames-ad)):

![A cartoon commercial made with Morshed: a beach ball, a matchstick, a ruler and a bendy straw nod harder and harder for a big reveal, stare blankly at a terrible pun, and the matchstick punches the camera](docs/boredgames-ad.gif)

Morshed grew out of [TomStretch](https://github.com/farhadi-erfan/TomStretch), whose cat and mouse are made this way and ship here as examples. It has five parts:

- **Drawing** (Python): helpers for shapes that bend cleanly at the joints, a `Character` made of named parts and pivots, and previews beside your reference image.
- **Building** (Node): the character plus a pose table become an animated SVG with CSS keyframes. With the optional `--rive` fallback, the same resolved poses also become Rive markup, which the Rive CLI checks and publishes as a stamped `.riv`, so the two can't drift apart. `morshed check` tells you when an output is behind its rig or config.
- **Runtime** (browser): `morshed.puppet(el, art)` plays the SVG behind one API, `setState` and `set`, easing each state change the way Rive cross-fades. (With the optional Rive fallback, `{ riv }` plays the `.riv` instead.)
- **Studio** (`morshed editor`): Generate (reference images, video frames, AI), Rig (joints and parts) and Animate (play, scrub and edit poses, new states). Its edits are small files that the build merges on top of `draw.py`.
- **Claude Code skill**: the whole process, from a generated reference image to an animated character, written down so Claude can do it in any project (`morshed skill`).

## Quick start

You need Node 22.13+ (Morshed keeps its working state with its built-in SQLite) and Python 3.9+, plus these Python packages:

```bash
pip install shapely pymupdf pillow
```

Only the optional Rive fallback export needs more: the [Rive CLI](https://rive.app/docs/cli), signed in to your Rive account with `rive login`, which only you can run.

```bash
git clone https://github.com/farhadi-erfan/morshed
```

Then, in your project:

```bash
node ../morshed/bin/morshed.js init bean
```

This writes `morshed.config.js` and a starter `characters/bean/draw.py`, drawn in the project's views when it has settings (`morshed.project.json`, see *Project settings*), otherwise front and side. Add `--topdown` for a top-down character instead (see *Top-down characters and props* below).

```bash
python3 characters/bean/draw.py --preview
```

This writes `bean.rig.json` plus `preview-front.png` and `preview-side.png`.

```bash
node ../morshed/bin/morshed.js build
```

This writes `morshed-build/bean.morshed.js`: the animated SVG and the metadata the runtime needs. No Rive CLI or account is involved. `morshed build --rive` also exports `bean.riv` (see *The Rive export*).

```bash
node ../morshed/bin/morshed.js check
```

This exits non-zero if any character's art is missing or older than its rig or config (and, with the Rive export on, its `.riv`). Run it in tests or CI, and before calling art work done.

```bash
node ../morshed/bin/morshed.js demo
```

This opens http://127.0.0.1:8790, which plays every character in every state and input. Characters with a `.riv` also show it beside the SVG, and a red banner appears if one is stale.

`npm install morshed` also works, from [npm](https://www.npmjs.com/package/morshed) (or `npm install github:farhadi-erfan/morshed` for the newest, unreleased version). It puts `morshed` on your npm scripts' path and makes `require('morshed/presets/biped')` resolve. For the Python side, either `pip install -e path/to/morshed/python` or let the drawing script add Morshed to `sys.path`, as the starter does.

To see the examples, run this in the Morshed folder:

```bash
node bin/morshed.js build && node bin/morshed.js check && node bin/morshed.js demo
```


## The moodboard

The **Moodboard** tab holds every reference of the project: the pictures it takes its look from, shared by every character. Drop, paste or pick pictures, or paste a link; write what each is for; drag them into order.

Pick some, and **Ask the assistant** about them: it is told which, and looks at them. Ask it to find pictures, and it searches the web and adds what it finds with where each is from. **Draw from it** makes a picture the image a character is drawn from; **Use in Generate** sends the picked ones with that character's next pictures.

```bash
morshed moodboard add poster.jpg https://example.org/costume.jpg --note "the coat"
morshed moodboard order costume.jpg --before poster.jpg
morshed moodboard use costume.jpg pip
```

Agents use `morshed_moodboard` with the same words.

**Watching it draw.** When your agent draws, you see it drawn: Parts goes to the view, each part's outline is traced and then filled in, one part after the other, and the ones still to come aren't there yet. It's saved as it goes; **Undo** and **Versions** take it back. Everywhere else it works as a person would too: the thing is picked in its list, the control is pressed, text is typed, and Save is pressed at the end.

**From a picture to a character.** Choosing a picture in Generate asks whether to make a new character from it. **Create character** makes one with that picture as its chosen image, and has the message to draw it ready in the assistant; **Use it for** the open character keeps to that one. A character you just made isn't asked about: its pictures are its own. On the moodboard, pick one picture and press **New character**.

**One chat in Codex.** Work sent to Codex goes on in the same Codex chat. If you have that chat open in the Codex app, the app runs the work there, live, once you allow it to use the project's Morshed tools without asking (the studio offers this, and changes that one setting of Codex's). Otherwise the work goes on in a copy of the chat that remembers all of it.

**Which view a picture is for.** The assistant looks at the picture and names the view it shows. If the project doesn't have that view (a three-quarter picture in a project with front and side), the studio asks: add the view, or use the picture for one there is. A view added to the project, there or in the Project tab, is added to every character's drawing as a copy of its nearest view, with the changes made by hand, ready to be redrawn in Parts. Nothing already drawn changes.

## References: style images, photos, several at once

**References** belong to the project: pictures every character can be drawn or generated from, kept once in `references/` with their link, licence and a note when known. **Add…** in Generate's References list takes several at once. Images imported into one character are listed for the others too. Click references in Generate's **References** list to send them with the next generation, in order, after the chosen image if **Start from** is ticked. Say in the prompt what each is for ("image 1 is the costume, image 2 the style"). OpenAI and Gemini get all of them.

An agent or the coordinator can import a style reference from a link without changing the chosen image:

```bash
# MCP: morshed_source {step: "import", url or file, licence, notes}
#      or args ["import", "<url or file>", "--licence", "CC BY 4.0", "--note", "…"]
# MCP: morshed_generate {character, prompt, references: ["chosen", "poster.jpg", "g7:1"]}
```

When you name a style, a show or an artist, the coordinator looks it up first. A connected agent uses its own search. With only an OpenAI key, it uses OpenAI's web search, which is part of the paid request. It proposes references with where each is from, its size and its licence, and imports only the ones you pick. References are for learning a style, not for copying existing characters.

**An agent with an image model of its own** (Codex, with its image generation) makes the pictures itself and hands them over from wherever it saved them (`morshed_generate` with `files`, or an images task answered with `{"images": [{"file": "…"}]}`); the project's paid key is used only when it has none. Turn that around with Images in the Project tab.

## The assistant's chats

**Chats** in the Assistant lists the project's chats: start a new one, go back to an earlier one, or archive one (it stays under Archived). There is one conversation for everything; what was said in the tabs' own chats, when they had them, is under Archived.

**Wake** starts your own agent on the work that waits. Codex gets an ordinary chat, which its app lists under the project's folder as "Morshed: …"; waking it again in the same chat here goes on with the same one there. Claude Code's run is kept by the command line only, and isn't listed in its app.

## One motion on many characters, and colour variants

```
morshed anim cat copy wave --to mouse,scout      # the wave's keys on every part they share (versions saved first)
morshed anim cat copy wave --to all --as hello --scale 0.8 --replace
morshed parts villager slot hair --colors "#4a3020,#2f1d12"
morshed parts villager slot hair option red "#b8432f,#7a2a1d"      # --far "#a,#b": the far side's own; else the near ones, darker
morshed parts villager far armL legL            # these limbs are on the far side: drawn darker (--clear; --shade 0.28; --color "#near=#far"). A rule for each view: views at an angle are shaded, ones facing us aren't (--view front shades one anyway, --view side --off stops it)
morshed parts villager colours                  # its colours by area, its limbs in pairs
```

### Hands

```
morshed parts pip hands [--size 1.2] [--color "#f6f1e6"]   # a hand on every arm, in every view
                                                         # --wrist: the arms are drawn to the wrist, so the hands start there; else they cover the drawn ones
morshed parts pip hands --style fingerless               # a mitten with a thumb: open, fist, hold. On a character
                                                         # with hands, it redraws them and keeps the animations
morshed parts pip hands --style round                    # a round paddle, no thumb: a puppet's hand
morshed parts pip hands remove
```

Each hand is a part with its own wrist joint (`handL`, `handR`; `sHandF`, `sHandN` from the side), so it turns on its own: `morshed anim pip key wave handR --at 0.5 --rot 20`. It can be `open`, a `fist`, `point` or `hold`: an expression per hand (`handL`, `handR`) that an animation picks (`morshed anim pip pick wave handR fist [--at 0.5]`; `"switches": {"handR": "fist"}`, or keys `[{"t": 0, "v": "open"}, {"t": 0.5, "v": "fist"}]`; the Animate tab's picker). A pick holds in every view: the right hand is the near one from the side.

Whether its back or its palm shows follows the forearm: the back when the arm hangs, the palm when it's raised; from the side, the near hand's back and the far hand's palm. That's a rule of the project (`morshed rules`), off for a character that always shows the back. `"fist-palm"` or `"back"` holds one side. Every shape is a part you can redraw and recolour (`foreR_fist_back`, ...). They're drawn in the arm's own colours and line.

In Parts, each hand is one row in Layers: pick the shape it shows there, and open it to see every drawing. Moving it moves them all.

Hands made before 0.38 (a back and a palm, no wrist) keep working; take them out and draw them again for the rest.

### Colours in the game

In the game, one built character serves a crowd: `npc.setColors({hair: 'red'})`, or `npc.randomColors()` for a random option per slot.

## Versions

Every character keeps versions in the project's state database (`.morshed/state.db`, each file stored once): its drawing, rig, parts, studio edits, poses and behavior (not its gallery). In a git project, the commits that touched it are listed too.

```
morshed versions cat                  # list (newest first)
morshed versions cat save "before the new ears"
morshed versions cat compare <id> now --state walk --frame 10   # two PNGs side by side + what differs
morshed versions cat restore <id>     # saves what it replaces first, so a restore can be undone
```

One is saved automatically before an agent's first edit to a character in a working stretch (MCP), before "Start a drawing" and before a restore. The studio's **Versions** button (and each character in ⓘ) lists them: click one to see it beside now, shift-click a second to compare those two, restore, or save one with a note.

Checks report and never decide art. A finding the user says is deliberate can be marked as intended (`morshed project accept cat --check eyes --view se --note "the mask hides it"`); later checks list it apart.

## Moving a character between projects: `.golzar`

One character is one `.golzar` file, in the same container as a project file (`.barare`; `morshed barare <file> ls` looks inside). Older `.golzar` files, which were zips, still import. It holds:
- **The character:** its `draw.py`, rig, parts, studio edits, poses and behavior.
- **Its config entry:** artboard and options. Code in the entry, such as functions, stays out, and the import says so.
- **A manifest:** its views and their kinds, states, and the Morshed version.
- **Its history (unless left out):** the Generate gallery (prompts, test generations, imported references) and the assistant chats about it.

```bash
morshed export shir                    # shir.golzar, with its history
morshed export shir --no-history       # just the character, to share
morshed import shir.golzar [--name n]  # where this project's config puts it
```

When you import, Morshed adds the config entry first, so the project's own naming decides where the files go (Morshed never makes up a file name). Then:
- **Same setup as the project:** the character comes in whole. `draw.py` is pointed at this project's Morshed (installed, `vendor/morshed`, or Morshed's own repo), drawn, and the project's build step runs (below).
- **Another setup** (a side character in a top-down project), **or no drawing at all** (only inspirations): it comes in with this project's views left to draw. Its drawing is kept whole in `imported/` and a picture of every view joins its references, to look at, copy from, or hand to the assistant. **Start a drawing** (Parts tab; `morshed project start <name>`) writes Morshed's starter for this project's setup.
- The coordinator messages about it join this project's chat.

Its views are matched to the project's by kind, not by name: a profile view called `walkSide` counts as the project's side view. The import says which of the project's views it still needs drawn, and which of its own views the project won't check. Changing the project's views later is the same case: characters keep their drawings, and the views they lack show as missing in ⓘ until drawn.

**A project that makes its rigs with its own script** (its config points at, say, `characters/<n>/<n>.game.rig.json`, made from the drawn `<n>.rig.json`): set its build step in ⓘ (`make` in `morshed.project.json`). Morshed runs it after drawing or importing, with `MORSHED_CHARACTER` set; without it, `morshed project check` says which file is missing and why.

Build outputs stay out of the package: the importing project builds its own animated SVG, and its `.riv` if it uses Rive.

In the studio, use **Export** (with or without history) and **Import** next to Build. Agents have the same as `morshed_export` and `morshed_import`.

The studio also keeps the assistant chats in the project: in `.morshed/state.db`, so they survive a reload.

## How it fits together

```
reference image ─► draw.py ─► <name>.rig.json ─► morshed build ─┬─► <name>.morshed.js                 animated SVG + metadata ─► runtime/morshed.js
 (front + side)    (Python)    parts tree,                      └─► with --rive: <name>.riv + stamp  the Rive export (needs `rive login`)
                               joints, art                          and <name>/scene.rml (its source)
                                                 morshed check ◄── is every output up to date with its rig and config?
                  morshed.config.js: states, poses, switches, inputs, characters ───┘
```

### Drawing a character (Python)

```python
from morshed import Character, Part, biped
from morshed.vec import capsule, capsule_open, ellipse, fill, line, set_style

P = {'head': [fill(ellipse(350, 330, 175, 155), '#8FC1E3')], 'torso': [...], 'upper-arm-l': [...], ...}
JOINTS = {'rig': (350, 950), 'head': (350, 470), 'armL': (250, 560), 'foreL': (225, 650), ...}

ch = Character('bean', box=(100, 120), scale=112 / 840, feet=(50, 116), stroke_scale=2)
ch.view('front', biped.front(P, JOINTS), feet=(350, 950), reference='reference-front.png')
ch.view('side', biped.side(S, SIDE_JOINTS), feet=(350, 950), reference='reference-side.png')
ch.group('mouth', biped.groups()['mouth'])
ch.run()  # --preview, --parts, --turn, --out PATH
```

You draw on a **stage**: stage pixels, 700 × 1000 by default, the size of the reference image. The character is then mapped into its **box** in rig units, which is how big the app places it: `scale` is rig units per stage pixel, and each view's `feet` stage point lands on the box's feet point.

**Parts** are named pivots holding art (SVG `<path>` strings from `morshed.vec`) and child parts, listed back to front. `morshed.biped` builds the standard two-legged tree: a front view for acting and a side view, facing right, for travel. It uses the part names the biped preset animates; its header lists every art and joint name. For anything else, build the tree yourself with `Part(name, pivot, children, opacity=1, clip_by=None)` and write a pose table to match.

**Joints that bend cleanly:** draw limbs with `capsule`. Give a child segment (forearm, shin) an unoutlined round cap on its pivot, drawn in front of its parent:

```python
[fill(capsule(*a, *b, r1, r2), colour, False), line(capsule_open(*a, *b, r1, r2))]
```

**Masks:** `Mask(name, points, park=(dx, dy))` sits in a part of its own; another part with `clip_by=name` only shows inside it. A mask that should clip in only some states is "parked": it rests moved by `park`, and those states move its holder back. Morshed stretches a parked polygon by the park distance on the side away from the park. Parked, it then still covers everything it covered at home, so it hides nothing in the SVG (and, optionally, in the Rive export's RML). Its edge on the park side clips as drawn. `biped.side(..., far_arm_clip=Mask(...))` is how TomStretch's climbing paw goes behind a window's edge.

### Eyes that match across views

A character can have the right number of eyes in every view and still look like someone else when it turns: different ellipse proportions, pupil sizes, line weights or fills between the front and the side or three-quarter drawing. `morshed.eyes.Eye` is one eye design that every view draws from. It's opt-in: a character whose profile is meant to look different keeps its hand-drawn eyes.

```python
from morshed.eyes import Eye

EYE = Eye(30, 44, pupil=(0.45, 0.45), pupil_at=(0.2, 0.15), shine=0.35)   # radii, pupil size and place, highlight
l, r = EYE.at(240, 240), EYE.at(360, 240)                    # front: {'white': [...], 'pupil': [...]}
P['eye-white-l'], P['pupil-l'] = l['white'], l['pupil']
near = EYE.at(330, 240)                                      # a turned head's near eye keeps the front design
far = EYE.far(262, 236, foreshorten=0.55, occlude=[NOSE])    # the far eye: narrower, cut where the nose covers it
```

The outline width doesn't change with `foreshorten`, so line weights match. `Eye(..., white=None)` is a solid eye (the scout's). `Eye.art(eye)` gives one list of elements.

`draw.py --turn` shows the views side by side at game size, open and blinking, with views named `*side*` or `*quarter*` also mirrored. It also reports any eye that the art drawn over it (a hat brim, a fringe, a nose) hides by more than a fifth (`Character.eye_cover()`).

### Top-down characters and props

**Top-down characters** are seen from above at a slant, the way most 2D games show them. `morshed.topdown` (Python) builds three views: `down` (facing the camera), `up` (its back) and `side` (facing right). The `topdown` preset adds:

- **A `facing` input that picks the view, whatever the state:** 0 down, 1 up, 2 right, 3 left (the side view mirrored). Every state plays in every direction, so there's no `walk-up`, `walk-down`.
- **States:** idle, walk, run, action (the right arm winds up and swings), hurt, cheer and ride.
- **A centre anchor and room on all four sides.** The box's centre is the character's place, and the art has margin all round (so does the artboard of the optional Rive export).

- **Depth from behind:** in the up view the arms are drawn behind the body, so a swinging arm or one reaching forward for the reins is hidden by the back instead of hanging over it (`topdown.up(U, J, arms='front')` puts them back on top). Hands are art of their own (`hand-l`, `u-hand-l`, `s-hand-n`, ...), in parts the poses can hide; `hands=False` hides the up view's hands at rest. `u-coat` is a rear coat or cloak layer drawn over the arms and the body.
- **Ears** (`ear-l`/`-r`, `u-ear-l`/`-r`, `s-ear-n`, `s-ear-f`) sit in the head part behind the skull, with the hat and scarf over them: draw each ear's root well inside the head, so only the part that sticks out shows. In the side view the far ear goes behind the head and the near ear on it.
- **`ride`**: a seated state with both hands forward on the reins, after the six above.

Start one with `morshed init <name> --topdown`, or set top-down views in the project settings: the starter takes the project's names for them (`south`, `north`, `east`…), the facing input finds each view by its kind, and diagonal views start as copies of the view of the matching kind. `examples/scout` is the same drawing. The art and joint names are listed at the top of `python/morshed/topdown.py`. The shadow stays on the ground; bobs and squashes move the body, which carries the head and arms, while the feet stay planted.

**Props** (chests, doors, coins, plants) don't need a preset. Build the tree with `Part` yourself and give the prop its own states and poses on its config entry. `examples/chest` is a chest that opens and rattles:

```js
characters: [
  { rig: 'characters/scout/scout.rig.json', ...require('morshed/presets/topdown') },
  { rig: 'props/chest/chest.rig.json', ...require('./props/chest/anim') },   // {states, poses, anchor, margin}
],
```

**A character that turns to face where it's going** (a car, a top-down shooter) needs only one view: rotate the container in your app.

### The project config (`morshed.config.js`)

```js
const biped = require('morshed/presets/biped');

module.exports = {
  ...biped, // states, poses, switches, inputs
  characters: [
    { rig: 'characters/cat/cat.rig.json', artboard: 'Cat', options: { look: 2.6 }, riv: 'public/cat.riv' },
  ],
  out: 'morshed-build',
  // stateMachine: 'Main', margin: { x: 40, top: 30, bottom: 0 }, anchor: 'bottom', blendMs: 110
};
```

### Project settings (`morshed.project.json`)

One file beside `morshed.config.js`, shared by the studio (its **Project** tab, the first one; ⓘ in the header opens it), the CLI (`morshed project`) and MCP (`morshed_project`). The studio asks for it once, the first time a project opens:

- **Assistant:** your agent (Claude Code, Codex or another MCP harness, signed in with your own account), API keys only, or no AI. The dialog shows which harnesses are installed, whether one is connected, and the one command that connects it.
- **Images:** your agent if it can make images, otherwise your image key; always the key; or none (import only). With no key yet, **Get a key** opens OpenAI's or Google's key page, and the key you paste is saved to the project's `.env` (git-ignored, readable only by you) and never shown again. Generate opens this section by itself when a key is missing.
- **Views:** the views every character is drawn in (`views.drawn`: `[{"name": "front", "kind": "front"}, ...]`). Start from a set (side only; front only; front and side; front, three-quarter and side; three-quarter only; top-down with 4 or 8 directions; isometric) or list your own: each view has a name and a kind (front, quarter, side, back, down, up, and the top-down diagonals downQuarter and upQuarter; one side view, the other side mirrors it). A character with top-down kinds is drawn top-down (down, up, side) and its diagonals start as clones of down and up on its facing input, mirrored for the left (edits/views.json), to redraw from their references. New characters start drawn in these (the first front-like view has the plain part names, another one the same with its name as a prefix, `quarter_armL`), Generate's turnaround asks for them left to right, and the coordinator knows them. An animation made for a view a character doesn't have plays on the nearest one it has, its keys renamed into that view's parts: a side-only character does idle and wave in profile, a front-only one walks facing us. With views set and no required directions, every view is required (`morshed project check`). **Directions every character must have** (`views.required`, e.g. `down, up, right, left`) and `views.map` (which authored view a direction uses) work as before; the older `perspective` setting is kept in step.
- **Variables:** the inputs the config and its preset define (`lookX`, `dir`, `holding`…), what each moves, and **Drop** for the ones this project doesn't use (`"inputs": {"holding": null}`; **Bring back** undoes it). The game sets them on every character; a character's own come from its `edits/inputs.json`.
- **Characters:** each one's missing directions, and **Delete…**, which takes its line out of `morshed.config.js` and moves its folder to `.morshed/trash`.
- **Eye rules** (optional, per character): `characters.<name>.eyes: [{ "views": ["downRight"], "far": "eyeF", "occluder": "beak", "expect": "partial" }]`. `morshed project eyes` renders the far eye with and without its occluder, on each view, state and sample frame, and reports a missing, fully hidden or fully exposed eye. Name the near eye too (`"near": "eyeN"`) and it's reported when the occluder covers it. Three-quarter views with no rule are listed as unverified. `--states`, `--frames` and `--json` choose the samples and the output.
- **Sizes:** `morshed project sizes [--reference pip] [--view side] [--at 96]` measures each character's drawing (without its shadow) against a reference and draws them side by side. `characters.<name>.scale` is how big the game shows one (1: as drawn).

```bash
morshed project check [--strict]     # the project's views, then each character's missing directions
morshed project eyes [hen] [--strict]
morshed unplanned                      # what no tool could do yet: said by an agent, or noticed when something was changed by hand
morshed rules                          # the project's rules in one list: far sides, hands, and what was set on a character by editing it
morshed rules hands off                # for every character (shade:front on, ...); hands@pip on: one character's exception; hands@pip remove
morshed project set '{"views":{"drawn":[{"name":"down","kind":"down"},{"name":"up","kind":"up"},{"name":"side","kind":"side"}],"required":["down","up","right","left"]}}' --yes
morshed project remove chest
```

An input's own transition, apart from state changes: `morshed anim scout inputs blend facing 0` makes facing changes snap (no visible flip), while idle/walk/run still ease and the running clip keeps its phase. At runtime, `puppet.set('facing', 2, { blendMs: 0 })` does the same for one change.

### Sharing your project's API with the studio

The studio uses your project's own AI keys and settings. They stay in your project and on the studio's server: the page never sees a key, and the studio shows only which provider and model are active.

- **Keys:** `OPENAI_API_KEY` and `GEMINI_API_KEY` come from the `.env` beside `morshed.config.js` (git-ignored), from `env: '.env.local'` (or a list) in the config, or from `morshed editor --env path/to/.env`. A key already set in the environment wins.
- **Images (Generate):** `generate: 'openai'` or `'gemini'`, `{ provider, model }`, or a command of your own (the contract is under *Source artwork*). `morshed editor --provider gemini --model …` overrides it for one session.
- **The assistant (Animate):** `chat: 'openai'` or `'gemini'`, `{ provider: 'gemini', model: '…' }`, or a command. `morshed editor --chat-provider` / `--chat-model` override it.
  - The default is OpenAI (`gpt-6.2-sol`) when its key is set, else Gemini (`gemini-4-hydrogen`).
  - A command gets `MORSHED_CHAT_REQUEST`, the path of a JSON file `{prompt, schema}`, and prints its JSON answer (matching the schema) on stdout.

```js
// morshed.config.js
module.exports = { ...preset, characters: [...], env: '.env', generate: 'openai', chat: { provider: 'openai', model: 'gpt-6.2-sol' } };
```

```bash
morshed editor --env ../shared/.env --chat-provider gemini
```

**Delivering to the app:** `art: 'src/content/characters/cat.morshed.js'` on a character makes `morshed build` also copy its art module there. `runtime: 'src/vendor/morshed.js'` at the top level copies Morshed's runtime. `morshed check` fails while a copy differs from the build, so one Build (or the studio's Build button) updates the app.

Each character can override the project's `states`, `poses`, `switches`, `inputs`, `margin`, `anchor`, `stateMachine`, `viewModel` and `blendMs` on its own entry, so characters that move differently can share one project.

**`anchor`** says which point of the box is the character's place: `'bottom'` (the feet, on the bottom edge) or `'center'`. The runtime reports it as `puppet.anchor`; your app positions the container by it.

**States** have the form `{name: {view?, <switch>?: option}}`. Their order is the number the `state` input takes, so add new states at the end. `view` picks which view the state shows (default: the first).

**Poses** come from `poses(options)` and have the form `{state: {frames, loop, parts: {part: channels}}}`, at 60 frames a second.
- **Channels:** `rot` (degrees, clockwise), `x` and `y` (rig units from rest), `sx`, `sy`, `opacity`.
- **Values:** a number is held for the whole state. `swing(n, a, b, phase, ease)` swings back and forth n times. `keys([[t, v, ease], ...])` gives explicit keys. `repeat(n, keys)` plays keys several times over. `pair(name, s => ...)` mirrors a pose onto the left and right limbs, and `stride(name, ph => ...)` puts the far limb half a cycle behind the near one. All of these come from `morshed/motion`.
- **Eases:** `inout` (default), `in`, `out`, `linear`, `hold`.

**Switches** have the form `{name: {default, options: {option: [parts]}}}`: each state shows one option's parts (the biped's `mouth`).

**Inputs** come from `inputs(options)` and come in three kinds:
- `{type, default, blend: {from, to, poses: [a, b]}}` mixes two poses by a number (gaze).
- `{type, default, toggle: {when: [op, value], on, off?, ms?}}` switches a pose on by a condition (heading, a held sign).
- `{type: 'number', default, views: [{view, mirror?}, ...]}` picks the view by its value (an index into the list), whatever the state; states then ignore their own `view`. Only one input per character can do this.

**Per-character options:** `characters[].options` is passed to `poses()` and `inputs()`. The biped reads:
- `look`: how far the pupils move.
- `headLimit`: past this angle, a raised arm bends at the elbow so the paw clears a wide head.
- `simpleArms`: wave with the whole arm.
- `maskPark`: how far a parked mask rests from its place.

**The biped preset** (`js/presets/biped`) has 34 states:
- **Travel:** walk, run, crouch, pounce, climb.
- **Acting:** idle, wave, cheer, confused, embarrassed, startled, scared, tired, sleep, laugh, fall, hang, and more.
- **Stretching exercises:** ex-overhead, ex-side, ex-chin, ….

It also has the `mouth` switch and four inputs: `lookX` and `lookY` (0 to 100, 50 = straight ahead), `dir` (1 right, -1 left; it mirrors the side view) and `holding` (true or false; only in the full `biped` preset, as it's the example game's own: `biped-basic` has the other three).

**The basic biped preset** (`morshed/presets/biped-basic`) is what `morshed init` starts a project on: the same poses, switch and inputs with one state, idle, so a new character's list holds only its own animations. Add more in the studio's **Motion library**, where the full preset's 34 states are a source of their own (*Morshed (ours)*) next to 100STYLE and CMU, worked out for the character and played before you keep them. `morshed init <name> --preset biped` starts on the full set; to take a few in the config, add them by name: `states: { ...basic.states, sleep: biped.states.sleep }`.

### What gets built

`morshed build [name…] [--rive] [--config file]` writes, per character (one that was never drawn is left out, and said so):

- **`<out>/<name>.morshed.js`**: the animated SVG and the metadata the runtime needs. This is the main output. It registers `morshed.art.<name> = {svg, css, meta}` and is also loadable with `require()`.
  - The SVG nests one `<g class="p-<part>">` per part.
  - The CSS plays each state as keyframes, sampled from the same keys and easings the Rive export uses, with the separate `translate` / `rotate` / `scale` properties. Toggles and blends work through attributes and CSS variables that the runtime sets.
  - `meta` lists the states, the inputs, `blendMs` (how long a state change eases) and `scene`: the hash of the scene it was built from, which `morshed check` compares.
  - No Rive CLI or account is needed.

#### The Rive export

Turn it on with `morshed build --rive`, `rive: true` in `morshed.config.js`, or `rive: true` on one character. It's a fallback: use it only where a runtime can't play the animated SVG, or to hand a character to someone working in the Rive editor. Everywhere else, ship the SVG: it's smaller, needs no account, and is what Morshed's studio, checks and tests are built around.

With the export on, `morshed build` also writes the following. It stops before building anything if the Rive CLI isn't installed or signed in:

- **`<out>/<name>.riv`**: the Rive file, published (signed) by the Rive CLI on your machine. It's copied to `riv` too, if the character sets it. On a Free Rive plan the file carries Rive's watermark splash, and publishes are limited per month.
- **`<out>/<name>.riv.json`**: its stamp, written only after a successful publish (and copied next to `riv`):

  ```json
  { "morshed": "0.5.0", "name": "cat", "artboard": "Cat",
    "scene": "sha256:…", "riv": "sha256:…", "published": "2026-11-30T00:11:16.016Z" }
  ```

  `scene` hashes the `scene.rml` the `.riv` was published from, and `riv` hashes the file itself. `morshed check` regenerates the scene from the current `rig.json` and config and compares the hashes, so a `.riv` counts as stale as soon as either changes.
- **`<out>/<name>/scene.rml`**: the Rive markup. The Rive CLI verifies it and renders `build/<name>.png`. It contains:
  - one artboard, holding a box with room round it (`margin`) for squashes and tails;
  - one state machine (`stateMachine`) whose layer 1 cross-fades between states by the `state` number;
  - one layer per input;
  - a view model of the same name, with `state` and each input as properties.

`--no-publish` (with `--rive`) checks the Rive markup without publishing, and warns that the `.riv` files are now out of date. The old flags still work: `--svg-only` and `--no-rive` are the default now, and `--publish` means `--rive`.

`morshed check` checks every character's art, and the `.riv` where the Rive export is on (`morshed check --rive` checks it everywhere). A stale `.riv` left over from an export that's now off is only a note.

### In a page

```html
<script src="morshed/js/runtime/morshed.js"></script>
<script src="morshed-build/cat.morshed.js"></script>
<div id="cat" style="width: 120px"></div>
<script>
  const cat = morshed.puppet(document.getElementById('cat'), morshed.art.cat);
  cat.setState('walk');      // eases from the current pose over meta.blendMs (110 ms)
  cat.set('dir', -1);        // heading left
  cat.set('lookX', 80);      // eyes right
  cat.set('holding', true);  // a paw up
</script>
```

The container sets the width, and the character stands on its bottom edge; squashes and raised arms may draw outside it.

- **Smooth changes:** a new state, a toggle (`dir`, `holding`) or a view change (top-down `facing`) eases from the pose the character is in, part by part, over `blendMs`. That's `blendMs` in the config (default 110), or `{ blendMs }` on the puppet, where 0 snaps. An interrupted change continues from where it was. Gaze blends (`lookX`, `lookY`) ease with a CSS transition.
- **Shadow DOM:** pass `{ styleRoot: shadowRoot }` so the CSS lands inside it.
- **The Rive export:** load `@rive-app/canvas` first and pass `{ riv: url or ArrayBuffer }`. The SVG stands in while the file loads.
  - **`strict: true`** (development and tests): a missing Rive runtime, a load error, a load slower than `strictTimeout` (default 8000 ms), or a `.riv` whose stamp doesn't match the art becomes an error: a `console.error`, `onError(error)` and a red marker over the character.
  - **Without `strict`**, the same problems keep the SVG, with a `console.warn`.

### Behavior: what the characters do, as a state machine

A **behavior file** says what a character does in an app, and when: a state machine of routines that Morshed's behavior runner plays. The app supplies what only it can do (run to a spot, climb, play a sound, show a bubble) as named **actions**; Morshed runs the graph, the timing, the priorities and the states.

- `<character folder>/behavior.json` is that character's own behavior.
- Routines with several characters (the mouse taunts, the cat chases) go in project files listed in `morshed.config.js` under `behavior.files`.

```jsonc
{
  "morshed-behavior": 1,
  "actors": ["cat", "mouse"],          // the characters it drives (default: the file's character)
  "start": "offstage",
  "vars": { "visits": 0 },             // its own vars, with starting values
  "nodes": {
    "offstage": { "priority": 0, "steps": [] },
    "chase": { "priority": 1, "group": "chase", "steps": [
      { "do": "action", "action": "sfx", "args": { "sound": "squeak" } },
      { "do": "together", "branches": [
        [{ "do": "action", "action": "enter", "actor": "mouse", "args": { "side": "left" } }],
        [{ "do": "wait", "ms": 400 }, { "do": "action", "action": "enter", "actor": "cat", "args": { "side": "left" } }] ] },
      { "do": "action", "action": "reachPointer", "actor": "mouse", "as": "there" } ],
      "exit": [{ "do": "state", "actor": "cat", "state": "idle" }] },
    "taunt": { "priority": 1, "steps": [
      { "do": "state", "actor": "mouse", "state": "taunt" },
      { "do": "wait", "ms": [300, 600] },
      { "do": "action", "action": "exit", "actor": "mouse", "wait": false },
      { "do": "state", "actor": "cat", "state": "pounce" },
      { "do": "join" } ] },
    "scared": { "priority": 2, "steps": [ ... ] }
  },
  "edges": [
    { "from": "offstage", "to": "chase", "on": "timer", "ms": [60000, 180000] },
    { "from": "chase", "to": "taunt", "on": "done", "when": [{ "var": "there", "op": "==", "value": true }] },
    { "from": "chase", "to": "offstage", "on": "done" },
    { "from": "*", "to": "scared", "on": "event", "event": "shake" }
  ]
}
```

**Nodes.** Each node runs its steps in order, then waits for an edge to take it on.
- `state {actor, state}` sets an actor's animation state.
- `wait {ms}` waits a fixed time, or a random time with `[min, max]`.
- `action {action, actor?, args?, wait?, as?}` calls the app's action.
  - It waits for the action to finish, unless `"wait": false` (a later `join` waits for it).
  - `as` keeps its result in a var.
  - An argument may be `{ "var": "name" }`, the var's value.
- `join` waits for the actions that ran on.
- `set {var, value | add}` sets or adds to a var.
- `together {branches}` runs step lists at the same time.
- `exit` steps run (not awaited) whenever the node is left, finished or interrupted: for tidying up.

**Vars.** The last waited-for action's result is `result`, an event's data is `event`, and the message of an action that threw is `error`.

**Edges.**
- **Triggers** (`on`):
  - `done`: the node's steps finished.
  - `event`: the app reported `event`.
  - `timer`: `ms` after the node started.
  - `idle`: `ms` since the last event.
- **Conditions** (`when`): all must hold. Each is `var op value`, with `op` one of `== != < <= > >=`.
- **`chance`** (0..1) and **`weight`** pick among several edges.
  - Of the edges that pass at once, those with conditions win over those without, like an if before its else.
  - Among those, one is picked by weight.
- **Interrupts.** A node's own edges may cut its steps short. `"from": "*"` (any node) only moves into a node of **higher priority** than the current one, so priorities decide what may interrupt what (a scare beats a visit, a break beats a scare).
- **Going back.** `"to": "<back>"` returns to what an interruption interrupted. A `"*"` edge that moves into a higher priority remembers the node it left, on a stack, so interruptions can nest. An edge to `<back>` enters that node again, with its steps from the start, or the start node when nothing was interrupted.
  - For example, `{ "from": "*", "to": "fall", "on": "event", "event": "ground-lost" }` with `{ "from": "fall", "to": "<back>", "on": "done" }` falls, then carries on with whatever the character was doing.
  - `start`, `goto`, `stop` and entering a node of priority 0 forget the stack, and `b.stack` lists it.
  - An edge from `"*"` can't go back. `morshed check` notes a `<back>` from a node no interruption leads to (it can only go to the start).

**The project's actions** are declared in `morshed.config.js`. The studio lists them in its pickers, and `morshed check` checks every step's arguments against them:

```js
behavior: {
  files: ['behavior/pair.json'],                            // multi-character behaviors
  actions: {
    runTo: { actor: true, params: { x: { type: 'number', min: 0, max: 1, required: true }, speed: 'number' }, doc: 'run to x' },
    sfx:   { params: { sound: { type: 'enum', values: ['boing', 'pop', 'squeak'], required: true } } },
    say:   { actor: true, params: { text: 'string', ms: 'number' } },
    reachPointer: { actor: true, doc: 'get within a leap of the pointer; true if it got there' },
  },
  events: { shake: 'the pointer was shaken', back: 'the user came back' },   // or a list of names
  vars: { cursorSeen: 'boolean' },                          // values the app sets
  out: 'src/content/behaviors.js',                          // optional: morshed build writes them all here
},
```

- **Parameter types:** `number` (with `min` and `max`), `string`, `boolean`, `enum` (with `values`) or `any`.
- **Other fields:** `required` makes an argument required, and `actor: true` means the action needs an actor.

**Running it in the app.** The runner is `js/runtime/behavior.js` (`require('morshed/behavior')` in Node). `morshed build` copies it beside `runtime:` as `morshed-behavior.js`, and writes `behavior.out` (`morshed.behaviors[name]`, also a CommonJS module):

```js
const b = morshed.behavior(morshed.behaviors.pair, {
  actors: { cat: catPuppet, mouse: mousePuppet },      // setState(state) is called on these
  actions: {                                            // async handlers; their return value is the step's result
    runTo: async ({ x, speed }, ctx) => { await loco.run(ctx.actor, x * innerWidth, { speed, signal: ctx.signal }); return true; },
    sfx: ({ sound }) => sfx.play(sound),
    reachPointer: (args, ctx) => approachPointer(ctx.actor),
  },
  vars: { cursorSeen: false },
  // setState: (actor, state) => ...                    // instead of actors[actor].setState
});
b.on('node', (name, from, edge) => console.log(from, '->', name));   // also 'step', 'error', 'stop'
b.start();                       // from doc.start (or b.start('node'))
b.event('shake', { x, y });      // -> true if an edge took it
b.set('cursorSeen', true);  b.get('visits');  b.node;  b.busy;  b.stack;  b.goto('nap');  b.stop();
```

- An action's `ctx` has the following:
  - `actor` (the object from `actors`) and `actorName`;
  - `signal`, an AbortSignal that aborts when the node is interrupted, so long moves can stop early;
  - `node` and `behavior`.
- A thrown action ends the node's steps: `error` is set, `result` is false, and its `done` edges decide.

**`morshed check`** fails on errors in a behavior file: an unknown state, action or node; a wrong argument; a bad edge or timer. It notes warnings: unreachable nodes, conditions on vars nothing sets, events the project doesn't declare, and loops of `done` edges that never wait. `morshed build` refuses to write `behavior.out` while there are errors.

### Using Morshed correctly

This section is for AI assistants (and people) working in a project that uses Morshed.

- **The animated SVG is the main output** for web pages and desktop apps. Build it with `morshed build`, test it in the demo page or the app, and ship `<name>.morshed.js` with `runtime/morshed.js`.
- **Ship the animated SVG.** Rive is an opt-in fallback export (`--rive`, or `rive: true`). Don't turn it on, suggest it, or run Rive commands unless the user asks for the Rive fallback.
- **The Rive export needs the user's own `rive login`.** Only the user can sign in: never sign in or enter credentials for them. If a Rive build says the CLI isn't signed in, tell the user to run `rive login`, and don't report the Rive export as done. A Free Rive plan limits publishes per month, so don't publish in a loop.
- **Run `morshed check` before calling art work finished.** It must pass.
- **After changing `draw.py`, the poses or the config:** run `python3 draw.py`, then `morshed build`, then `morshed check`.
- **AI reference images cost the user money and need their own key.** Use the configured provider (`morshed source providers`), and confirm before making many images. Never ask for a key in chat or write one to a file. Without a key, ask the user which provider they want, or have them make the image themselves and `morshed source import` it.

### Source artwork: images, video frames and AI

The reference you draw over can come from a still image, a frame of a video, or an image generator, started from a prompt or from that image or frame. The command line and the editor's **Source** page do the same steps and keep them in one record, `<character>/source/source.json`, so you can switch between them:

```bash
morshed source import characters/bean sketch.png                    # a still image
morshed source import characters/bean walk.mp4 --time 0:02.4        # a video, and a frame of it
morshed source frame characters/bean --frame 61                     # another frame, by index (or --time)
morshed source generate characters/bean --provider openai --turnaround --prompt "a round blue bean with tiny feet"
morshed source generate characters/bean --prompt "the same bean, waving" --reference base   # from the chosen image
morshed source choose characters/bean g1:3                          # image | frame:<N> | <generation>:<n>
morshed source use characters/bean --view front --stage 700x1000    # → reference-front.png
morshed source use characters/bean --view side --column 2/2          # the second view of a turnaround sheet (cut at the gap between views)
morshed source status characters/bean
```

- **Video:** needs `ffmpeg` and `ffprobe`. A frame chosen by index or by time is the same exact frame, and each is kept as `source/frames/frame-<index>.png`.
- **The Source page** (`morshed editor`, then *Source artwork…*): drop in a file, scrub the video frame by frame (← →), generate alternatives, click one to choose it, and make the reference.
- **`use`** trims a plain background, fits the image onto the stage standing on the bottom margin, and saves it as `reference-<view>.png` beside `draw.py`, ready for `draw.py --preview` and the editor. The record keeps the media, every picked frame, every generation (prompt, reference, alternatives) and which image each reference came from, so you can go back and choose again.

#### AI reference images

Morshed has two image providers built in. Both use **your own API key**, and each image they make is billed to your account:

| Provider | Key (you set it) | Default model | With `--reference` |
|---|---|---|---|
| `openai` | `OPENAI_API_KEY` | `gpt-image-2.6-sunburst` | the edit endpoint, with the image as a reference |
| `gemini` | `GEMINI_API_KEY` | `gemini-nano-banana-2.1` | the image sent along with the prompt (it answers with JPEG) |
| `placeholder` | none | test cards, no AI | the image pasted on the card |

- **Keys:** set the key in the shell you run Morshed from (`export OPENAI_API_KEY=...`), or in a `.env` file next to `morshed.config.js`. `morshed init` adds `.env` to `.gitignore`, and Morshed warns if a `.env` isn't ignored. Morshed only reads keys. It never writes them to the config, `source.json`, logs or the editor page, and it takes them out of error messages. Generation runs in the localhost server, so the browser never sees a key. Don't paste a key into a chat with an assistant.
- **Choosing a provider:** `--provider`, or `generate: 'openai'` (or `'gemini'`) in `morshed.config.js`. `morshed source providers` shows which have a key.
- **Models:** `--model` or `MORSHED_OPENAI_MODEL` / `MORSHED_GEMINI_MODEL` pick another model, e.g. a cheaper one or one your account has.
- **`--turnaround project`** treats the prompt as a description of the character and sends the request Morshed draws from best (`--turnaround` alone and `--turnaround topdown` are the older fixed sheets, front + side and down, up, side):
  - a model sheet with the project's views left to right in their order, the same proportions in each;
  - flat colours, a bold even outline, no shading, a plain white background;
  - the arms a little away from the body;
  - an original character, not resembling any existing one.

  The record keeps both your description and the full prompt. The editor's Source page has the same provider and turnaround pickers.
- **Cost:** `--count` defaults to 2 alternatives, and the editor asks before making more than 2 with a paid provider. For trials, `--quality low --shape square` is OpenAI's cheapest setting (about a cent an image).
- **Gemini on the free tier:** Google's free tier gives no image model any quota, so Gemini answers "quota exceeded" until billing is enabled for the key in Google AI Studio. With billing on, the default model is the cheapest Gemini image model (about $0.034 an image at 1K).
- **Your own command:** set `generate: 'python3 tools/gen.py'` in `morshed.config.js` (it runs from the config's folder), or set `MORSHED_IMAGE_COMMAND`. The command gets `MORSHED_PROMPT`, `MORSHED_COUNT`, `MORSHED_OUT` (a folder) and `MORSHED_REFERENCE` (an image path, or empty) in its environment. It writes PNG, JPEG or WebP files into `MORSHED_OUT`; `templates/generate-placeholder.py` is an example.
- **Without an API:** make the image in any tool you like (ChatGPT, an image app, a drawing), then `morshed source import` it.

### The studio (`morshed editor`)

```bash
morshed editor                             # http://127.0.0.1:8791, for the project in this folder
```

It opens with one character picker (the characters in `morshed.config.js`, and **+ New character…**), a **Build** button beside it, and its tabs. The button lights up (● Build) when the character's art is behind its edits, and builds it; it says **Built ✓** when it's up to date, and then opens a window with every output's status, the log and **Build all again**. Saves build by themselves. Edits made outside the studio (the CLI, MCP, another tab) show up by themselves, with a short note that fades.

**Theme** (Light, Dark or System, which follows your computer) and **Stage** (the background the artwork is shown on: light, dark or a checker) are in the header. They're kept per browser, apply to every tab, and are separate settings because art is judged on its real background. All colours are variables in `editor/theme.css`.

**Zoom** on the Rig and Animate stages: − / % / + in the stage's corner (the % button fits it again), the + − 0 keys, Ctrl/⌘ + scroll or a trackpad pinch to zoom at the pointer, and scroll or middle-drag to pan once zoomed in. Handles and drags keep working at any zoom.

The tabs:

- **Generate:** where a character starts.
  - Import an image or a video and pick a frame.
  - Or drop or paste a **link**. The studio's server downloads it, http(s) only, images and videos up to 200 MB. For a web page it uses the page's `og:video` or `og:image`, and it records the link.
  - Or make alternatives with your own OpenAI or Gemini key (see *Source artwork*).
  - Then choose one, cut the turnaround into views, and save `reference-<view>.png`. ⤢ on a picture shows it large.
- **Parts:** what each piece looks like, for characters made with `draw.py --parts`. The buttons over its stage switch the view, as in Animate and Rig, and it opens on the one you were looking at there. Moving, scaling, rotating, mirroring and restacking parts, editing their points, recolouring, and splitting parts all go into the build: saved to `edits/parts.json` and `edits/parts/`.
  - **Layers** lists the view's parts as a tree, like a design tool's: front at the top, nested by parent, with ▸/▾ to collapse.
    - Click a row to select the part, and selecting on the stage highlights its row.
    - 👁 hides a part and its children, like Hide; 🔒 locks it so it can't be clicked or moved on the stage. Neither is saved.
    - Drag a row onto a sibling to restack it in front of or behind that part. This is the same as Back/Front, saved with **Save layout**. Dragging a part to another parent isn't supported on the stage: use `parent` (below).
    - To draw a part above or below a part in another group (a biped's arms, children of the torso, over its legs), use a **draw rule**: `morshed parts <char> order armL --after legR` (or `morshed_parts` over MCP). It works like Rive's Draw Order rules, and like Spine keeping draw order apart from bones. The part keeps moving with its own group: the build wraps it in follow groups (`torso-for-armL`) that play that group's motion in every state and input, in the SVG and the Rive export alike. A plain restack of the part (`--front`, `--back`, a sibling) drops its rule.
    - To move a part, with its children, under another part of the same view (a side-view tail that should follow the torso when it tips), use `morshed parts <char> parent sTail sTorso` (or `morshed_parts` over MCP). It's saved as `"parents"` in `edits/parts.json`. The rest pose doesn't move: the part keeps its shapes, layout and pivot, and only what it inherits changes, so it now turns with its new parent. It also keeps its old place in the drawing order. The build gives it a draw rule beside the part it was drawn next to (`sTorso-for-sTail`, behind `sLegF`), and that rule isn't saved. Its own draw rule (`order sTail --before|--after <p>` outside the group) wins over that rule, and a plain restack (`--front`, `--back`, a sibling) puts it inside its new parent. `parent <part> --clear`, or naming its draw.py parent, brings the original tree back. Refused: a part under itself or one of its own children, a missing part, or a part in another view.
    - Expression options carry a tag with their option; ● marks the one shown.
    - A part drawn in more than one run (head, head-2, …) is one row.
  - **Rename** a part by double-clicking its row, or with F2. The new name must be a valid id (a letter, then letters, digits, - or _) that no other part or view uses. Undo/Redo take renames back.
    - **draw.py's parts** keep their name in `draw.py`. The rename is stored in `edits/names.json` (`{"head": "skull"}`), and the build uses the new name everywhere: the rig, the SVG classes (`.p-skull`) and the Rive bones.
      - The project's poses, switches and inputs (presets, `morshed.config.js`) still say `head`; they're translated on the way in, so they follow.
    - **Parts made in the studio** (split off or added) are renamed in place: their `edits/parts.json` entry and their `edits/parts/<name>.svg`.
    - **The studio's other edits are rewritten:** `pivots.json`, `poses.json`, `inputs.json` and `expressions.json`, and parts added under the renamed part keep it as their parent.
    - **What can't follow** is code outside Morshed that uses the old name, such as an app's CSS or Rive bone lookups, or a config's own logic. The editor says so after each rename, and points out when `morshed.config.js` mentions the old name.
    - Behavior files name states and actions, not parts, so they're unaffected.
  - **The selected part's name** is shown as a heading in the *Selected* panel, with its view or expression option under it.
  - **Split…** (or S) separates things drawn together in one part, like a brow and whiskers inside the side head. Click the shapes that go to the new part, press *Split off as new part*, name it, and Save. The shapes keep their exact drawing. The new part goes inside the original part, right where its shapes were drawn, and turns about the middle of its own shapes, so it follows the part and can also move on its own (Rig and Animate list it as a joint).
  - **Expressions** are groups of shapes for one feature, like the mouth (smile, flat, open…) or the eyes (open, closed). In Animate each group is one layer, and its shape is keyed like any property. In Parts, click one in Layers to see and edit it; its dot makes it the one the character has, saved at once in every tab. *New expression…* starts another as a copy of the picked one, in every view. From the command line: `morshed parts <char> expressions new <group> <name> [--from <one>] [--default]`.
  - **✦ Ask the assistant** (above the Parts layout, or *Ask the assistant about it* for the selected part) works on one view. It sees the parts' boxes, colours, outline widths and each part's paths by number, plus the reference image. You can ask it to split parts ("split the eyebrow and the whiskers out of the side head"), edit them ("make the ears bigger", "thicker outline on the tail", "recolour the scarf red") or create them ("add a frowning mouth", "add a winking eye set", "draw a party hat").
    - It answers with moves, recolours, splits (path numbers moved, exactly as drawn, into a new part, as Split… does), redrawn parts and new parts. A new part hangs on a joint (`parent`) and may be a new option in an expression group, or the start of a new group.
    - Paths are checked before anything is shown: absolute M, L, C, Q and Z only, capped in size and kept near the stage.
    - The change is made at once and played on the stage, as parts edits (never in `draw.py`). **Undo this** under the message takes it back.
    - Each message is one paid request; by default the studio asks first.
  - **New expression options are usable in Animate.** They're shapes of their group's layer ("Mouth", "Eyes"), and the Animate assistant knows the new options.
  - **Each expression group is one layer on the timeline** (*Mouth*, *Eyes*, or *Tail shape* for a part's shape variants) with its shape picker at the playhead. With its stopwatch off, the shape holds through the state; turn it on (or Auto-key) and each pick keys a shape at the playhead, held until the next key, so a state can blink or open its mouth halfway through. ◀ ◆ ▶ move between, add and remove keys. Open the layer (▸) to move or scale one of its shapes.
  - **Dynamic layers (key shapes).** A layer can change its *shape* smoothly instead of switching drawings: edit a part's shape and pick **A key shape** (or, on a part that has some, **Key shape: …** / **New key shape…**). A key shape starts as a copy of the drawing; move its points (don't add or remove any) into the other shape, a mouth wide open, say. The part then gets a **Shape: <name>** property, 0% (as drawn) to 100% (the key shape), keyed like Opacity, and in-between values are real in-between shapes. A key shape whose points don't match the drawing is left out with a note saying why. The animated SVG blends them as it plays (`--rk-k-<name>` on the part, reshaped each frame by `morshed.js`; still frames and videos too); the Rive export keeps the drawing. From the command line: `morshed parts cat key mOpen ah` makes one, `morshed parts cat path mOpen 0 --d "M..." --key ah` edits it, `morshed parts cat keys` lists them, and `morshed anim cat key talk mOpen --at 0.5t --shape ah:1` keys it.
- **Rig:** the joints. The built character at rest has a handle on every joint's pivot. Drag a handle to move the pivot its part turns about, and bend or wiggle any part to check its joint. The buttons over the stage switch the view, as in Animate, and it opens on the one you were looking at there; ⋯ copies a view or removes a copy. Saved to `edits/pivots.json`.
- **Animate:** the character playing through the SVG runtime, laid out like After Effects or Animate: **States** on the left (like Animate's scene list), the stage with a timeline under it, and **Properties** on the right.
  - **Views:** the buttons over the stage (*Front*, *Side*…; a menu when there are more than four) only change what you look at, and the timeline lists that view's layers. Each animation says beside its name which views it moves in. A view where it has no movement is faded; looking at it offers to animate it from the version in a view that has some (*Animate from the front version*), copied onto the matching parts to adjust. **Plays on**, the view your app or game shows, is in the animation's ⋯ menu (or right-click); it asks before you pick a view where the animation stands still, and the list marks one that does. Characters whose views come from an input (top-down `facing`) pick it there instead. In the terminal: `morshed anim <char> view <state> [<view>]` and `start-view <state> <view> [--from v]`.
  - **Preview inputs:** the variables, each shown only on the views it moves: on a front-view state `dir` (it mirrors the side view) is listed as *side view only* instead.
  - **States:** the character's states with their length (↻ loops; ● edited here). **+ New** copies a state under a new name, and **Revert this state** drops its edits.
  - **Time:** a ruler in frames and seconds at 60 fps. Click or drag it to scrub, use ← → for a frame at a time, Space to play or pause, and loop on or off. A zoom slider widens the timeline.
  - **The stage:** click a part's art to select it, and drag it to pose it: its joints turn so it follows the pointer (a hand turns the forearm and upper arm, a foot the shin and thigh, a head its neck). The body moves as a whole, and Alt slides one part off its place (**Position**; Shift keeps to one axis). Right-click a part, a layer, an animation or a joint for what you can do with it, such as copying and pasting a pose. The selected layer has After Effects' handles: the round one above its box turns it (**Rotation**; Shift for 15° steps), the corners scale it (**Scale**; with ⛓ on, or Shift, X and Y together), and the crosshair is its **Anchor Point** (drag it to move the joint). A drag shows as you go and saves once you let go, by the same rules as the panel: a keyframe at the playhead where the property is animated (or Auto-key is on), otherwise a held value. Click the background to deselect.
  - **Shortcuts** (After Effects'): **P S R T A** show only Position, Scale, Rotation, Opacity or Anchor Point in the timeline, for the selected layer or for every layer (Shift adds another; again hides it). **U** shows the animated properties. **J / K** go to the previous or next keyframe, **Home / End** to the first or last frame, **PageUp / PageDown** a frame back or on, and **Space** plays or pauses. **Esc** deselects.
  - **Layers:** every part of the state's view, nested as in the rig, by name: "Near arm" for `sArmN`, with a view badge (Front, Side) instead of the prefix. Names are made from the ids and you can rename them (double-click, or **Rename**); a name is only a label, the id stays (`edits/labels.json`, `morshed parts <char> label`). Click a layer to select it; ▸ opens its **Transform**.
  - **Transform**, After Effects' properties on Morshed's channels: **Position** (`x`, `y`: offset from where the part is drawn, rig units), **Scale** (`sx`, `sy`, in %; ⛓ keeps X and Y together), **Rotation** (`rot`, °) and **Opacity** (%). The Properties panel adds **Anchor Point**, the part's joint (the Rig tab's, the same in every state).
    - Values are hot text: drag left or right to change one (Shift ×10, Alt ×0.1), click it to type, or ↑ ↓.
    - **⏱ the stopwatch.** Off, the property isn't animated: a change holds in this state, no keyframe. On, each change is a keyframe at the playhead. Turning it on keys the value at the playhead; turning it off asks first, then drops the keyframes and keeps the value at the playhead (Undo brings them back). **● Auto-key** keys a property that isn't animated yet when you change it, like Animate's and Blender's.
    - ◀ ◆ ▶ beside an animated property: the previous keyframe, a keyframe at the playhead (add or remove), the next keyframe. ↺ resets the property to the project's pose in this state.
    - Each property's track draws its value curves with the easings as the build plays them; a `hold` shows as a step.
  - **Keys:** keys are ◆. Click to select (Shift-click for more), drag to move in time, Delete to remove. Right-click for After Effects' keyframe assistants: **Easy Ease** (F9: slow into the key and out of it), **Easy Ease In** (Shift+F9: slow arriving), **Easy Ease Out** (⌘⇧F9 / Ctrl+Shift+F9: slow leaving), **Linear**, and **Toggle Hold Keyframe** (⌘⌥H / Ctrl+Alt+H). Morshed keeps one easing per segment (inout, in, out, linear, hold), so an assistant sets the side of each segment next to the key. The selected keys' frame and easing are in the Properties panel. **Undo / Redo** (⌘Z / ⇧⌘Z) step through this page session's edits, joints and names included.
  - **Appearance** (in Properties, below Transform): the selected part's paths, numbered as `morshed parts <char> paths <part>` lists them. Each has a **Fill** and an **Outline** colour (⌀ removes one) and the outline width (hot text, rig units). A fill can be a gradient: **Line** or **Round** in its colour picker, 2 to 6 colours, placed in the shape and moving with it (outlines are one colour). Parts opens the same list with **Colours…**; ↺ puts a path back as drawn. **Swap colour…** replaces one colour with another on every path of the character (the palette list below it; ✕ undoes one). Appearance is the same in every state: it isn't keyed. It's saved to `edits/paint.json` and the build applies it after draw.py's art, so the SVG and the Rive file both get it. Each path edit keeps the paint it replaced: if draw.py later draws that path differently, the build warns and skips the edit rather than painting the wrong path.
  - Every change has a command: `morshed anim <char> set | stopwatch | reset | ease`, `morshed parts <char> label | paint | palette`, `morshed rig <char> pivot` (and `morshed_anim`, `morshed_parts`, `morshed_rig` over MCP).
  - **✦ Assistant** opens the project's one chat beside the sidebar. Ask it to change the animation ("make the wave bigger and faster"), make a new state, or add an input (a blend or a toggle).
    - Its change is checked against the character's parts, clamped to sane ranges, made at once and played. **Undo this** under the message, or Undo, takes it back.
    - Each message is one paid request on your account (see *Sharing your project's API with the studio*), and by default the studio asks first.
    - The chat keeps its history per character for the page session.

  Saved to `edits/poses.json`, `edits/inputs.json`, `edits/pivots.json` (anchor points), `edits/labels.json` (names) and `edits/paint.json` (appearance). (The optional Rive fallback isn't previewed here.)

- **Behavior:** each character's behavior file (see *Behavior* above) as a graph you edit, plus the project's multi-character ones.
  - It opens on a behavior that exists for the character: its own `behavior.json`, or else the first project behavior it acts in. A character with none of its own gets a **Create one** button, and links to the shared behaviors it's in, rather than an empty graph.
  - The layout runs left to right from the start node: a routine's nodes sit together, and nodes only an *any* edge reaches (interrupts) get a band below. A graph bigger than the view starts at its left at a readable size; drag to pan.
  - **The graph:** nodes are routines; the start node has a heavy outline. Edges are labelled with their trigger, and edges from *any* are dashed.
    - Drag nodes to arrange them, drag the background to pan, and use the wheel to zoom. **Tidy** lays the graph out again.
    - Double-click the graph or press **+ Node** for a new node. Select a node and press **Connect →** (C), then click the target, for an edge. Delete removes the selection.
  - **The inspector:**
    - For a node: its name (renaming updates the edges), priority, group, start, and its steps and exit steps. Steps are a list with pickers for actors, states, the project's actions and their typed arguments; ↑ ↓ reorder them.
    - For an edge: from, to, trigger, event, time, conditions, weight and chance.
    - With nothing selected: the actors, the start node, the vars, and the project's actions.
  - **Problems** are checked as you edit (unknown states and actions, bad arguments, unreachable nodes) and shown under the inspector; nodes with errors have a dashed red outline.
  - **Preview** runs the behavior with Morshed's runner on the real characters.
    - Actions are stubbed: they're logged, wait a moment and return true (or false, to try the other branches).
    - Buttons fire the events, and the project's vars can be set.
    - The current node is green, and the edge just taken is highlighted.
  - **Undo / Redo** (⌘Z / ⇧⌘Z) and **Save** (⌘S) write the behavior file. Node positions are saved too; `morshed build` leaves them out of the app's copy.
  - **✦ Assistant:** ask it to change the behavior ("when the pointer is shaken, hide behind the left edge", "add a nap that a click interrupts"). Its change is checked against the states and actions first.
    - It's made and saved at once, and played in the graph. **Undo this** under the message takes it back.
    - Each message is one paid request.

- **Build** (the last tab, the last step: making what the app loads). It shows what `morshed check` sees, a card per character plus one for the project, with every output and what's wrong with it. It runs Morshed's own steps in the studio's server, one at a time (never anything the page asks for), with the log right there:
  - **Build \<character\>** / **Build all:** `morshed build`, including the copies into your app (`art`, `runtime`, the behaviors).
  - **From drawing:** runs the character's `draw.py` and `draw.py --parts`, after you change the drawing.
  - **Previews:** `draw.py --preview --turn`, shown in the page (the drawing as `draw.py` makes it, before studio edits).
  - **Export Rive…** (only in projects that turn the Rive fallback on with `rive: true`): `morshed build --rive`. It first shows whether the Rive CLI is signed in, and reminds you that each export uses your Rive plan's monthly publishes. The studio never signs in for you.
  - **New character…:** `morshed init` (side-on or top-down), from a form. It's also in the character picker.

**Where studio edits go.** `draw.py` (or a `rig.json` from elsewhere) stays the source of the shapes, and the studio never writes to it. Edits are small data files in an `edits/` folder next to the character's `rig.json`. `morshed build` and `morshed check` merge them on top, so `check` reports the art as stale until you rebuild. Commit them with the character.

```jsonc
// edits/parts.json: the Parts layout's changes, against what draw.py --parts made
{
  "morshed-parts": 1,
  "parts": {
    "earL":   { "base": [168, 26, 148, 218], "layout": [198, 26, [-1, 1], 0] },  // moved 30 px and mirrored
    "torso":  { "shapes": true, "drawn": "645d8ed050e0" },                        // edits/parts/torso.svg replaces its shapes; drawn: the drawing it was edited on
    "sBrow":  { "split": "sHead-2", "pivot": [403, 154], "base": [364, 132, 178, 216], "shapes": true }  // split off sHead-2: a child of sHead
  },
  "order": ["front|tail", "front|torso", "..."]                                  // only if parts were restacked
  "drawRules": { "armL": { "above": "legR" } },                                  // parts drawn above/below a part outside their group
  "parents": { "sTail": "sTorso" }                                                // parts moved under another part (rest pose unchanged)
}

// edits/inputs.json: new inputs, as in a config's inputs (a blend or a toggle)
{ "wag": { "type": "number", "default": 0, "blend": { "from": 0, "to": 100, "poses": [{}, { "tail": { "rot": 30 } }] } } }

// edits/pivots.json: joint overrides, in rig units (the same units as rig.json)
{ "foreR": [79.61, 87.62] }

// edits/poses.json: per-state overrides (channel by channel) and new states
{
  "wave":  { "parts": { "armR": { "rot": [{ "t": 0, "v": -110 }, { "t": 0.5, "v": -160 }, { "t": 1, "v": -110 }] } } },
  "dance": { "frames": 60, "loop": true, "view": "front",
             "parts": { "torso": { "rot": [{ "t": 0, "v": -8 }, { "t": 0.5, "v": 8 }, { "t": 1, "v": -8 }] } } }
}
```

- **Renames** (`edits/names.json`): `{"<draw.py's name>": "<new name>"}`, applied after the parts edits and before the pivots. `morshed check` fails when a renamed part is gone from the drawing, or when a new name is invalid, taken twice or a view's.
- **Split parts** (`"split": "<part>"`, shapes in `edits/parts/<name>.svg`) go inside the part they came from, right after its shapes, turning about `pivot` (stage pixels; the middle of their shapes if missing). Splits saved by Morshed 0.9 or earlier sat beside the part instead and didn't follow it; from 0.10 they go inside it too.
- **Added parts** (`"add": {parent, after?, pivot, opacity?}` in `edits/parts.json`, shapes in `edits/parts/<name>.svg`, stage pixels) hang on `parent` with their own pivot. With `group`/`option` they're an expression option, at rest opacity 0.
- **`edits/expressions.json`** adds options to a switch group, or makes a new group. A state shows an option with `"switches"` in `edits/poses.json`, one held through it (`{"mouth": "open"}`) or keys, each holding until the next (`{"mouth": [{"t": 0, "v": "smile"}, {"t": 0.5, "v": "open"}]}`, t from 0 to 1); a pick of an option that no longer exists falls back to the group's default, with a warning.

  ```json
  { "mouth": { "options": { "frown": ["mFrown", "smSmile"] } },
    "eyes":  { "default": "open", "options": { "open": ["eyes"], "wink": ["eWink"] } } }
  ```
- **Parts edits:**
  - `base` is the part's box as `draw.py --parts` placed it (stage pixels).
  - `layout` is the editor's `[left, top, scale, rotation]`: scale is a number or `[sx, sy]` (a negative `sx` mirrors), and rotation turns about the part's top centre.
  - The build turns the change into a move of the part's art, in rig units.
  - Part names are the editor's: a part's name, or `<name>-2`, `-3`, … for the later runs of a part whose art is split by its children.
  - `parts/` itself stays what `draw.py --parts` wrote, so running it again keeps your edits.
  - An edit whose part has gone from the drawing is reported and skipped.
  - The rig needs `views_meta` (how each view's stage pixels map to rig units), which `draw.py` writes from Morshed 0.7 on.
- A channel is a number (held for the whole state) or keys `{t, v, ease?}`, with `t` from 0 to 1 and `ease` one of `inout` (the default), `in`, `out`, `linear` or `hold`. Channels are `rot`, `x`, `y`, `sx`, `sy` and `opacity`.
- A state that exists has the channels you give replaced (and `frames`/`loop` if given).
- A new name becomes a new state, added after the project's states, with `view` for characters whose states pick their view. `"switches": { "mouth": "open" }` picks a state's expression (or keys them: `[{"t": 0, "v": "smile"}, {"t": 0.5, "v": "open"}]`).

**Turn sheet:** `python3 draw.py --turn` writes `preview-turn.png`. It shows every view, with the side views also mirrored, at the stage size and at the size the game shows them (one rig unit = one pixel, plus an enlarged copy), open and blinking. Ears, eyes or hands that pop as the character turns show up there before export.

#### The parts layout

```bash
python3 characters/bean/draw.py --parts   # parts/<part>.svg + layout.json, for the Parts layout tab
```

It shows every part over the reference, with menus for each view and each expression:
- **Moving parts:** drag to move, the wheel to scale, Shift+wheel to rotate, `[` `]` to restack, Ctrl/⌘+S to save `parts/layout.json`.
- **Hide** (H) hides the selected part until you press Show hidden, so you can see what it covers (an arm behind the back, an ear behind the head). It isn't saved. Parts are listed in the order they're drawn: a part whose art goes both under and over its children (a head with ears behind it and a nose in front) comes out as `head`, `head-2`, ….
- **Split…** (S) moves the shapes you click into a new part (see *Parts* above).
- **Edit shapes…** moves shapes within the part (drag a shape or the selected ones, arrow keys nudge with Shift ×10, the wheel scales and Shift+wheel rotates about the selection's middle), splits a part into pieces, recolours it, edits its points, or draws new shapes. Thin lines can be picked within a few pixels. A move is written into the path data (arcs become curves), so it builds into the app; this saves the part's SVG and keeps the original as `.orig.svg`.
- **Undo:** Ctrl/⌘+Z undoes. In the layout, Shift+Ctrl/⌘+Z redoes, and undoing a shape Save also writes that part's SVG back as it was. In Edit shapes, Undo takes back pen points one at a time while drawing. Each part keeps its own history for the page session, so after you Save and reopen it, Undo can still step back to the earlier shapes (Save writes them back). If there's nothing left to undo, the editor says so.

- **Isolation mode:** double-click a part (here, or on the Animate tab's stage) to edit it alone, at rest; it's **Edit shapes…** for that part. In **Edit points**, drag points and handles, Alt-click the outline to add a point, Delete removes one, double-click a point (or **Smooth / corner**) to switch it between smooth and corner, and **Close / open path** closes the selected point's path or opens it there. Shapes are the same in every state.
- **The drawing an edit was made on:** edited shapes replace `draw.py`'s for that part, so later changes to its drawing don't show. Morshed keeps a hash of the drawing the part was edited on (`"drawn"` in `edits/parts.json`). When `draw.py` draws the part differently, the build and `morshed check` note it, the layout says so, and isolation mode offers **Keep my edit** or **Revert to drawing** (Undo brings the edit back). From the terminal: `morshed parts <char> edited`, `revert <part>`, `keep <part>`.

Its changes are saved as edits (`edits/parts.json`, `edits/parts/`) and reach the app with the next Build. `parts/` keeps what `draw.py --parts` wrote. To change a part for good, change `draw.py`.

#### Hosting the studio behind a proxy

The studio has no login of its own, and it can run Morshed's steps and write the project's files. To host it, put it behind a reverse proxy that authenticates (GitHub OAuth, say) and serve it under a path:

```bash
morshed editor . --base /admin-morshed --host 127.0.0.1 --port 8791
# or: MORSHED_BASE=/admin-morshed MORSHED_HOST=127.0.0.1 morshed editor .
```

- **`--base /admin-morshed`** (or `MORSHED_BASE`): every page, fetch, iframe and asset is served under the path, and `/admin-morshed` redirects to `/admin-morshed/`. Requests without the prefix are served too, for a proxy that strips it. With no base, the studio is exactly as before.
- **`--host`** (or `MORSHED_HOST`): the interface to listen on. It's 127.0.0.1 by default, so put the proxy on the same machine. Any other address prints a warning.
- **`--trust-proxy`** (or `MORSHED_TRUST_PROXY=1`): take the base from the proxy's `X-Forwarded-Prefix` header. Forwarded headers are ignored without it.
- **`--access-token-env NAME`** (or `MORSHED_ACCESS_TOKEN`): for a studio that's also reachable without the proxy, such as a host's public URL.
  - Every request (pages, assets, the live stream, MCP) must carry `X-Morshed-Access: <the token>`, which the proxy adds. Anything else gets a bare 403.
  - The token must be 16+ characters and is compared in constant time.
  - `/health` stays open for the host's health check, and has nothing in it.
  - MCP's bearer token is a separate check on top.
- `morshed demo` takes the same options.

#### A hosted studio on a Git working copy

A hosted studio usually has no disk that survives (a free-tier instance sleeps, and its files go with it). So it can work on a clone, and save into Git:

```bash
GITHUB_TOKEN=... morshed editor --repo https://github.com/you/project.git --branch main \
  [--draft-branch morshed-studio/main] [--workdir /tmp/studio] --base /admin-morshed
```

- **A project kept as one file** works the same way: saves go into the project file on the draft branch, other people's changes merge into it document by document, and a real clash goes to a rescue branch. The studio's own notes (chat, agent status) stay out of it here, so only real edits make commits.
- **On start** it clones the base branch into temporary storage. If the draft branch exists, it carries on from it.
- **The project's packages:**
  - With a lockfile, it runs `npm ci --include=dev`. Dev dependencies are always installed, even with `NODE_ENV=production` (which hosts like Render set), because projects keep `morshed` in `devDependencies` and `morshed.config.js` requires its presets.
  - npm gets none of the studio's secrets (the GitHub and publish tokens, AI keys). A registry token (`NPM_TOKEN`, `NODE_AUTH_TOKEN`) is kept, for private packages.
  - If the clone still has no Morshed (no lockfile, Morshed not listed, npm failed), the running Morshed is linked in at `node_modules/morshed`, and the log says so.
  - If the project's Morshed is another version than the studio's, the log warns once: the studio's build may not match the project's own.
  - A `morshed.config.js` that doesn't load shows its error at the top of the studio (for example "Morshed isn't installed"), and the studio keeps running.
- **Following the base:** on start and then every minute (`MORSHED_FOLLOW_MS`, default 60 s; 0 turns it off), the draft branch catches up with the base branch, so a merged pull request or any other push to the base shows up in the studio without a restart.
  - A draft with nothing left to merge moves up to the base (fast-forward). One with edits still open gets the base merged in, when that merges cleanly.
  - A conflict, or unsaved work in the working copy, leaves it as it is, and the log says why.
  - Changed drawings are redrawn, and `npm ci` runs again when the lockfile changed. The open page picks the files up through its live updates.
- **Drawn parts:** `parts/` folders are usually git-ignored, so a fresh clone has none and the Parts tab would be empty. Each character with a `draw.py` and no `parts/layout.json` gets `draw.py --parts` on start. The CLI's `morshed parts <character> …` (and MCP's `morshed_parts`) does the same for its character first, so `parts list` works in a fresh worktree.
  - The host needs Python 3 and shapely (`pip install 'shapely>=2'`). `MORSHED_PYTHON` picks the interpreter. A failed draw is logged, and the studio starts anyway.
  - draw.py also rewrites its `rig.json`: files Git tracks that the drawing changed are put back as committed, so a start never turns into a commit.
- **Saving:**
  - Every save is committed and pushed to the **draft branch**, debounced (`MORSHED_SYNC_DEBOUNCE_MS`, default 15 s; at most a minute behind). It's flushed on SIGTERM / SIGINT, so an instance going to sleep loses nothing saved.
  - A pull request from the draft branch to the base opens on the first push, and every push updates it.
  - The base branch is never pushed to.
  - The header shows the branch and its save state, linking to the pull request, and the **Built ✓** window shows the details with **Save now**.
- **The token** (`GITHUB_TOKEN` or `MORSHED_GITHUB_TOKEN`) reaches git as a per-command header through its environment, never in a URL or a config file. It's redacted from anything printed.
- **Verify on GitHub** (in the **Built ✓** window): saves, then runs the project's verify workflow on the draft branch, and shows the result with the failing contact sheets.
  - The workflow is `verify.workflow` in `morshed.config.js`, default `verify.yml`. It should call `morshed-verify.yml` and allow `workflow_dispatch`.
  - Chromium never runs on the studio's server.
- **Publish** (in the **Built ✓** window): an optional hook. With `publish: { url, tokenEnv: 'MORSHED_PUBLISH_TOKEN', channel: 'beta', channels: ['beta', 'stable'] }` in `morshed.config.js` (or `MORSHED_PUBLISH_URL`), the button saves first, then POSTs `{repo, branch, base, commit, pr, channel}` to the URL with `Authorization: Bearer <token>`. Your server builds, signs and publishes; Morshed only calls it.

### Scenarios: characters together on a timeline

A scenario is a sequence, like one in a video editor: several of the project's built characters on one stage, each playing its animations on a timeline, with a camera, captions, sound and markers. Each lives in `scenarios/<name>.json`, with its pictures and sounds in `scenarios/<name>/`.

- **In the studio:** the **Scenarios** tab shows the stage, the characters list, a properties panel and a timeline.
  - Add a character from the list, and drag it on the stage to place it.
  - Double-click its row to start an animation there; the animation plays until that character's next clip.
  - ◆ keys a value (place, size, turn, opacity, front-to-back, or any of the character's variables) at the playhead. Keys ease into the next one: smooth, even, speeds up, slows down, overshoots, drops, or holds.
  - Under **Place and look** are also **Soft** (blur), **Light** (dims or brightens) and **Glow**, a halo of any colour. A character's colour slots are listed under **Colours**: pick an option, or key it and it blends from one to the next.
  - **Appears** and **Leaves** say when an actor is on the stage. Actors in one **Group** fold into one timeline row.
  - A clip has **Starts in**, so walkers needn't be in step, and **Speed**.
  - **Crowds** (+ Crowd, in the scenario's settings) are rows of one character crossing the stage. See [Crowds](#crowds-many-of-one-character).
  - **Effects** are pictures, text and boxes on the stage, added from the scenario's settings (+ Picture, + Text, + Box). Use them for props, a light beam, a speech balloon, a burst, a flash or a fade to black.
    - Each one gets a timeline row and is keyed like a character: place, size, turn and opacity. Its text, colours and corners can be keyed too, and those switch at their keys.
    - **On the screen** keeps it still above everything, which suits a flash or a fade. Otherwise it's in the world and moves with the camera.
  - Clips, keys, markers, captions and sounds can be dragged along the timeline. Space plays; ← → step a frame; M adds a marker; Ctrl/⌘ Z undoes.
- **Export:**
  - **Open player** and **Export page** make one self-contained web page, with the characters, sound and all inlined. Play it full screen to record the screen, or put it on a site. `?t=2.5` opens it at a moment, `?captions=0` hides captions, and `window.show(t)` seeks it from a script.
  - **Export video** draws every frame in Chromium and makes an MP4 with the sound, using ffmpeg. It needs `morshed render --setup` once, plus ffmpeg on the PATH.
- **Replace a character:** pick another character for an actor (its Character box), or drop a character file (`.golzar`) on the actor's row or on it on the stage.
  - **What carries over:** the actor's timing and moves stay. The animations it plays are put on the new character by body part: the same part name, else the same role (an arm on an arm, whatever each calls it). Animations the new character already has stay its own, and anything that doesn't carry over is listed.
  - **Keep both** leaves the actor and adds a copy beside it, played by the new character. The Character box lists the characters that have played the part first, so you can switch back.
  - **Duplicate** makes another actor with the same motion.
- **From a script:** **From a script…** in the Scenarios toolbar takes a written script (scenes, narration or dialogue, who does what) and has the assistant lay the open scenario out from it.
  - **What it makes:** characters placed and walking, an animation clip each time a character's acting changes, captions for the lines, markers at the beats, and a little camera.
  - **What it uses:** only the project's characters and their animations. What the script needs and the project doesn't have (a yawn, a prop) is listed, with what it used instead.
  - **Changing your mind:** it's laid out on the stage and timeline as you watch; Undo takes it back.
  - **Who answers:** the same assistant as the other tabs. Your connected agent costs nothing; a key is one paid request per script.
  - **From the Assistant:** asking it for a scene from a script does the same.
- **Dropping a character file anywhere** in the studio imports it.
- **Command line** (`morshed scenario`):

```bash
morshed scenario new intro --duration 8 --width 1920 --height 1080 --fps 24
morshed scenario actor intro add cat --x 600              # starts in idle; --y is where its feet stand
morshed scenario clip intro cat 2 wave                    # cat plays wave from 2s ("-" removes)
morshed scenario actor intro replace cat mouse            # mouse plays cat's part: same timing, cat's animations put on mouse
morshed scenario actor intro replace cat mouse --keep     # …or keep cat and add mouse beside it
morshed scenario key intro cat x 3 1200 --ease back       # actor x y scale rot opacity z, or an input
morshed scenario key intro camera zoom 4 1.4              # camera x y zoom rot shake
morshed scenario caption intro 2 "Hello" --dur 2
morshed scenario actor intro set cat --glow 0.4 --glow-color "#ffb765" --from 1 --until 6 --group leads
morshed scenario clip intro cat 2 walk --from 0.3 --speed 0.8        # 0.3s into its walk, slower
morshed scenario key intro cat color:fur 3 grey          # colour slots blend between keys
morshed scenario crowd intro add cat --id march --state walk --rows 6
morshed scenario apply intro changes.json                # many changes in one save (- reads them from stdin)
morshed scenario effect intro add burst --picture burst.svg --x 900 --y 400 --width 300
morshed scenario effect intro add fade --box --fill "#000" --screen    # a whole-screen box
morshed scenario key intro fade opacity 7 1                            # effects key like actors
morshed scenario audio intro add voice.mp3 --at 0.5
morshed scenario library add lamp.png boom.mp3             # kept once, for every scenario
morshed scenario effect intro add lamp --picture library:lamp.png
morshed scenario shift intro 3 1.5                        # make room: everything from 3s moves 1.5s later
morshed scenario frame intro 3.2 --out still.png
morshed scenario export intro --html intro.html --mp4 intro.mp4
```

- **Agents:** `morshed_scenario` takes the same arguments. `["frame", name, t]` returns a picture of that moment, and an open studio follows the edits.
- **In your own page:** `js/runtime/scenario.js` is the player, `morshed.scenario(el, spec, { assets })`, with `play`, `pause`, `seek(t)` and `onTime`. Load it after `morshed.js` and the characters' art modules.

### Editing from the command line

Everything the studio edits can also be done from the terminal, by a script, or by an AI agent working in the project.
- **Same code, same files:** the commands go through the code the studio's server uses (`js/lib/ops.js` and friends), so they write the same edit files the same way, and the studio shows a CLI edit at once.
- **`--json`** on the list and show commands prints JSON. `--config <file>` picks another config.
- **Unknown flags are errors:** a flag the command doesn't read stops it before anything changes, with the nearest match (`--like walk` → did you mean `--from`?). The list comes from each command's own code, so it can't fall out of date.
- **Prefer these to hand-editing** `edits/*.json` or behavior files: they validate names, keep references (renames, splits) consistent, and save in the studio's format.

```bash
# Parts (the Parts tab: Layers, layout, Edit shapes, expressions)
morshed parts cat list --view side            # the Layers tree: front first, renames, runs, expressions, layer order
morshed parts cat paths sHead-2               # a part's paths by number: paint and box
morshed parts cat paint sTorso 0 --fill '#c9813f' --stroke none   # one path's look (--width N, --clear); edits/paint.json
morshed parts cat paint sTorso 0 --gradient '#ffcf5a,#c9813f' --angle 180   # a gradient instead (or --round --at 50,40 --size 100)
morshed parts cat palette '#7c7993' '#c9813f'  # one colour for another on every path; --clear undoes
morshed parts cat paints                      # the paint edits (--json: and every path as built)
morshed parts cat split sHead-2 --paths 0 --name brow     # paths, exactly as drawn, into a new child part
morshed parts cat rename brow sBrow           # everywhere: build, edits, presets (edits/names.json)
morshed parts cat move sEyes --dx 4 --dy -2   # layout: also scale --by/--to, rotate --by/--to, mirror
morshed parts cat order sEyes --after sBrow   # restack among siblings: --front, --back, --before, --after
morshed parts cat order armL --after legR     # outside its group: a draw rule (drawn above legR, still moves with the torso)
morshed parts cat parent sTail sTorso         # under another part: moves with it, rest pose and drawing slot kept; --clear undoes
morshed parts cat shapes sHead-2 rotate 0,1 --by 10       # Edit shapes: move --dx --dy, scale --by, rotate --by
morshed parts cat path sTorso 0 --d "M300 300C320 280 360 280 380 300L380 360Z"   # one path's outline (paths --json lists them)
morshed parts cat edited                      # parts with edited shapes; DRAWING CHANGED when draw.py differs since
morshed parts cat revert sTorso               # Revert to drawing (keep sTorso: keep the edit on today's drawing)
morshed parts cat expressions add mouth frown mFrown smFlat

# Animation (the Animate tab)
morshed anim cat states
morshed anim cat show wave                    # keys per part and channel, in frames
morshed anim cat key wave armR --at 30 --rot -150 --ease out    # --at: a frame, 500ms, 0.5s or 0.5t
morshed anim cat unkey wave armR --at 30
morshed anim cat new-state hop --from crouch --frames 40 --loop
morshed anim cat timing wave                  # the timing table: start, duration, from, to, easing per segment
morshed anim cat timing-set wave armR rot 2 --duration 500ms --ease out
morshed anim cat from-clip wave.mp4 --point 410,220 --pivot 380,300          # timing from a reference clip
morshed anim cat from-clip wave.mp4 --point 410,220 --pivot 380,300 --apply --state wave --part armR
morshed anim cat inputs add wag --blend 0,100 --a '{"tail":{"rot":0}}' --b '{"tail":{"rot":30}}'

# Behavior (the Behavior tab): <char> for its own behavior.json, or a project behavior by name or path
morshed behavior pair show                    # nodes, steps (numbered from 1) and edges
morshed behavior pair graph > pair.mmd        # a Mermaid flowchart, for docs and PRs
morshed behavior pair validate                # exit 1 on errors
morshed behavior pair run --events "visit-time@0,shake@4000" --vars helloReady=true,onStage=true --seed 3
morshed behavior pair node add stretch --priority 1 --group stretch
morshed behavior pair step add stretch state cat ex-overhead
morshed behavior pair step add stretch action cat.say text=Ahh --no-wait
morshed behavior pair edge add roam stretch --on done --when "napSpot==false" --weight 2

# The assistants, headless: prints the proposal and a diff; --apply writes it
morshed ask animate cat "make the wave bigger" --yes [--apply]
morshed ask parts cat "make the tail red" --view side --yes
morshed ask behavior pair "add a stretch when idle" --yes

# The studio's From drawing and Previews
morshed draw cat                              # draw.py --parts
morshed previews cat                          # draw.py --preview --turn, then the images' paths
```

- **`behavior run`** runs the runner in simulated time: instantly, and the same every time for a given `--seed`.
  - Actions are stubbed: they're logged, take `--stub-ms` and return `--stub-return`.
  - It prints the trace of nodes, states, actions and events, with times, which makes it good for tests (`--json` for the raw trace).
- **`ask`** is one paid request to your OpenAI or Gemini account, with the keys the studio uses (`.env`, `env:`, `--env`; `--chat-provider` and `--chat-model`). So it stops and asks for `--yes` first. A chat command (`chat:` in the config) needs none. Nothing is written without `--apply`.
- **Timing tables** are the same keys as rows: one per segment between two keys, with its start and duration in 60 fps frames, its from and to values, and its easing. The CLI (`timing`, `timing-set`), MCP (`morshed_anim`) and the Animate tab's **Timing table** read and write them the same way (`js/lib/timing.js`). An edit keeps keys in order: a start or end is clamped between its neighbours.
- **`from-clip`** takes timing from a reference video (it needs `ffmpeg` on the PATH):
  - It follows `--point` through the frames: video pixels as the clip is shown (a phone clip tagged as turned counts turned), percentages (`50%,40%`), or fractions when both are below 1 (`0.5,0.4`). `1,1` is a pixel.
  - It reads local files only, at most 3600 frames (`--from`/`--to` pick a part, `--fps` up to 120, `--width` 32 to 1280).
  - With `--pivot` the signal is the angle about the pivot, in degrees (for `rot`). Without it, the point's x or y movement in video pixels; `--scale` turns those into rig units.
  - The motion is split into moves between rests. Each gets the named easing that fits it best (`linear`, `in`, `out`, `inout`), plus its overshoot and spring (swings and damping) when it has them.
  - `--apply --state S --part P` writes the moves as keys (through the overshoot peak and a spring's swings), starting from the channel's current value unless `--base` says otherwise. It refuses when the tracking looks lost, unless `--force`.
- **`parts hide` / `show`** don't exist. They're the studio's look-behind toggle and aren't saved. To hide a part in the app, animate its opacity (`anim key ... --opacity 0`).

### Checking walks and runs

`morshed gait [char...]` (MCP: `morshed_gait`) measures walks and runs from the pose table and the drawing, with no browser. It reports these problems, each with a fix:
- planted feet that ease, lift or don't match the ground speed;
- views that step different distances;
- both feet in the air during a walk;
- arms swinging with the same-side foot;
- feet that come away from the body, for the pairs a character declares: `gait: { attach: [{ foot: 'footL', to: 'body' }] }` in its options (`max`: the gap allowed in rig units, 0.5 by default; `views`; `at` and `on`: a point on each instead of the drawn shapes);
- a front view that looks to one side;
- front or back feet drawn pointing sideways;
- feet hidden behind the body.

Pass `--info` for the measurements, or `--strict` to exit 1 on a finding.

To check skating, Morshed needs to know how far the character really moves per cycle. The topdown preset's `step` option sets that: the game then advances a walk cycle per `2 × step × scale` px and a run cycle per `2.5 × step × scale` px. Any other character can set the option `gait: { ground: { walk: N } }`.

The topdown walk and run keep the feet planted. `morshed/motion` exports the same building blocks (`foot`, `cycle`, `bob`, `armSwing`) and `lag` for follow-through, which replays a loop a beat later for tails, ears or hair.

### Motion capture onto a character

```bash
morshed mocap list                                                   # the clips that ship with morshed
morshed mocap search drunk walk                                      # those, plus CMU's 2,435 clips
morshed anim cat from-mocap sad-walk --state walk --apply            # a library clip, by name
morshed anim cat from-mocap 91_13 --state walk --cycle --apply       # a CMU clip (downloads once)
morshed anim cat from-mocap walk.bvh --state walk --cycle --apply    # your own file
```

`from-mocap` puts a 3D clip onto one of a character's views, as keys you can then edit: `--view` takes a view or a kind (`side`, `quarter`, `front`), and with none it picks by how the clip was filmed (a clip facing the camera goes to a front-like view, one in profile to a side-like one), among the views the character has. In the studio, **Animate → Motion library** lists every clip in one list (Morshed's own: the full biped preset's states, worked out for the character; the 232 motion capture clips that ship with Morshed; and CMU's catalogue), with category chips (Walks, Runs, Jumps, Dance, Fighting, Sports…), a **Suits** filter that starts on Side (shipped clips' views are measured by `morshed mocap measure`; CMU's are judged from their descriptions, marked ~), the source (100STYLE or CMU; the clips built into Morshed are marked ★ and listed first, the rest download on first use), and loops only: click one (or step through with ↑ ↓) and it plays on the character at once, unsaved; **Keep** saves it as a state (a version is saved first), named after the clip unless you rename it. CMU clips download the first time; it takes your own files too. The view is picked from the motion (`--view auto`): side for motion forward and back (walks, kicks), front for motion sideways (waves, cartwheels, side jumps); Side and Front override it. It also takes **Stick Nodes** files (`.nodemc` movie clips, `.stknds` projects, `.nodes` figures as one pose): it finds the figure's body wherever the figure's main node is (a joint with two legs going down and a spine going up to two arms, plus the head; static drawn nodes are decoration), picks the clip's figure that has one, turns it to face right, and plays it through the same steps. The limb drawn in front is the near one; `--drawn front` reads a figure animated face on; `--clip N` and `--figure N` pick one when a file has several. Walks done in place get their ground from how far the planted foot slides. The decoder is vendored from StykAnimate's MIT Stick Nodes reader (`js/vendor/sticknodes/`); download only figures and clips you have the right to use. A character built from several joined figures (a ragdoll of pieces) is read as one when no single figure has a body. `--view front` puts it on the front view instead, for moves that go sideways (a wave, a cartwheel, jumping jacks): the actor seen face on, its left side on the L parts, and the hips' sideways travel keyed as x. It takes BVH, and reads FBX, glTF and DAE through your own Blender (free; set `BLENDER` if it isn't found), so Mixamo clips work once you've downloaded them.

- **Mapping:** joints map to parts by name (`LeftUpLeg` → `sLegN`, `RightForeArm` → `sForeF`, `Spine` → `sTorso`, `Hips` → `sRig`). Facing right, the actor's left side is the near side; `--facing left` mirrors that. Use `--map '{"sTail":"","sLegN":"LeftUpLeg"}'` to change a part's joint or leave a part alone.
- **Range:** `--cycle` finds one loop of a walk or run, or `--from`/`--to` (in seconds) picks a range. Without either, an opening calibration T-pose (CMU clips have one) is skipped; `--from 0` keeps it.
- **What gets keyed:** each limb's angle, measured against the part's own rest direction (the torso's from the hips to the head), and the hips' bob. Travel is taken out, and the distance the actor covered becomes the state's `ground`, so `morshed gait` can check the feet. Parts with no joint, like a tail or ears, keep their own motion.

**Capture from a person (body and face).** In **Animate → Motion library → Capture…**, record yourself on the webcam (a 3-second count-in, then Record / Stop) or pick a video of a person (scrub it, set a start and an end, and drag a box round the person to track only them, for a shot with other people in it; then Track); it's tracked right in the page by Google's MediaPipe pose and face landmarkers (free, Apache-2.0: the tracker and its two models, about 20 MB, download once from jsDelivr and Google's model storage, and the video never leaves your computer). The take then plays on the character like any clip and **Keep** saves it as a state. The body goes through the same steps as a 3D clip (side or front picked from the motion, `--cycle`, `--from`/`--to`); the face drives the character's expressions over time: each expression option is matched by its name (open, talk, shout → the jaw; smile, happy, laugh → a smile; frown, sad; blink, closed; wide, surprised; angry, mad; squint; o, ooh → puckered lips; flat, neutral, rest → the resting face), and a change must last 3 frames so it doesn't flicker. A take is saved as a `.pose.json` file (33 body points in metres, their places in the picture for travel, and the face's 52 scores per frame), so `morshed anim cat from-mocap take.pose.json --state talk --apply` works on one too; `--no-face` keys only the body. Only what the camera really saw is keyed (MediaPipe guesses the rest, so a point counts when it's inside the picture and marked visible for at least half the take): someone at a desk gives the arms, head and torso, a hand out of the frame leaves the forearm and hand alone, a close-up gives the arms and head without the torso, and a face with no body drives only the expressions. The parts not seen keep their own motion, and the notes say which they were. A person filmed side on gives the best side-view walks.

With **Auto** as the view, a capture goes on the front view when you face the camera and the side view when you're side on to it. The picture gives the across and up of each joint; depth (only a side view uses it) is MediaPipe's estimate. A capture plays once by default (`--loop` makes it loop), so the end of the take isn't bent toward its start.

**From the command line (agents and scripts):**

```bash
morshed capture dance.mp4                                            # -> dance.pose.json next to it
morshed capture talk.mov --from 2 --to 8 --crop 0.3,0,0.4,1 --out talk.pose.json   # a part of it, one person
morshed anim cat from-mocap talk.pose.json --state talk --apply      # onto a character
morshed anim cat from-mocap dance.mp4 --state dance --apply          # or straight from the video (tracked first)
```

**Touches.** Where the person's hand touched their head, face, chest, a hip, a knee or the other shoulder, or the other hand, the character's hand goes to the same spot of its own body: each hand is measured from the person's nearby landmarks in that body part's size (head widths, torso lengths) and put at the same place on the character, at its sizes, with the arm bent to reach it. So a short-armed or big-headed character still gets its hands on its head; copying angles alone would leave them at the chin. It works on every view: a side view uses the picture when the person was filmed from the side, and the tracker's depth when they faced the camera. `--no-reach` copies the angles only.

**Planted feet.** Where the person's foot stood still, the character's stays put: the leg is bent to hold it there, the foot keeps its angle, and the hips come down a little if the leg can't reach. On a side view it moves back with the ground. `--no-plant` turns it off.

**Out of the picture.** An arm or leg that leaves the picture for a moment is bridged to where it comes back; for longer, it hangs at rest until it does, instead of following the tracker's guesses.

**After capturing**, the Capture window plays back what was recorded (the webcam recording or the video, the tracked bones over it), with play, pause, scrubbing and loop, so you can check it before **Use it**. **Trim again** (for a webcam recording too) sets a start and end and a crop box round one person, then tracks just that part.

**Limbs.** Which body part of a person (or a clip's skeleton) moves each part is worked out from the parts' names. **Limbs…** in the Motion library changes it per view: a tail can follow an arm, a part can be set to nothing (it keeps its own motion), left and right can be swapped. Changes are kept for every later capture and clip. From the command line: `morshed anim <char> limbs [--view v]` lists them, `morshed anim <char> limbs <part> <forearm L|head|none|auto> --view v` changes one.

For other bodies: `limbs <top part> "whole arm R"` gives a tail, a wing or an extra leg a whole limb, the parts below it included; `limbs setup four-legs` has the person's arms move the front legs and their legs the hind ones; `limbs setup swap` turns left and right round; `limbs setup head-body` moves only the head and body (a blob); `limbs setup auto` goes back. The studio has the same: **Body** at the top of the window, and **With the parts below** in each part's list.

**Ask the agent…** (with your agent connected) hands the import to it: it previews the motion, renders a few moments to compare with the person, fixes the view, trimming, options and limbs, and puts it in the state, saying what it changed.

**Lip sync.** A captured face also drives a character's dynamic layers (key shapes) smoothly, every frame, by their names: on a mouth, `open`/`ah` follows the jaw, `wide`/`ee` the stretched lips, `oo` the pucker, `oh` the funnel, `m`/`closed` pressed lips and `f`/`v` the lower lip; elsewhere `open`, `smile`, `frown`, `blink`, `wide`, `angry` and `squint` follow the face. Give a mouth a few of those key shapes, act the lines on the webcam or a video, and the mouth moves with your lips (the camera reads lips, not sound). Untick **Body** in Capture (or pass `--no-body` to `from-mocap`) to use only the face, so a lip-sync take leaves the body's motion alone. The assistants know key shapes too: ask the Parts assistant for "a mouth that can lip sync" and it draws the mouth with ah, ee, oo, oh, m and f key shapes; ask the Animate assistant to make it talk and it keys them.

`morshed capture` runs the studio's own tracking code in headless Chrome (set up once with `morshed render --setup`) on frames ffmpeg cuts from the video (`--fps`, default 30; at most 3,600 frames). `--crop x,y,w,h` is the box's left, top, width and height, as fractions of the picture or in pixels; `--no-face` skips the face. The tracker downloads once into `~/.cache/morshed/capture` (or `MORSHED_CAPTURE_CACHE`); after that the page it runs in can't reach the network.

**The library.** Morshed ships with 232 clips (8 MB), each trimmed to a single loop or action. You can apply one by name, and an agent can find one with the `morshed_mocap` MCP tool. They include:
- 193 styled walks and runs from 100STYLE, such as `chicken-walk`, `old-walk`, `robot-run`, `penguin-walk`, `akimbo-walk`, `neutral-run` and `zombie-run`;
- 18 walks from CMU: plain, drunk, too cool, sad, depressed, shy, scared, happy, confident, heavy, careful, zombie, limp, march, sneak and backwards, plus a run;
- 21 CMU actions: jumps, hop, sit, wave, bow, kick, punch, dance, salsa, throw, pick up, drink, stretch, cartwheel, fall and get up.

`morshed mocap search` also covers CMU's whole catalog. A CMU id downloads into `.morshed/mocap/` the first time you use it; those clips are untrimmed, so add `--cycle` or `--from`/`--to`. `--folder <dir>` searches a folder of your own BVH files, such as an unzipped 100STYLE.

The clips come from two sources, and `morshed mocap credits` gives the full credit lines:
- the CMU Graphics Lab Motion Capture Database, which is free for any use as long as the raw data isn't resold;
- 100STYLE by Mason, Starke and Komura, under CC BY 4.0. If you ship a 100STYLE motion, credit it.

`node tools/mocap-pack.js` rebuilds the library from downloaded clips.

Motion capture suits characters with real limbs seen from the side. Check a clip's licence before shipping it: Mixamo's terms allow its clips inside your project, but not passing the files on.

### Rendering frames and verifying the art

`morshed render` and `morshed verify` draw the built art's frames in headless Chromium on a virtual clock, so a state's frame comes out pixel-identical every time.
- **The clock:** frame callbacks and time are stepped one 60 fps frame at a time, and the SVG's CSS animations are paused at the frame's time.
- **The optional Rive export** (`--rive`) is drawn the same way with the Rive web runtime (set up with `morshed render --setup --rive`). A Free-plan file's opening splash is stepped past.
- **Setup:** it needs pieces Morshed doesn't install by default. Run `morshed render --setup` once:
  - it installs `playwright-core` (about 14 MB) and resvg (about 4 MB) into `~/.cache/morshed/render` (or `MORSHED_RENDER_CACHE`), plus the Rive web runtime (about 6 MB) only with `--rive`;
  - it uses an installed Chrome or Edge, and downloads Chromium's headless shell (about 100 MB, Playwright's cache) only when neither is installed, or with `--download-chromium`;
  - nothing else in Morshed uses them.
- **Two renderers:** `--engine chromium | resvg | auto` (or `MORSHED_RENDER_ENGINE`).
  - **Chromium** is the main one: the animated SVG's own CSS animation (and the optional Rive export).
  - **resvg** is a lightweight fallback with no browser. Morshed poses each frame itself from the same keys and easings, with inputs at rest. So it covers the SVG only: there's no CSS animation and no Rive, and reports say so.
  - `auto` (the default) uses Chromium when it can start, else resvg. `--browser chrome | msedge | chromium` (or `MORSHED_RENDER_BROWSER`) picks the browser.
  - A baseline records its renderer, and verify points out when a run uses a different one.

```bash
morshed render --setup                                  # once
morshed render cat --states wave --every 30             # PNGs in morshed-render/cat/wave/f0030.png …
morshed verify cat --save-baseline                      # the current frames become the baseline (morshed-baseline/: commit it)
morshed verify cat                                      # later: the build against the baseline; exit 1 on a mismatch
morshed verify cat --rive                               # SVG against the Rive export, state by state
```

- **Mismatch:** a frame's mismatch is the share of its drawn pixels (not the white page) whose colour differs by more than `--tolerance`. A frame passes at or under `--threshold` (a percentage).
  - Against a baseline (the same renderer), the defaults are tolerance 8 and threshold 0.5%.
  - SVG against Rive, the defaults are tolerance 48 and threshold 20%, since the renderers anti-alias and interpolate differently. Rive cross-fades into a state, so frames inside the blend are skipped.
- **The report:** in `morshed-verify/`:
  - `report.json`: per character, state and frame, with mismatch, pass, and the diff image of a failing frame;
  - `index.html`;
  - `sheets/<char>-<state>.png`: contact sheets of the frames, the baseline or Rive frames, and their diffs, with mismatches in red;
  - `diffs/`.
- **In GitHub Actions:** Morshed ships a reusable workflow, so verify runs headless on GitHub's runners (with their Chrome) instead of on your server:

  ```yaml
  # .github/workflows/verify.yml in your project
  on: [pull_request, workflow_dispatch]
  jobs:
    verify:
      uses: farhadi-erfan/morshed/.github/workflows/morshed-verify.yml@main
      with:
        args: --every 15            # morshed verify's arguments; also: engine, working-directory, ref, fail-on-mismatch
  ```

  It builds the art, verifies, writes a summary table on the run's page, uploads the report as the `morshed-verify` artifact, sets the `pass` output, and fails on a mismatch.
- **Agents:** the loop is change, `morshed build`, `morshed verify`, until it passes. Over MCP, `morshed_verify` returns the report with the failing contact sheets as images, and `morshed_render_frame` returns one frame as an image.

### Driving Morshed from an agent (MCP)

`morshed mcp` is an MCP server (Model Context Protocol), so an agent or harness can work on a project directly.
- **Tools:** `morshed_characters`, `morshed_status` (what `morshed check` sees), `morshed_build`, `morshed_rig`, `morshed_parts`, `morshed_anim`, `morshed_behavior`, `morshed_assets` and `morshed_scenario`.
- **Same code as the CLI:** the editing tools take the CLI's arguments (`{"character": "cat", "args": ["key", "wave", "armR", "--at", "30", "--rot", "-150"]}`) and run its code, so they write the same files the studio and CLI write.
- **An open studio shows the edits as they land:** it watches the project's edit files and reloads, unless the view has unsaved changes. CLI edits show the same way.
- **No paid calls:** the paid assistant calls (`morshed ask`) aren't tools, since the connected agent is the assistant.

```jsonc
// .mcp.json (Claude Code) or your harness's MCP config: stdio, started in the project
{ "mcpServers": { "morshed": { "command": "npx", "args": ["morshed", "mcp", "."] } } }
```

A remote harness can drive a hosted studio over HTTP with a bearer token:

```bash
MORSHED_MCP_TOKEN=... morshed editor . --base /admin-morshed --mcp    # the studio also answers POST /admin-morshed/mcp
MORSHED_MCP_TOKEN=... morshed mcp . --http --port 8792              # or a server of its own: POST /mcp
```

- **The token** comes from `MORSHED_MCP_TOKEN` or `--token-file`, and must be 16+ characters. Requests without it get 401, and the token is never printed.
- **Browser pages can't call it:** a request with an `Origin` header is refused unless `--allow-origin` lists that origin.
- **Transport:** MCP's streamable HTTP, answering with JSON (no server-sent stream).

#### Sending the studio's AI work to your agent

When an agent is connected through `morshed mcp`, the studio sends it the AI work instead of making a paid call with the project's keys. It does that work itself, with Morshed's tools (`morshed_draw` draws a character's parts), in the one conversation: nothing waits for an Apply.
- **Connected** means the agent called any Morshed tool in the last 30 seconds. While it's connected, the header shows a chip with the agent's name and the task it's on.
- **How the agent works a task:** it polls `morshed_agent_tasks`, claims a task (`morshed_agent_claim`), reports progress (`morshed_agent_progress`), then completes it (`morshed_agent_complete`) or gives up (`morshed_agent_fail`).
- **The chat stays open while it works.** What the user types while a coordinator task runs goes to that task. The agent gets it as `userSays` with its next `morshed_agent_progress`, once, and should act on it. Anything it didn't read is noted when it completes, and the studio sends it as the next request. Send a progress note for each step: the studio shows them as a live list.
- **One conversation.** What is said in the studio, in another window and in your agent's own chat is the same conversation: the agent passes on what you tell it there, and a question answered in one place is answered everywhere. A waiting question stays in view even with the Assistant closed. `morshed_agent_chat` reads it.
- **Edits are shown as they're made**, one at a time where they happen. The Assistant panel's Show edits choice: one by one, slowly; one by one; or all at once.
- **The agent can write in the chat at any time** with `morshed_agent_say` (a message, optionally with up to 4 answer buttons). Use it when work started from the studio finishes after the task was answered: work started there always ends with a message there.
  - A `chat` task carries the assistant's prompt and JSON schema, and the agent answers `{"json": {...}}`. The edits themselves it makes with its tools, before it answers.
  - An `images` task asks for `count` images for a prompt, returned as base64 PNGs or written into `input.out`.
- **Between the agent's turns:** a harness only polls while it's taking a turn. In a project set to "My agent", the studio's work always goes to the agent and waits for it (up to 30 minutes), never quietly to the keys. While its session is open but idle, the studio says it's "between turns" and how to wake it (send it any message), with Stop waiting and, if a key is set, a "send it to OpenAI instead (paid)" button for that one message. The agent stays reachable by calling `morshed_agent_wait` in a loop: it answers as soon as there's work and costs nothing while it waits.
- **Waking an agent between turns.** An agent only acts while it takes a turn. Two ways to reach it anyway:
  - *On call:* before its turn ends, the agent starts `morshed agent watch` as a background command. It ends when the studio sends work, and a harness that resumes when a background command ends (Claude Code does) carries on in the same session. The studio says the agent is on call.
  - *Wake it:* when nothing is listening, the waiting note in the Assistant has **Wake Claude Code** (or Codex). After that, what you send while it's between turns starts it again by itself. It starts that agent on this computer, with the person's own account, for the work that waits. It gets Morshed's tools only, and the project's API keys are kept from it, so it can't bill them. It never starts by itself.
- **Fallbacks:** in a project not set to "My agent", with no agent connected, or if it doesn't pick a task up within 30 seconds, the studio uses the project's keys as before (`chat: { agent: false }` in the config, or `MORSHED_CHAT_AGENT=0`, turns the bridge off). Only the studio sends tasks; `morshed ask` never does.
- **What the agent is told:** Morshed's MCP instructions, `morshed_agent_tasks` and every chat task end with the same short brief: the person is in the studio, so talk there (task replies, `morshed_agent_progress`, `morshed_agent_say`), answer in the task's schema so the studio previews it, and list any files changed directly in the answer's `changed` (the coordinator's, Parts' and Animate's answers have it). The studio shows those lines in the chat and reloads the character; Versions undoes them.
- **Where tasks live:** in the project's state database, `.morshed/state.db` (SQLite; Morshed adds `.morshed/` to an existing `.gitignore`). So a stdio `morshed mcp` in another process and the studio share them safely.
- **Morshed's working state** (the agent's tasks and presence, the pause switch, the change log, the coordinator chat and versions) is all in that one file. The project's content (drawings, rigs, parts, edits, behavior, scenarios, the config) stays in plain files for git and for agents. Older projects' `.morshed/` files are moved in the first time.

### Your projects at one address: `morshed home`

```bash
npx morshed home            # http://127.0.0.1:8800/
```

- **The home page:** your projects, recent and pinned, each with its characters. It also has New project, Open (a folder's path) and Find projects (looks a few folders deep and adds what it finds).
- **Opening a project:** opens its studio at `/p/<id>/` on the same address, with a Projects button back home.
  - Each project's studio runs on its own, so keys and state never mix.
  - It uses the project's own Morshed when one is installed there, and this Morshed otherwise.
  - Projects kept as one file (`.barare`) and projects kept in folders both open.
- **The list** is kept on this computer (`~/.config/morshed/projects.db`, or `MORSHED_CONFIG_DIR`). Every studio you open with `morshed editor` is added to it too.
- **From the command line:** `morshed projects` lists it, with `add <dir>`, `find <dir>`, `pin`, `unpin` and `forget <id>`.

### The desktop app: `morshed app`

```bash
npx morshed app --install   # the first time: fetches Electron (about 100 MB) into morshed's desktop/ folder
npx morshed app             # opens the app
npx morshed app art.barare  # opens it on a project (a folder, its project file, or a file inside it)
npx morshed app --package   # makes the app itself, to put in Applications (a .dmg on a Mac, in desktop/dist)
```

- **The same home page in a window,** with the system's Open dialog (a project folder or its `.barare`) and Choose… buttons for folders.
- **Menus:** File › New Project, Open…, Open Recent, Your Projects and New Window; Edit, View and Window as usual; Check for Updates.
- **Each project opens with its own Morshed** when one is installed there, so the app, the project's command line and its agents agree on one version.
  - If the project's Morshed is newer than the app's, the project still opens with its own, and the app offers to update (**Not now** is remembered for that version).
  - A project file saved by a newer Morshed than the app's doesn't open until the app is updated.
- **Updating:** when the app runs from a git checkout of Morshed, Check for Updates pulls and reinstalls it, then opens the app again. Otherwise it says what to install.
- **One app at a time:** opening a project while the app runs (from the command line, or a project file dragged onto its Dock icon) opens it in the running app.
- **The packaged app** (`morshed app --package`) carries its own Morshed, opens `.barare` files double-clicked in Finder, and finds your tools (ffmpeg, Python, your agent) through your shell's PATH.
  - It isn't signed with an Apple developer account (that's paid). On the Mac that made it, it opens as usual; on another one, macOS asks first: System Settings › Privacy & Security › Open Anyway.
  - Windows (an installer) and Linux (an AppImage): make each on its own system. Every change is tested on Windows and macOS, and the app is built and opens a project on all three. They aren't signed: Windows says so the first time (More info, then Run anyway); on Linux, make the file executable first.
  - **Check for Updates** (or **Update the app**) downloads the newest Morshed from GitHub, checks that it starts, and opens the app again where you were. It's kept with your settings (`~/.config/morshed/app-morshed`), not inside the app, so macOS doesn't ask about folders again. The Morshed the app came with is the fallback. Only a change to the app's own shell needs a new package.

### Sharing animations: `.ezati`

```bash
morshed anim stick export walk,wave --out stick.ezati   # or "all"
morshed anim pip import stick.ezati [--state walk] [--as walk2] [--replace] [--scale 0.8]
```

An `.ezati` file holds animations with each part's body role (its forearm, its head), so they go on any character: parts with the same name get the keys, the rest go by body role, and parts the character doesn't have are listed. The character is saved as a version first. In the studio: **Share…** in Animate saves one, and dropping one anywhere (or Import) puts it on the character open now, asking before replacing an animation it has.

### Animations for 3D tools: BVH

```bash
morshed anim stick export walk --bvh stick-walk.bvh [--view side]
```

One animation as BVH, for Blender, game engines and other 3D tools (the reverse of Morshed's BVH import). The view it plays on becomes the skeleton: each part is a joint at its pivot, in rig units with y up and the origin where the feet meet the ground, and a turn in the picture is a turn about z. Body parts get the usual skeleton names (Hips, Spine, Head, LeftArm, LeftForeArm, LeftUpLeg, LeftLeg…), so retargeting finds them; other parts keep their keys. Stretching (sx, sy) and fades can't go into BVH: they're listed. In the studio: **Share…**, for 3D tools.

### Sharing limb choices: `.ayish`

```bash
morshed anim scout limbs export --out scout-limbs.ayish   # the choices saved in "which part of a person moves each part"
morshed anim pip limbs import scout-limbs.ayish [--replace]
```

For a character built the same way in another project: each view's choices go on the view with the same name, else one of the same kind (front, side…), for the parts it has; the rest are listed. In the studio: **Share…** and **Use a file…** in the limbs window, or drop the file anywhere.

### Sharing a behavior: `.modiri`

```bash
morshed behavior cat export --out cat.modiri
morshed behavior pip import cat.modiri [--replace] [--map cat=pip]
```

A behavior made for one character plays as the one it's given to; `--map` renames others. The new one is checked against what the character has, and the old one is saved as a version first. In the studio: **Share…** and **Use a file…** in the Behavior tab's toolbar, or drop the file anywhere.

### Assets: characters, props, backdrops, pictures and sounds

Everything a project can put on a stage is in one list, the studio's **Assets** tab (`morshed assets`, the `morshed_assets` tool). Each asset has a kind, tags, a note, and optionally a character it belongs to, which it's shared with. People and agents search the same list, so look there before making something new.

```bash
morshed assets street --kind prop                   # words are looked for in names, tags and notes
morshed assets add night.png --kind backdrop --tags night,street
morshed assets tag lamp street light                # and untag; set <asset> --note "…" --label "…"
morshed assets prop lamp --from lamp.png --of pip   # a prop from a drawing or pixels (without --from: a plain box)
morshed assets prop coin --from coin.png --as shapes --colors 4   # pixels, drawn again as shapes to edit
morshed scenario hold intro lamp by pip --hand R --at 2 --to 6
```

- **A prop is a character underneath**, with the `morshed/presets/prop` setup: one part, `body`, and two animations, `idle` and `shake`. Add parts, joints and animations as for any character. The project's views aren't asked of it. A rig in a folder called `props` counts as a prop too, and `morshed assets set <char> --kind prop` says so for any other.
- **From a drawing (SVG):** its shapes come in as shapes, to edit and recolour, whatever it's made of: groups, transforms, styles, rectangles and circles, re-used symbols. A piece Morshed has no shape for (a gradient, a filter, text, a mask) stays exactly as drawn, as a picture of its own between the shapes; `--as shapes` makes gradients one flat colour instead, and `--as picture` keeps the whole drawing as one picture.
- **From pixels (PNG, JPG, WebP, GIF):** it stays a picture, and small pixel art keeps its hard edges at any size. `--as shapes --colors 8` draws it again in flat colours, as shapes to edit; pixel art keeps its exact pixels and colours.
- **Both in one part:** `morshed parts <char> picture <part> <file>` puts a drawing or pixels in any part of a prop or a character, and `morshed parts <char> to-shapes <part> [path]` turns a picture that's there into shapes. In the studio's shape editor: **Add a picture…** and **Turn into shapes…**. A picture moves, turns and scales like a shape. (The optional Rive export leaves pictures out.)
- **In a hand:** a held prop follows the hand (or the forearm's end) in whichever view shows, from `--at` to `--to`; `--dx`, `--dy` and `--rot` place it there. Dragging it on the stage moves it in the hand. **Stays upright** (`--hang`) keeps it hanging straight however the hand turns, as a lamp or a bag does.
- **Sharing:** a `.golzar` carries the assets that belong to its character, and a `.hatami` the tags of what it uses. What's said about assets is kept in `scenarios/_library/assets.json`.

### Crowds: many of one character

```bash
morshed scenario crowd intro add cat --id march --state walk --rows 6 --gap 140 --speed 110 \
  --near y=900,scale=1 --far y=420,scale=0.3,opacity=0.3,blur=1
morshed scenario crowd intro set march --exit state=jump,for=1.2,drop=300
morshed scenario crowd intro split march                # each becomes an actor, to change by hand
```

A crowd is one line in the scenario and as many characters as its rows hold. You set the nearest and farthest row (place, size, opacity, softness, light, where a row starts and ends), and the rows between recede evenly, with farther ones closer together and slower.

- **Out of step:** each starts at its own point in the animation, at a slightly different speed. **Unevenness** sets how much and **Shuffle** lays them out another way. The same settings always give the same crowd, in the studio, the page and the video.
- **At the end of a row** they leave, or play another animation while they go on, drop, turn, soften and fade.
- **Looks:** a crowd takes colour options and variables like an actor.
- **On the stage** drag any of them to move the crowd. The player only draws who is on the stage at that moment.

### Pictures and sounds every scenario can use

```
morshed scenario library                            # what there is, and which scenarios use it
morshed scenario library add lamp.png boom.mp3
morshed scenario library share intro sky.png        # one intro has of its own, for all of them
morshed scenario library replace lamp.png lamp2.png # a new version in every scenario using it
morshed scenario library rm boom.mp3                # refused while a scenario uses it
```

The project keeps them once (`scenarios/_library/`). Give `library:<file>` wherever a picture, backdrop or sound is asked for. In the studio, every picture and sound button opens the library: pick one, add one from your computer, replace or remove one, or share one that a single scenario has. The scenario assistant knows them too, and a shared scenario carries the ones it uses.

### Scenarios inside scenarios, and sharing one: `.hatami`

```bash
morshed scenario nest outer add intro --at 5 --from 1 --to 3 --x 600 --scale 0.5   # intro's 1s-3s, from 5s, half size
morshed scenario export outer --hatami outer.hatami [--no-characters]
morshed scenario import outer.hatami [--id new-name]
```

A placed scenario plays its characters, effects, captions and sounds inside the outer one for its stretch (its own camera and backdrop don't), and can hold others. Exports (page and video) include it. A `.hatami` carries the scenario, the ones inside it, their pictures and sounds and, unless `--no-characters`, its characters; on import, taken names get a new one and characters the project already has are used as they are. Saved without its characters, it carries the animations each one plays instead: a project without that character gets a **stand-in** under its key (Morshed's plain starter figure, labelled "… (stand-in)") already playing them, so the scenario plays at once; drop one of your characters on its slot to take over the motion. In the studio: **Scenarios inside** in the scenario's settings and its own timeline row (drag to move), **Share…** in the toolbar, and drop a `.hatami` anywhere.

### Keys and labels: renaming without breaking anything

- **Two names for everything:**
  - The **key** is what files, references and app code use (`setState('walk')`). It never changes when something is renamed.
  - The **label** is what people see and type, and can be any text.
  - This covers characters, parts, animations, expressions and their options, shape keys, scenarios and their actors, behavior nodes, and the project's inputs, actions, events and vars.
- **Renaming sets the label:** `morshed label state pip walk "Easy walk"`, or double-click a name in the studio. Nothing that refers to it changes, so scenarios, behaviors and apps keep working. A rename on one git branch and an edit on another also merge cleanly.
  - `morshed labels [character]` lists every key and its label.
  - Commands and agent tools accept a label wherever they take a key, when only one thing has that label.
  - An empty label (`""`) goes back to the one made from the key ("walkTired" shows as "Walk tired").
- **Changing a key** is rare and on purpose: `morshed rekey state pip wave wave-hello` rewrites every file that uses it (poses, scenarios, behaviors, expressions, part edits, labels).
  - Works for characters, parts, animations, expressions and options made in the studio, scenarios, actors and behavior nodes.
  - A character's key (`morshed rekey character pip hero`, or Rename… in the studio's Project tab) moves its folder, rig, drawing code, `morshed.config.js` line and built file, and rewrites the scenarios, behaviors, project settings and versions that name it. In a project file it's one change in the history, so one undo takes it back.
  - Keys from the project's code (its preset or `morshed.config.js`) can't change: give those a label instead.
  - App code that uses the old key won't follow.
- **One parts document per character:** `edits/parts.json` holds everything about its parts by key: hand edits, drawing order, parts the drawing code calls something else (`names`), labels, joint pivots and paint. Older projects' separate `names.json`, `labels.json`, `pivots.json` and `paint.json` are read as they are and folded in the next time any of it is saved.
- **Agents:** the `morshed_labels` tool (list, label, rekey).
- **Parts follow the drawing code:** when a character's drawing code changes, its parts are drawn again. Parts edited by hand keep their edits, and Reattach to the drawing (in Parts) makes one follow the code again.
  - **When:** saving the code while the studio is open redraws right away, and `morshed build` redraws a character whose code changed. `morshed parts <char> redraw` does it by hand, and `morshed build --no-redraw` skips it.
  - **How Morshed knows:** it keeps a hash of the code it last drew (`parts/.drawn`), so checking out another git branch doesn't fool it.
  - **A part renamed in the code** ("lid" becomes "top") would lose what was set on it, because the old part vanishes and a new one appears in the same place. Morshed notices when anything used the old part (animation, pivot, name, edited shapes, expressions) and asks whether it's the same part. `morshed parts <char> relink lid top` says yes from the command line: the part keeps its key, so its animation, labels and edits carry over.
- **Where labels live:** a character's `edits/labels.json` (parts at the top as before, the rest under `_`), a scenario's title and its actors' `label`, a behavior node's `label`, and `labels` in `morshed.project.json`.
- The plan for stable identity, including parts becoming data linked to the drawing code: [docs/design/keys-and-labels.md](docs/design/keys-and-labels.md).

## Project files (.barare), in progress

A project can be kept as one file, `.barare`, instead of a tree of folders. The design is in `docs/design/project-file.md`. What works today:

```bash
morshed migrate                          # the project's content into <folder>.barare, checked file for file; the folder stays
                                        # (secrets such as .env, private keys and credentials never go in)
morshed barare art.barare info           # what's in it
morshed barare art.barare ls characters/cat
morshed barare art.barare cat characters/cat/edits/poses.json [--rev 2]
morshed barare art.barare history characters/cat/edits/poses.json
morshed barare art.barare unpack ./out   # lay it out as files again
```

- **Secrets stay out:** `.env` files (but not `.env.example`), private keys and credentials are never put into a project file, a shared character or a version. A project kept as one file reads its `.env` from the folder beside it.
- **In an app's folder** (one with its own `src/`, `app/` and so on), only the Morshed content goes into the project file: the settings and the scripts they need, characters, scenarios and behaviors. The app's code stays where it is (`--all` takes everything).
  - Built output still lands where the settings say: each character's `art`, the `runtime`, the behavior module and the build folder.
  - A script in the app's source that the settings use is read from the app, so there's one version of it.
- **History:** every save is an edit you can take back.
  ```bash
  morshed history                 # the edits, newest first, each with an id
  morshed history undo [id]       # take one back (the newest by default); again to redo
  morshed history back <id>       # the whole project as it was just after that edit
  ```
  Undo leaves alone anything that changed again since. Both are edits too, so they can be undone. The studio has the same in its History window, and agents have `morshed_history`.
- **Big edits by hand or by an agent:** the files view lays one character out as plain files to edit with ordinary tools, then checks them and takes them back.
  ```bash
  morshed files open cat          # cat's drawing code, rig, poses, parts… in .morshed/files/cat (or --to a folder)
  morshed files status            # what changed there
  morshed files save              # check, then take the changes back into the project file
  morshed files close [--force]   # drop the folder (--force drops unsaved changes)
  ```
  - **What save checks:** JSON and Python must parse, a changed drawing must run, and the character must still build. The build runs in a throwaway copy, so your built art isn't touched. If anything fails, nothing is saved.
  - **A stale copy is safe:** each file remembers the revision it came from. Edits made since to other fields merge (the folder gets the result); an edit to the same field is refused rather than overwriting newer work.
  - **Leftovers stay out:** backup and editor files (`.bak`, `.orig`, `~`, `.swp`) are never taken in.
  - **For agents:** `morshed_files` does the same.
- **Git:** run `morshed git setup` once in each clone.
  - **Diffs:** `git diff`, `git log -p` and `git show` then print a project file's changed documents as text, and pictures by name, size and hash.
  - **Merges:** a document only one branch changed is taken from that branch, and JSON both changed is merged field by field.
  - **Clashes:** a field both changed (or a picture or script both changed) keeps your version and is listed. Choose with `morshed git take <path> mine|theirs` (`morshed git clashes` lists them), then `git add` the file.
  - **Committing:** setup adds a line to `.gitattributes`; commit it, so other clones know the files. Ignore `.morshed/` and `*.barare-wal`/`*.barare-shm`. Every save folds its log back into the file, so what you commit is complete.
  - **GitHub's web pages** can't run Morshed, so pull requests there still show the file as binary. Read the change with `git diff` locally.
  - **Switching branches** is safe: the working copy's notes live in `.morshed/` on your machine, so the checked-out file always wins.
- **What goes in:** each file keeps its exact bytes. Builds, packages and caches (`morshed-build`, `node_modules`, `.morshed`) stay out.
- **History:** every save is kept, compressed, so history is cheap.
- **Saves can't overwrite each other:** two edits to different fields of a document made at the same time are merged. Edits to the same field are refused with what clashed.
- **Format version:** a file saved by a newer Morshed is refused, with a note to update.
- **Working on it:** in a folder with a project file, every command, the studio (`morshed editor`) and the agent server (`morshed mcp`) work on it.
  - They use a working copy in `.morshed/work` beside the file: Morshed's drawing step, builds and renderer need real files.
  - What changes there is saved back into the project file: after each command, and a moment after each change while the studio or the agent server runs.
  - The studio and the agent server also follow the project file: a change saved into it elsewhere (an undo, a merge, an agent working in its own copy) shows up in the studio within a second, with who made it.
  - Changes made in the project file elsewhere come back into the copy.
  - If a folder has several project files, pick one with `--project <file>`.
- **Versions and the chat** are kept inside the project file too, in their own tables, and go along with it. **Working state** (an agent's tasks and presence, the change log) stays on this computer, in `.morshed/work/.morshed/state.db`, so opening a project changes nothing git sees; the files SQLite keeps beside an open project file are left out of git in the clone.
- **Builds** go to the project's own `morshed-build` (or the config's `out`), as before, and stay out of the project file.
- **Paths to Morshed's own code** (a config's presets, `draw.py`'s python folder) are kept neutral inside the file, so a project doesn't depend on where Morshed is installed.
- **Clashes:** when the same setting changed in the file and in the copy, the file's version wins. Yours is kept beside it as `<file>.mine`, and Morshed says so.
- **Don't edit `.morshed/work` by hand while nothing is running:** it's saved at the next command, but treat it as Morshed's cache.


**The studio follows the work.** When the project is edited from outside the window, by an agent, a `morshed` command or a program saving its files, the studio goes to what's being edited: the character, tab, animation, part or scenario. It stays put while you're using it or have unsaved changes, and says what changed. After the window was hidden, it opens at the latest edit. That covers pictures too: the Generate tab opens as soon as a command or agent starts making one, and shows it when it's ready. Settings, new names, imports, restored versions and undone edits are followed the same way.

**Saves reach every tab.** While a studio is open, any change to a character (a save in Parts, Rig or Animate, a `morshed` command, an agent, a program saving its files) is built right away, and Scenarios, Assets and Behavior's preview take the new art, in every open window. If it can't be built, the studio says why and they keep the last good art. **Build** is still there for everything at once, and for exports.

**Working alongside an agent.** An open studio follows an agent's MCP edits as they happen. It switches to the character, tab, state and part the agent edited, and reloads what changed.

While the agent works:
- the Assistant button shows what it's doing;
- you can look around the tab you're in: scroll, zoom, play. If the studio stays with you while the work goes on elsewhere, **Back to the assistant** appears at the top and takes you there;
- a blue pointer shows where it's working and on what: it moves to the part, joint, animation, picture or actor being edited. If that's in a tab or character you aren't looking at, it points there. `morshed` commands show it too;
- change something, or go to another tab or character, and it pauses (before your change is saved);

The agent pauses when you change something or go to another tab or character; looking around the tab you're in doesn't pause it. Once you've been quiet for 10 seconds the studio says it's about to continue: **Yes** (or no answer for 10 seconds) lets it, **Wait** keeps it paused until you press **Continue**, and **Cancel** stops the work. The same goes for an agent that edits with Morshed's commands: its edit waits for you.

To pause it yourself, press ⏸ on the Assistant button. The agent's edits are refused with "paused" until you press **Continue**, though it can keep reading. After you resume, its next answer lists the files you changed, so it re-reads them and keeps your work. This works through files in `.morshed/`, whether the agent runs `morshed mcp` itself or uses the studio's `/mcp`.
### The Claude Code skill

```bash
morshed skill
```

This copies `skill/morshed/SKILL.md` into `.claude/skills/morshed/`. Claude Code then knows the whole process: asking for a reference turnaround, drawing over it in code with clean joints, the preview checks, building, checking every state in the demo, and wiring the character into an app.

## Repository layout

```
python/morshed/     vec.py (drawing helpers), character.py (Character, Part, Mask, export, previews,
                   editor parts), biped.py (the two-view biped tree), topdown.py (the
                   three-view top-down tree), preview.py
js/lib/            states.js (resolves poses), rive.js (RML + Rive CLI), svg.js (SVG + CSS keyframes),
                   rml.js (markup writer), motion.js (swing, keys, pair, ...), config.js;
                   cli.js with cli/ (one file per command) and serve.js with serve/ (the studio's
                   server: live updates, and its requests by topic)
js/presets/biped/  states, poses, switches and inputs for two-legged characters (basic.js: the everyday states only)
js/runtime/        morshed.js: the browser runtime (SVG and Rive puppets)
js/presets/topdown/  states, poses and the facing input for top-down characters
bin/morshed.js      the command line: init, build, demo, editor, skill
editor/            the studio (served by `morshed editor`): studio.html with studio/ (a script per tab
                   or feature, loaded in order, and its styles), and the parts editor
demo/              the demo page (served by `morshed demo`)
skill/morshed/      the Claude Code skill
templates/         the starter characters `morshed init` writes (draw.py; topdown.py for --topdown)
examples/          the TomStretch cat and mouse, the top-down scout, and a chest prop,
                   which morshed.config.js builds; boredgames-ad, a multi-character
                   animated commercial, is its own project with its own config
test/              npm test (draw the examples' parts once first: npm run parts, which
                   needs Python 3 and shapely)
```

## License

MIT. The example characters are from TomStretch, by the same author.
