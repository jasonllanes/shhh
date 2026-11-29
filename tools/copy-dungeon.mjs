// Copies the KayKit Dungeon pieces the game uses into public/models/dungeon (gltf + bin + shared texture).
import fs from 'node:fs'
import path from 'node:path'

const SRC = 'Assets/Map/KayKit_Dungeon_Pack_1.1_FREE/Assets/gltf'
const OUT = 'public/models/dungeon'
const PIECES = `
floor_tile_large floor_tile_large_rocks floor_dirt_large floor_dirt_large_rocky floor_wood_large floor_wood_large_dark
wall wall_doorway wall_arched wall_archedwindow_open wall_archedwindow_gated wall_window_closed wall_cracked wall_broken wall_gated wall_shelves wall_corner wall_endcap
pillar pillar_decorated column barrier rubble_large rubble_half
torch_mounted torch_lit
banner_red banner_blue banner_green banner_yellow banner_shield_red banner_shield_blue banner_shield_green banner_shield_yellow banner_patternA_red banner_patternB_blue banner_thin_green banner_triple_yellow
barrel_large barrel_large_decorated barrel_small barrel_small_stack keg keg_decorated
box_large box_small box_stacked crates_stacked chest chest_gold
trunk_large_A trunk_large_B trunk_large_C trunk_medium_A trunk_small_A
table_long table_long_decorated_A table_long_tablecloth table_long_tablecloth_decorated_A table_medium table_medium_tablecloth table_medium_decorated_A table_small table_small_decorated_A
chair stool bed_decorated bed_floor shelves shelf_small_candles
bottle_A_brown bottle_A_green bottle_B_brown bottle_C_green candle_lit candle_triple plate_food_A plate_food_B plate_stack
coin_stack_large coin_stack_medium sword_shield sword_shield_gold keyring_hanging key
`.split(/\s+/).filter(Boolean)

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
let n = 0
for (const p of PIECES) {
  for (const ext of ['gltf', 'bin']) {
    const f = path.join(SRC, `${p}.${ext}`)
    if (!fs.existsSync(f)) { console.warn('missing', f); continue }
    fs.copyFileSync(f, path.join(OUT, `${p}.${ext}`)); n++
  }
}
fs.copyFileSync('Assets/Map/KayKit_Dungeon_Pack_1.1_FREE/Assets/textures/dungeon_texture.png', path.join(OUT, 'dungeon_texture.png'))
// bounding boxes so the game can build colliders without loading every mesh first
const boxes = JSON.parse(fs.readFileSync(path.join(process.env.TEMP || '/tmp', 'dungeon_bboxes.json'), 'utf8'))
const used = Object.fromEntries(PIECES.map((p) => [p, boxes[p]]))
fs.writeFileSync(path.join(OUT, 'pieces.json'), JSON.stringify({ pieces: PIECES, boxes: used }))
console.log(`copied ${n} files for ${PIECES.length} pieces`)
