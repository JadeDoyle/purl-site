#!/usr/bin/env node
/**
 * The purl.no staging copy (ruling 936, 2026-12-11): the whole site as it
 * will be after the next push, behind the editor's login at
 * https://editor.hbc3.no/preview/staging/. Run it after every held change:
 *
 *   PURL_DIR=<the Purl checkout> npm run staging
 *
 * What it does, in a scratch folder `.staging/` (ignored):
 * 1. Checks out Purl's `main` (PURL_REF to change it) as a clean detached
 *    worktree, so the copy.json words and What's new cards waiting for the
 *    Purl push are in, and nobody's uncommitted work is.
 * 2. Exports this checkout's HEAD (`git archive`) and builds it there with
 *    `build-site.mjs`; this checkout's files are never touched.
 * 3. Makes it a staging copy: root paths point under /preview/staging/,
 *    every page says noindex and carries a "Staging" banner and badge, the
 *    visit counter is taken out (staging visits are not purl.no visits),
 *    and robots.txt refuses every robot.
 * 4. Uploads it to the editor server (`ssh purl-ota`) and swaps it in.
 *
 * The editor serves it with its own login and an X-Robots-Tag noindex
 * header (tools/catalogue-editor/server.js in Purl, `servePreview`). Take it
 * down by deleting preview/staging on the server.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PURL = process.env.PURL_DIR || join(HERE, '..', 'Purl');
const REF = process.env.PURL_REF || 'main';
const HOST = process.env.STAGING_HOST || 'purl-ota';
const REMOTE = '/srv/purl-editor/repo/tools/catalogue-editor/preview';
const NAME = 'staging';
const BASE = '/preview/' + NAME + '/';
const PUBLIC_URL = 'https://editor.hbc3.no' + BASE;
const WORK = join(HERE, '.staging');
const DRY = process.argv.includes('--no-upload');

/** Folders of the checkout that are not part of the site. */
const SKIP_DIRS = new Set(['node_modules', '.git', '.github', '.staging']);

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...opts });
const out = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...opts }).trim();

function walk(dir, files = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(join(dir, e.name), files);
    } else files.push(join(dir, e.name));
  }
  return files;
}

/** A root path ("/x", not "//x") moved under BASE. */
const under = (v) => (v.startsWith('/') && !v.startsWith('//') ? BASE + v.slice(1) : v);

function stageHtml(html, banner) {
  return html
    // The visit counter's beacon: staging visits are not purl.no visits.
    .replace(/<script>(?:(?!<\/script>)[\s\S])*?api\/public\/visit[\s\S]*?<\/script>\n?/g, '')
    .replace(/\b(href|src|poster|action|data-[a-z-]+)="([^"]*)"/g, (m, a, v) => a + '="' + under(v) + '"')
    .replace(/\bsrcset="([^"]*)"/g, (m, v) => 'srcset="' + v.split(',').map((s) => s.replace(/^(\s*)(\S+)/, (x, w, u) => w + under(u))).join(',') + '"')
    .replace(/url\((['"]?)\/(?!\/)/g, (m, q) => 'url(' + q + BASE)
    .replace(/<head>/i, '<head>\n<meta name="robots" content="noindex, nofollow" />')
    .replace(/<title>/i, '<title>Staging: ')
    .replace(/<body([^>]*)>/i, (m) => m + banner);
}

const stageCss = (css) => css.replace(/url\((['"]?)\/(?!\/)/g, (m, q) => 'url(' + q + BASE);

function main() {
  if (!existsSync(join(PURL, '.git'))) throw new Error('No Purl checkout at ' + PURL + '; set PURL_DIR.');
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(join(WORK, 'site'), { recursive: true });
  const purlWt = join(WORK, 'purl');
  const siteSha = out('git', ['rev-parse', '--short', 'HEAD'], { cwd: HERE });
  const purlSha = out('git', ['-C', PURL, 'rev-parse', '--short=9', REF]);
  const dirty = out('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: HERE });
  if (dirty) console.warn('Note: uncommitted changes in this checkout are not in the copy (it builds HEAD).');
  run('git', ['-C', PURL, 'worktree', 'add', '--detach', purlWt, REF]);
  try {
    run('git', ['archive', '--format=tar', '-o', join(WORK, 'site.tar'), 'HEAD'], { cwd: HERE });
    run('tar', ['-xf', 'site.tar', '-C', 'site'], { cwd: WORK });
    run(process.execPath, ['build-site.mjs'], { cwd: join(WORK, 'site'), env: { ...process.env, PURL_DIR: purlWt } });
  } finally {
    run('git', ['-C', PURL, 'worktree', 'remove', '--force', purlWt]);
  }

  const when = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const note = 'purl-site ' + siteSha + ', Purl ' + REF + ' ' + purlSha + ', built ' + when;
  const banner = '\n<div style="background:#5E4478;color:#fff;font:600 12px/1.5 -apple-system,system-ui,sans-serif;text-align:center;padding:3px 8px">'
    + 'Staging: not the live site, and only for signed-in editors. ' + note + '.</div>\n'
    + '<div aria-hidden="true" style="position:fixed;left:8px;bottom:8px;z-index:9999;pointer-events:none;background:#5E4478;color:#fff;'
    + 'font:700 11px/1 -apple-system,system-ui,sans-serif;padding:5px 9px;border-radius:999px;opacity:.92">Staging</div>\n';

  const src = join(WORK, 'site');
  const dest = join(WORK, 'out');
  let pages = 0;
  for (const f of walk(src)) {
    const rel = relative(src, f);
    const to = join(dest, rel);
    mkdirSync(dirname(to), { recursive: true });
    const ext = extname(f).toLowerCase();
    if (ext === '.html') { writeFileSync(to, stageHtml(readFileSync(f, 'utf8'), banner)); pages++; }
    else if (ext === '.css') writeFileSync(to, stageCss(readFileSync(f, 'utf8')));
    else writeFileSync(to, readFileSync(f));
  }
  writeFileSync(join(dest, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  writeFileSync(join(dest, 'STAGING.txt'), 'The purl.no staging copy (ruling 936). ' + note + '.\n');
  console.log('Staged ' + pages + ' pages: ' + note + '.');
  if (DRY) { console.log('--no-upload: left in ' + dest); return; }

  run('tar', ['-czf', 'out.tgz', '-C', 'out', '.'], { cwd: WORK });
  console.log('Uploading ' + Math.round(statSync(join(WORK, 'out.tgz')).size / 1e6) + ' MB to ' + HOST + '.');
  run('scp', ['-q', '-o', 'BatchMode=yes', 'out.tgz', HOST + ':/tmp/purl-staging.tgz'], { cwd: WORK });
  const P = REMOTE + '/' + NAME;
  run('ssh', ['-o', 'BatchMode=yes', HOST, [
    'set -e', 'mkdir -p ' + REMOTE, 'rm -rf ' + P + '.new ' + P + '.old', 'mkdir ' + P + '.new',
    'tar -xzf /tmp/purl-staging.tgz -C ' + P + '.new', 'rm /tmp/purl-staging.tgz',
    'if [ -d ' + P + ' ]; then mv ' + P + ' ' + P + '.old; fi', 'mv ' + P + '.new ' + P, 'rm -rf ' + P + '.old',
  ].join('; ')]);
  rmSync(WORK, { recursive: true, force: true });
  console.log('Live at ' + PUBLIC_URL + ' (signed in only).');
}

main();
