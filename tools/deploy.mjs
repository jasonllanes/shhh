// Publishes dist/ to the gh-pages branch (GitHub Pages). Replaces `gh-pages -d dist`, whose `git rm` of every old file overflows the
// Windows command-line limit (spawn ENAMETOOLONG) once the site has a few hundred files.
//   npm run deploy            build, then push dist/ to gh-pages
//   node tools/deploy.mjs --dry   do everything except the push (to check it works)
// It never touches your working tree: it clones gh-pages into a temp folder, swaps the files, commits and pushes from there.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dry = process.argv.includes('--dry')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
if (!fs.existsSync(path.join(dist, 'index.html'))) { console.error('dist/ is missing: run `vite build` first.'); process.exit(1) }

// Online rooms need the Supabase settings baked into the build (from .env). A build made without them silently falls back to the
// browser-only "local" rooms, whose invite links (?mp=local) show "no room" to anybody else. So refuse to publish such a build.
const assetsDir = path.join(dist, 'assets')
const hasSupabase = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js')).some((f) => /[a-z0-9]+\.supabase\.co/.test(fs.readFileSync(path.join(assetsDir, f), 'utf8')))
if (!hasSupabase && !process.argv.includes('--allow-local')) {
  console.error('This build has no Supabase settings (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing from .env), so online rooms would only work inside one browser.
Put .env next to package.json and run `npm run deploy` again (or pass --allow-local to publish anyway).')
  process.exit(1)
}

const git = (args, cwd) => execFileSync('git', args, { cwd, stdio: 'inherit' })
const out = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
const remote = out(['remote', 'get-url', 'origin'], root)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shhh-pages-'))
try {
  let fresh = false
  try { git(['clone', '--branch', 'gh-pages', '--single-branch', '--depth', '1', remote, tmp]) } catch { fresh = true }
  if (fresh) { git(['init', '-b', 'gh-pages'], tmp); git(['remote', 'add', 'origin', remote], tmp) }
  for (const n of fs.readdirSync(tmp)) if (n !== '.git') fs.rmSync(path.join(tmp, n), { recursive: true, force: true })       // clear the old site
  fs.cpSync(dist, tmp, { recursive: true })
  git(['add', '-A'], tmp)
  if (!out(['status', '--porcelain'], tmp)) { console.log('Nothing changed: the site is already up to date.'); process.exit(0) }
  const name = out(['config', 'user.name'], root), email = out(['config', 'user.email'], root)
  git(['-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '-q', '-m', 'Deploy Shhh'], tmp)
  if (dry) console.log(`Dry run: committed ${out(['rev-parse', '--short', 'HEAD'], tmp)} in ${tmp} (${out(['rev-list', '--count', 'HEAD'], tmp)} commit(s) deep); not pushed.`)
  else { git(['push', 'origin', 'HEAD:gh-pages'], tmp); console.log('Published to gh-pages.') }
} finally {
  if (!dry) fs.rmSync(tmp, { recursive: true, force: true })
}
