// The prop preset: a thing, not a figure (a lamp, a box, a sign). One part,
// "body", standing on its base; two states to start with, idle and shake. A
// prop is a character underneath, so more parts, states and expressions are
// added to it the same way.
//
//   { rig: 'characters/lamp/lamp.rig.json', ...require('morshed/presets/prop') }
'use strict';
const { swing } = require('../../lib/motion');

module.exports = {
  prop: true, // listed as a prop (js/lib/assets.js); no views asked of it
  states: { idle: {}, shake: {} },
  poses: () => ({
    idle: { frames: 60, loop: true, parts: {} },
    shake: { frames: 24, loop: true, parts: { body: { rot: swing(3, -4, 4, 0, 'linear') } } },
  }),
  switches: {},
  inputs: {},
  anchor: 'bottom',
  margin: { x: 10, top: 10, bottom: 4 },
};
