// Copies the KayKit glTF props the game uses (Forest Nature Pack + the four "Map Objects" packs) into public/models/props/<pack>/
// Each pack shares one texture, which is copied next to the glTFs. Also writes a manifest the game loads at start-up.
import fs from 'node:fs'
import path from 'node:path'

const OBJ = 'Assets/Map/Map Objects'
const PACKS = {
  dun: {
    dir: 'Assets/Map/KayKit_Dungeon_Pack_1.1_FREE/Assets/gltf',
    names: ['wall', 'wall_doorway', 'wall_doorway_sides', 'wall_window_closed', 'wall_archedwindow_open', 'wall_arched', 'wall_gated', 'wall_cracked', 'wall_corner', 'wall_half', 'pillar', 'column', 'barrier', 'ceiling_tile',
      'floor_tile_large', 'floor_tile_large_rocks', 'floor_wood_large', 'floor_wood_large_dark', 'floor_dirt_large', 'floor_dirt_large_rocky', 'torch_mounted', 'bed_floor', 'bed_decorated', 'barrel_large', 'barrel_small', 'stool', 'rubble_half',
      'banner_red', 'banner_blue', 'banner_green', 'banner_yellow', 'banner_shield_red', 'banner_shield_blue', 'banner_shield_green', 'banner_shield_yellow'],
  },
  k: { dir: 'Assets/Map/Forest/KayKit_Forest_Nature_Pack_1.0_FREE/Assets/gltf', pick: (n) => /^(Tree_[1-4]_[A-E]|Tree_Bare_[12]_[A-C]|Bush_[1-4]_[A-C]|Rock_[1-3]_[A-F]|Grass_[12]_[A-D])_Color1$/.test(n) },
  res: {
    dir: `${OBJ}/KayKit_ResourceBits_1.0_FREE/Assets/gltf`,
    names: ['Gold_Bar', 'Gold_Bars', 'Gold_Bars_Stack_Small', 'Gold_Bars_Stack_Medium', 'Gold_Bars_Stack_Large', 'Gold_Nuggets', 'Gold_Nugget_Large', 'Silver_Bar', 'Silver_Bars_Stack_Small', 'Silver_Bars_Stack_Medium', 'Copper_Bars_Stack_Small', 'Copper_Bars_Stack_Medium',
      'Textiles_Stack_Large_Colored', 'Textiles_Stack_Small', 'Wood_Log_A', 'Wood_Log_B', 'Wood_Log_Stack', 'Wood_Planks_Stack_Large', 'Wood_Planks_Stack_Medium', 'Wood_Plank_A', 'Pallet_Wood', 'Fuel_A_Barrel', 'Fuel_B_Barrel', 'Fuel_C_Barrel', 'Fuel_A_Barrels', 'Stone_Bricks_Stack_Medium', 'Stone_Bricks_Stack_Small', 'Stone_Chunks_Large', 'Parts_Pile_Medium'],
  },
  rpg: {
    dir: `${OBJ}/KayKit_RPGToolsBits_1.0_FREE/Assets/gltf`,
    names: ['compass_base', 'map_rolled', 'map', 'lantern', 'journal_closed', 'journal_open', 'magnifying_glass', 'blueprint', 'anvil', 'grindstone', 'axe', 'pickaxe', 'shovel', 'hammer', 'bucket_metal', 'rope_bundle_A', 'saw', 'torch', 'mallet', 'tongs'],
  },
  rest: {
    dir: `${OBJ}/KayKit_Restaurant_Bits_1.0_FREE/Assets/gltf`,
    names: ['food_dinner', 'food_stew', 'food_burger', 'jar_B_large', 'jar_A_large', 'jar_C_large', 'crate', 'crate_carrots', 'crate_potatoes', 'crate_tomatoes', 'crate_onions', 'crate_lettuce', 'crate_buns', 'bowl', 'cuttingboard'],
  },
  furn: {
    dir: `${OBJ}/KayKit_Furniture_Bits_1.0_FREE/Assets/gltf`,
    names: ['pictureframe_standing_A', 'pictureframe_standing_B', 'lamp_table', 'lamp_standing', 'book_set', 'table_medium_long', 'table_medium', 'chair_stool_wood', 'chair_A_wood', 'chair_B_wood', 'armchair', 'rug_rectangle_stripes_A', 'couch', 'couch_pillows', 'chair_stool', 'table_small', 'table_low', 'shelf_B_large'],
  },
}

const OUT = 'public/models/props'
fs.rmSync(OUT, { recursive: true, force: true })
const manifest = {}
let total = 0
for (const [id, p] of Object.entries(PACKS)) {
  const out = path.join(OUT, id)
  fs.mkdirSync(out, { recursive: true })
  const names = p.names || fs.readdirSync(p.dir).filter((f) => f.endsWith('.gltf')).map((f) => f.replace('.gltf', '')).filter(p.pick)
  const copied = []
  const textures = new Set()
  for (const n of names) {
    const g = path.join(p.dir, `${n}.gltf`)
    if (!fs.existsSync(g)) { console.warn('missing', id, n); continue }
    fs.copyFileSync(g, path.join(out, `${n}.gltf`)); fs.copyFileSync(path.join(p.dir, `${n}.bin`), path.join(out, `${n}.bin`))
    for (const m of fs.readFileSync(g, 'utf8').matchAll(/"uri"\s*:\s*"([^"]+\.png)"/g)) textures.add(m[1])
    copied.push(n); total++
  }
  for (const t of textures) fs.copyFileSync(path.join(p.dir, t), path.join(out, t))
  manifest[id] = copied
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest))
console.log(`copied ${total} props`, Object.fromEntries(Object.entries(manifest).map(([k, v]) => [k, v.length])))
