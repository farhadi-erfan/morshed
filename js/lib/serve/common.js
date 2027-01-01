// What the studio's server shares between its files: running jobs, and when a page last saved.
'use strict';
const path = require('path');

const KIT = path.join(__dirname, '..', '..', '..');

const ENV = { files: [] }; // the env files the keys came from

const PAGE = { wrote: 0 }; // when a studio page last saved something

// ---- the studio: characters from morshed.config.js -------------------------
const JOBS = new Map();
const PASS = {}; // a route's answer when it isn't its request

module.exports = { ENV, KIT, PAGE, JOBS, PASS };
