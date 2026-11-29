// Copies the parts of the Vector UI pack the game uses into public/ui (flat, web-safe names).
import fs from 'node:fs'
import path from 'node:path'

const SRC = 'Assets/UI/Vector_UI_Pack_dobo_ui'
const OUT = 'public/ui'
const folders = ['Buttons', 'Cards', 'Containers', 'Effects', 'Headers', 'Labels', 'Modals', 'Panels', 'ProgressBars', 'Item Slots', 'Arrows', 'Icons/256px']

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
let n = 0
for (const f of folders) {
  for (const file of fs.readdirSync(path.join(SRC, f))) {
    if (!file.endsWith('.png')) continue
    const clean = file
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // pìnk -> pink
      .replace(/[^A-Za-z0-9_.!-]/g, '')                   // yellowç -> yellow
      .replace(/^-Group-!/, 'group_alert')
      .replace('_icon_256px', '')
    fs.copyFileSync(path.join(SRC, f, file), path.join(OUT, clean))
    n++
  }
}
console.log(`copied ${n} UI images -> ${OUT}`)
