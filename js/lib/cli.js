// The studio's editing features on the command line: morshed parts / anim /
// behavior / ask / draw / previews. Every edit goes through the same code the
// studio's server uses (ops.js, partedits.js, names.js, edits.js, behavior.js),
// so a CLI edit and a studio edit write the same files, the same way.
// Each command is a file in cli/.
'use strict';
const { ezatiPack, ezatiApply, carryState, rolesOf } = require('./cli/anim-files');
const { mocapCmd } = require('./cli/mocap');
const { parseArgs, checkFlags, knownFlags } = require('./cli/common');
const { partsCmd } = require('./cli/parts');
const { animCmd } = require('./cli/anim');
const { rigCmd } = require('./cli/rig');
const { behaviorCmd, runBehavior, mermaid } = require('./cli/behavior');
const { askCmd, drawCmd, diff } = require('./cli/ask');
const { tOf } = require('./cli/anim-table');

module.exports = { ezatiPack, ezatiApply, carryState, rolesOf, mocapCmd, parseArgs, checkFlags, knownFlags, partsCmd, animCmd, rigCmd, behaviorCmd, askCmd, drawCmd, runBehavior, mermaid, diff, tOf };
