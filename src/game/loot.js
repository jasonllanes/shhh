import * as THREE from 'three'
import { mesh } from './village.js'
import { propMesh, hasProp, renderIcons } from './props.js'
import { LOOT_NAMES } from './maps/lootNames.js'

// Everything the thieves can steal is a real object from the KayKit "Map Objects" packs.
//   fit = longest side in metres when displayed (so tiny and huge items all read well)
export const LOOT_DEFS = {
  goldstack: { name: 'Stack of Gold Bars', key: 'res/Gold_Bars_Stack_Medium', fit: 0.75 },
  goldbar: { name: 'Gold Bar', key: 'res/Gold_Bar', fit: 0.6 },
  nuggets: { name: 'Gold Nuggets', key: 'res/Gold_Nuggets', fit: 0.65 },
  silver: { name: 'Silver Ingots', key: 'res/Silver_Bars_Stack_Small', fit: 0.7 },
  copper: { name: 'Copper Ingots', key: 'res/Copper_Bars_Stack_Small', fit: 0.7 },
  silks: { name: 'Bolts of Fine Silk', key: 'res/Textiles_Stack_Large_Colored', fit: 0.8 },
  compass: { name: 'Golden Compass', key: 'rpg/compass_base', fit: 0.55 },
  map: { name: 'Treasure Map', key: 'rpg/map_rolled', fit: 0.7 },
  lantern: { name: 'Brass Lantern', key: 'rpg/lantern', fit: 0.7 },
  journal: { name: 'Old Journal', key: 'rpg/journal_closed', fit: 0.55 },
  magnifier: { name: 'Magnifying Glass', key: 'rpg/magnifying_glass', fit: 0.65 },
  blueprint: { name: 'Secret Blueprint', key: 'rpg/blueprint', fit: 0.7 },
  laptop: { name: 'Company Laptop', key: 'off/Computer_Modern', fit: 0.7 },
  briefcase: { name: 'Locked Briefcase', key: 'off/Briefcase_2', fit: 0.65 },
  espresso: { name: 'Espresso Machine', key: 'off/CoffeeMachine', fit: 0.7 },
  projector: { name: 'Mini Projector', key: 'off/Projector', fit: 0.6 },
  dinner: { name: 'Fancy Dinner', key: 'rest/food_dinner', fit: 0.7 },
  stew: { name: 'Pot of Stew', key: 'rest/food_stew', fit: 0.6 },
  jar: { name: 'Spice Jar', key: 'rest/jar_B_large', fit: 0.55 },
  portrait: { name: 'Family Portrait', key: 'furn/pictureframe_standing_A', fit: 0.6 },
  lamp: { name: 'Table Lamp', key: 'furn/lamp_table', fit: 0.7 },
  books: { name: 'Rare Books', key: 'furn/book_set', fit: 0.6 },
}
export const lootName = (kind) => LOOT_NAMES[kind] || LOOT_DEFS[kind]?.name || 'Treasure'

// kind -> icon image (data URL), filled in once the models are loaded
export const lootIcons = {}
export function makeLootIcons() {
  Object.assign(lootIcons, renderIcons(Object.entries(LOOT_DEFS).map(([id, d]) => [id, d.key, 1])))
}

export function buildLootMesh(kind) {
  const d = LOOT_DEFS[kind]
  const g = d && hasProp(d.key) ? propMesh(d.key, { fit: d.fit }) : null
  if (g) return g
  const f = new THREE.Group()          // fallback: a simple gold ingot
  f.add(mesh(new THREE.BoxGeometry(0.4, 0.2, 0.2), '#ffcf3f', { y: 0.1, mat: { metalness: 0.5, roughness: 0.4 } }))
  return f
}

// A pulsing glow on the floor + a few orbiting sparkles so treasure is easy to find.
export function buildLootMarker() {
  const g = new THREE.Group()
  const ring = mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 20), '#ffe27a', { rx: Math.PI / 2, y: 0.05, mat: { emissive: '#ffcf3f', emissiveIntensity: 1.1, transparent: true, opacity: 0.85 }, cast: false, receive: false })
  g.add(ring)
  const sparks = []
  for (let i = 0; i < 3; i++) {
    const s = mesh(new THREE.OctahedronGeometry(0.06, 0), '#fff3b0', { mat: { emissive: '#ffe27a', emissiveIntensity: 1.2 }, cast: false, receive: false })
    g.add(s); sparks.push(s)
  }
  return { group: g, ring, sparks }
}
