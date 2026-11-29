import { create } from 'zustand'
import { clean } from './customMap.js'

export const BUILTIN = [
  { id: 'forest', name: 'Whispering Forest', base: 'forest', icon: 'adventure' },
  { id: 'office', name: 'The Office', base: 'office', icon: 'options' },
  { id: 'dungeon', name: 'Dungeon', base: 'dungeon', icon: 'chestSkull' },
]
const KEY = 'shhh-maps'
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]').map(clean).filter(Boolean) } catch { return [] } }
export const newId = () => 'c' + Math.random().toString(36).slice(2, 8)

// maps.find(id): a custom map, or the changes saved over a built-in one (id 'forest' | 'office' | 'dungeon')
export const useWorkshop = create((set, get) => ({
  maps: read(),
  save(maps) { try { localStorage.setItem(KEY, JSON.stringify(maps)) } catch { /* private mode */ } set({ maps }) },
  upsert(entry) { const m = get().maps; get().save(m.some((x) => x.id === entry.id) ? m.map((x) => (x.id === entry.id ? entry : x)) : [...m, entry]) },
  remove(id) { get().save(get().maps.filter((x) => x.id !== id)) },
  duplicate(id) {
    const src = get().maps.find((x) => x.id === id) || BUILTIN.find((b) => b.id === id)
    const copy = clean({ ...(src.base ? src : {}), characters: src.characters ?? null, hide: src.hide || [], extra: src.extra || {}, base: src.base, id: newId(), name: `${src.name} copy` })
    get().save([...get().maps, copy])
    return copy.id
  },
}))

// the cards the map pickers show: the three built-in maps (with any changes saved over them) and every custom map
export function mapCards(maps) {
  return [
    ...BUILTIN.map((b) => { const o = maps.find((x) => x.id === b.id); return { ...b, cid: b.id, custom: o || null, desc: o ? 'Customized' : '' } }),
    ...maps.filter((x) => !BUILTIN.some((b) => b.id === x.id)).map((x) => ({ id: x.id, cid: x.id, name: x.name, base: x.base, icon: 'shop', custom: x, desc: `Custom · ${BUILTIN.find((b) => b.id === x.base)?.name}` })),
  ]
}
