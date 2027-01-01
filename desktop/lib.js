// The desktop app's decisions, kept apart from Electron so they can be tested
// with plain Node: what a path the app is asked to open means, whether a
// project needs a newer morshed than the app's, and the app menu's shape.
'use strict';
const fs = require('fs');
const path = require('path');
const U = require('./update');
const { cmpVersion, versionAt } = U;

// morshed itself: beside this folder when the app runs from morshed's source, or
// inside the packaged app (Contents/Resources/morshed), unless the app has downloaded a newer one.
const OWN = (() => {
  const inside = process.resourcesPath && path.join(process.resourcesPath, 'morshed');
  if (inside && fs.existsSync(path.join(inside, 'bin', 'morshed.js'))) return inside;
  return path.join(__dirname, '..');
})();
const packaged = OWN !== path.join(__dirname, '..');
const KIT = packaged ? U.choose(OWN) : OWN;

// Opened from Finder or the Dock, an app gets only the system's own PATH, so
// ffmpeg, python3, npm or an agent installed with Homebrew or npm wouldn't be
// found. The person's shell knows the full one; null when it can't say.
function shellPath({ env = process.env, platform = process.platform, run = require('child_process').spawnSync } = {}) {
  if (platform === 'win32') return null;
  const sh = env.SHELL || (platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
  const r = run(sh, ['-ilc', 'printf "\\n__PATH__%s__END__" "$PATH"'], { encoding: 'utf8', timeout: 5000, env: { ...env, TERM: 'dumb' }, stdio: ['ignore', 'pipe', 'ignore'] });
  const m = /__PATH__([\s\S]*?)__END__/.exec((r && r.stdout) || '');
  if (!m || !m[1].includes('/')) return null;
  return [...new Set([...m[1].split(':'), ...String(env.PATH || '').split(':')].filter(Boolean))].join(':');
}

// The folder macOS asks about for a path (Documents, Desktop, Downloads), else the path itself.
function askedFor(dir, homeDir = require('os').homedir()) {
  const rel = path.relative(homeDir, dir).split(path.sep);
  return ['Documents', 'Desktop', 'Downloads'].includes(rel[0]) ? path.join(homeDir, rel[0]) : dir;
}

// The first time an app looks into Documents, Desktop or Downloads, macOS asks
// the person, and the read waits for their answer. Asked here off the main
// thread, so the window shows and can say what it's waiting for.
// waiting(folder) is called when a read takes longer than `after` ms.
// -> the folders it may not read.
async function askAccess(dirs, { waiting = () => {}, after = 1200, readdir = fs.promises.readdir } = {}) {
  const refused = [];
  for (const d of [...new Set(dirs.filter(Boolean).map((x) => path.resolve(String(x))))]) {
    const t = setTimeout(() => waiting(d), after);
    try { await readdir(d); }
    catch (e) {
      if (e.code === 'ENOTDIR') { try { await readdir(path.dirname(d)); } catch (e2) { if (/^(EPERM|EACCES)$/.test(e2.code)) refused.push(path.dirname(d)); } }
      else if (/^(EPERM|EACCES)$/.test(e.code)) refused.push(d);
    } finally { clearTimeout(t); }
  }
  return refused;
}

// A folder, a project file or a file inside a project -> the project folder, or null.
function projectDir(p, home) {
  if (!p) return null;
  let d = path.resolve(String(p));
  if (!fs.existsSync(d)) return null;
  if (fs.statSync(d).isFile()) d = path.dirname(d);
  for (let i = 0; i < 6 && d && d !== path.dirname(d); i++, d = path.dirname(d)) if (home.kindOf(d)) return d;
  return null;
}

// What opening a project with this app means for versions:
// {runs: 'project'|'app', app, project?, newer?: true, blocked?: message}.
// A project with its own morshed runs that one (newer: the app is behind it, so
// offer to update). A project without one runs the app's; a project file saved
// by a newer morshed than the app's can't be opened until the app is updated.
function versionCheck(dir, { kit = KIT } = {}) {
  const app = versionAt(kit);
  const own = ['morshed', 'rigkit'].map((n) => path.join(dir, 'node_modules', n)).find((d) => fs.existsSync(path.join(d, 'bin', 'morshed.js')) || fs.existsSync(path.join(d, 'bin', 'rigkit.js')));
  if (own) {
    const project = versionAt(own);
    return { runs: 'project', app, project, ...(cmpVersion(project, app) > 0 ? { newer: true } : {}) };
  }
  const B = require(path.join(kit, 'js', 'lib', 'barare'));
  for (const f of fs.readdirSync(dir).filter((x) => /\.barare$/i.test(x))) {
    let fmt = null;
    try { const DB = require(path.join(kit, 'js', 'lib', 'state')).sqlite(); const db = new DB(path.join(dir, f), { readOnly: true }); const r = db.prepare("SELECT value FROM meta WHERE key = 'format'").get(); db.close(); fmt = r ? Number(JSON.parse(r.value)) : null; } catch (e) { /* not readable here: the studio says why */ }
    if (fmt && fmt > B.FORMAT) return { runs: 'app', app, newer: true, blocked: `${f} was saved by a newer Morshed (project format ${fmt}; this one reads up to ${B.FORMAT}). Update the app to open it.` };
  }
  return { runs: 'app', app };
}

// How the app updates itself: the installed app downloads the newest morshed (update.js); a git checkout pulls and reinstalls; otherwise the command to run.
function updatePlan(kit = KIT, { installed = packaged && kit === KIT } = {}) {
  if (installed) return { how: 'download' };
  if (fs.existsSync(path.join(kit, '.git'))) return { how: 'git', steps: [['git', ['pull', '--ff-only']], ['npm', ['install', '--no-audit', '--no-fund']]], cwd: kit };
  return { how: 'manual', text: 'Install the newest Morshed (npm install -g github:farhadi-erfan/morshed), then open the app again.' };
}

// The app menu: plain data, turned into Electron's menu in main.js. Actions are names.
function menuTemplate({ mac, recent = [] }) {
  const file = { label: 'File', submenu: [
    { label: 'New Project\u2026', accelerator: 'CmdOrCtrl+N', action: 'new' },
    { label: 'Open\u2026', accelerator: 'CmdOrCtrl+O', action: 'open' },
    { label: 'Open Recent', submenu: recent.length ? recent.slice(0, 10).map((p) => ({ label: p.name || path.basename(p.path), action: 'recent', id: p.id })) : [{ label: 'No projects yet', enabled: false }] },
    { type: 'separator' },
    { label: 'Your Projects', accelerator: 'CmdOrCtrl+Shift+H', action: 'home' },
    { label: 'New Window', accelerator: 'CmdOrCtrl+Shift+N', action: 'window' },
    { type: 'separator' },
    { role: mac ? 'close' : 'quit' },
  ] };
  return [
    ...(mac ? [{ label: 'Morshed', submenu: [{ role: 'about' }, { label: 'Check for Updates\u2026', action: 'update' }, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    file,
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [...(mac ? [] : [{ label: 'Check for Updates\u2026', action: 'update' }]), { label: 'Morshed on GitHub', action: 'docs' }] },
  ];
}

versionCheck.appVersion = () => versionAt(KIT);

module.exports = { askedFor, askAccess, KIT, OWN, packaged, shellPath, projectDir, cmpVersion, versionCheck, updatePlan, menuTemplate };
