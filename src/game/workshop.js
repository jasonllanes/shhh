import { create } from 'zustand'
import { clean } from './customMap.js'
import { world } from './world.js'
import { useStore } from './store.js'

export const BUILTIN = [
  { id: 'forest', name: 'Whispering Forest', base: 'forest', icon: 'adventure' },
  { id: 'office', name: 'The Office', base: 'office', icon: 'options' },
  { id: 'dungeon', name: 'Dungeon', base: 'dungeon', icon: 'chestSkull' },
]
const KEY = 'shhh-maps'
// Maps saved before the medieval cast existed may carry a list of modern characters, which would keep the Forest and Dungeon modern.
// Once, those lists are cleared so the map goes back to its own cast (you can still pick any characters afterwards).
const MIGRATED = 'shhh-maps-medieval'
const read = () => {
  try {
    let maps = JSON.parse(localStorage.getItem(KEY) || '[]').map(clean).filter(Boolean)
    if (!localStorage.getItem(MIGRATED)) {
      maps = maps.map((m) => (m.base !== 'office' && m.characters && !m.characters.some((x) => x.startsWith('med_')) ? { ...m, characters: null } : m))
      localStorage.setItem(KEY, JSON.stringify(maps)); localStorage.setItem(MIGRATED, '1')
    }
    return maps
  } catch { return [] }
}
export const newId = () => 'c' + Math.random().toString(36).slice(2, 8)
const r2 = (v) => Math.round(v * 100) / 100
const KEEP = /Wall|Floor|Door|Rug|Ceiling|Pillar|pillar|wall|floor|column|ceiling/        // structure: never picked up by the delete tool

// maps.find(id): a custom map, or the changes saved over a built-in one (id 'forest' | 'office' | 'dungeon')
export const useWorkshop = create((set, get) => ({
  maps: read(),
  editing: null,                 // { cid, tool: 'look' | 'place' | 'delete', sel: objectKey | null } while the map simulation is open
  rev: 0,                        // bumped when the map has to be rebuilt
  save(maps) { try { localStorage.setItem(KEY, JSON.stringify(maps)) } catch { /* private mode */ } set({ maps }) },
  upsert(entry) { const m = get().maps; get().save(m.some((x) => x.id === entry.id) ? m.map((x) => (x.id === entry.id ? entry : x)) : [...m, entry]) },
  remove(id) { get().save(get().maps.filter((x) => x.id !== id)) },
  duplicate(id) {
    const src = get().maps.find((x) => x.id === id) || BUILTIN.find((b) => b.id === id)
    const copy = clean({ ...src, id: newId(), name: `${src.name} copy` })
    get().save([...get().maps, copy])
    return copy.id
  },
  // open the map simulation for a map (a built-in one gets its own saved changes the first time)
  startEdit(cid) {
    const m = get().maps.find((x) => x.id === cid)
    const b = BUILTIN.find((x) => x.id === cid)
    const entry = m || clean({ id: cid, name: b.name, base: b.base })
    if (entry.seed == null) entry.seed = Math.floor(Math.random() * 1e6)
    get().upsert(entry)
    set({ editing: { cid, tool: 'look', sel: null }, rev: get().rev + 1 })
    useStore.getState().go('workshopMap')
  },
  setTool(tool) { set({ editing: { ...get().editing, tool } }) },
  select(sel) { set({ editing: { ...get().editing, sel, tool: sel ? 'place' : get().editing.tool } }) },
  // change the map being edited; `rebuild` reloads the simulation so you see it
  change(fn, rebuild = true) {
    const ed = get().editing; if (!ed) return
    const e = get().maps.find((x) => x.id === ed.cid); if (!e) return
    get().upsert(clean(fn(e)))
    if (rebuild) set({ rev: get().rev + 1 })
  },
  // a click on the map in the simulation (x, z on the ground)
  pick(x, z) {
    const ed = get().editing; if (!ed) return
    if (ed.tool === 'place' && ed.sel) {
      get().change((e) => ({ ...e, put: [...e.put, { k: ed.sel, x: r2(x), z: r2(z), yaw: Math.random() * 6.28 }] }))
    } else if (ed.tool === 'delete') {
      let best = null, bd = 1.8
      const consider = (k, p) => { if (KEEP.test(k) || p.door !== undefined) return; const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = { k, x: p.x, z: p.z } } }
      for (const p of world.pieces || []) consider(p.k, p)
      for (const p of world.dungeon?.pieces || []) consider('dun/' + p.n, p)
      if (!best) return
      get().change((e) => {
        const mine = e.put.findIndex((q) => q.k === best.k && Math.abs(q.x - best.x) < 0.06 && Math.abs(q.z - best.z) < 0.06)
        if (mine >= 0) return { ...e, put: e.put.filter((_, i) => i !== mine) }       // one you placed yourself: just take it back
        return { ...e, del: [...e.del, { k: best.k, x: best.x, z: best.z }] }
      })
    }
  },
}))

// the cards the map pickers show: the three built-in maps (with any changes saved over them) and every custom map
export function mapCards(maps) {
  return [
    ...BUILTIN.map((b) => { const o = maps.find((x) => x.id === b.id); return { ...b, cid: b.id, custom: o || null, desc: o ? 'Customized' : '' } }),
    ...maps.filter((x) => !BUILTIN.some((b) => b.id === x.id)).map((x) => ({ id: x.id, cid: x.id, name: x.name, base: x.base, icon: 'shop', custom: x, desc: `Custom · ${BUILTIN.find((b) => b.id === x.base)?.name}` })),
  ]
}
