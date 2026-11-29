import { useMemo, useState } from 'react'
import { useStore } from '../game/store.js'
import { useWorkshop, BUILTIN, mapCards } from '../game/workshop.js'
import { VILLAGER_SLUGS, POLICE_SLUGS } from '../game/actors.js'
import { lib } from '../game/props.js'
import { Btn, Icon, Ribbon, Round } from './kit.jsx'
import { sfx } from '../game/sfx.js'

const PACKS = {
  dun: 'Dungeon pieces (KayKit)', furn: 'Furniture (KayKit)', k: 'Forest nature (KayKit)', q: 'Forest nature (Quaternius)',
  res: 'Resources (KayKit)', rest: 'Restaurant (KayKit)', rpg: 'RPG tools (KayKit)', off: 'Office set (VNB)',
}
const pretty = (s) => s.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
const ALL_CHARS = [...VILLAGER_SLUGS.map((s) => ({ slug: s, role: 'Villager / thief' })), ...POLICE_SLUGS.map((s) => ({ slug: s, role: 'Police' }))]
const stop = (e) => e.stopPropagation()

// Map Workshop: every map, every character and every object the game uses; duplicate a map or change it.
export function Workshop() {
  const go = useStore((s) => s.go)
  const { maps, upsert, remove, duplicate } = useWorkshop()
  const [editId, setEditId] = useState(null)
  const cards = mapCards(maps)
  const card = cards.find((c) => c.cid === editId)

  return (
    <>
      <div className="tint" />
      <div className="lobby-wrap">
        <div className="lobby notebook ws">
          <div className="title-bar"><Ribbon color="purple"><span>Map Workshop</span></Ribbon></div>
          <div className="inner ws-inner">
            <div className="paper ws-maps">
              <h3 className="col-h"><Icon name="shop" /> Maps</h3>
              {cards.map((c) => {
                const x = c.custom
                const sum = x ? `${x.characters ? x.characters.length : ALL_CHARS.length} characters · ${x.hide.length} hidden · ${Object.values(x.extra).reduce((a, b) => a + b, 0)} added` : 'Original'
                return (
                  <div key={c.cid} className={`ws-map ${editId === c.cid ? 'sel' : ''}`}>
                    <Icon name={c.icon} />
                    <div className="ws-map-t"><b>{c.name}</b><small>{c.desc || ''} {sum}</small></div>
                    <Btn color="yellow" size="small" onClick={() => setEditId(c.cid)}>Edit</Btn>
                    <Btn color="cyan" size="small" onClick={() => { const id = duplicate(c.cid); setEditId(id) }}>Duplicate</Btn>
                    {x && <Round color="pink" icon="close" title={BUILTIN.some((b) => b.id === c.cid) ? 'Back to the original' : 'Delete this map'} onClick={() => { remove(c.cid); if (editId === c.cid) setEditId(null) }} />}
                  </div>
                )
              })}
              <div className="ws-note">Duplicate a map to keep the original untouched, or edit one in place (the ✕ button restores an original). Your maps appear next to the built-in ones when you pick a map for Play Solo or a multiplayer room; online they are sent to everybody in the room.</div>
            </div>
            <div className="paper ws-edit">
              {card ? <Editor key={card.cid} card={card} onSave={upsert} /> : <Catalogue />}
            </div>
          </div>
          <div className="foot"><Btn color="cream" size="small" sound="back" onClick={() => go('title')}>Back</Btn><span /><span /></div>
        </div>
      </div>
    </>
  )
}

// nothing selected yet: a read-only list of everything the game is made of
function Catalogue() {
  const keys = useMemo(() => Object.keys(lib.geos).sort(), [])
  const counts = {}
  for (const k of keys) counts[k.split('/')[0]] = (counts[k.split('/')[0]] || 0) + 1
  return (
    <>
      <h3 className="col-h"><Icon name="mail" /> Everything in the game</h3>
      <div className="ws-note">Pick <b>Edit</b> or <b>Duplicate</b> on a map to choose its characters and objects.</div>
      <h4 className="ws-h">Characters ({ALL_CHARS.length})</h4>
      <div className="ws-chips">{ALL_CHARS.map((c) => <span key={c.slug} className="ws-chip">{pretty(c.slug)}<small>{c.role}</small></span>)}</div>
      <h4 className="ws-h">Objects ({keys.length})</h4>
      <div className="ws-chips">{Object.entries(counts).map(([p, n]) => <span key={p} className="ws-chip">{PACKS[p] || p}<small>{n} models</small></span>)}</div>
    </>
  )
}

function Editor({ card, onSave }) {
  const base = card.custom || { id: card.cid, name: card.name, base: card.base, characters: null, hide: [], extra: {} }
  const [tab, setTab] = useState('chars')
  const [q, setQ] = useState('')
  const [pack, setPack] = useState('')
  const entry = base
  const set = (patch) => onSave({ ...entry, ...patch })
  const builtin = BUILTIN.some((b) => b.id === card.cid)

  const chars = entry.characters
  const has = (slug) => !chars || chars.includes(slug)
  const toggleChar = (slug) => {
    const cur = chars || ALL_CHARS.map((c) => c.slug)
    const next = cur.includes(slug) ? cur.filter((x) => x !== slug) : [...cur, slug]
    set({ characters: next.length === ALL_CHARS.length ? null : next })
  }
  const keys = useMemo(() => Object.keys(lib.geos).sort(), [])
  const shown = useMemo(() => keys.filter((k) => (!pack || k.startsWith(pack + '/')) && (!q || k.toLowerCase().includes(q.toLowerCase()))), [keys, q, pack])
  const hidden = new Set(entry.hide)
  const toggleHide = (k) => set({ hide: hidden.has(k) ? entry.hide.filter((x) => x !== k) : [...entry.hide, k] })
  const setExtra = (k, n) => { const ex = { ...entry.extra }; if (n > 0) ex[k] = Math.min(30, n); else delete ex[k]; set({ extra: ex }) }
  const dungeon = entry.base === 'dungeon'

  return (
    <>
      <div className="ws-title">
        {builtin ? <h3 className="col-h">{card.name}</h3> : <input className="mp-input" value={entry.name} maxLength={28} onChange={(e) => set({ name: e.target.value })} onKeyDown={stop} onKeyUp={stop} />}
        <small>based on {BUILTIN.find((b) => b.id === entry.base)?.name}</small>
      </div>
      <div className="ws-tabs">
        {[['chars', 'Characters'], ['objs', 'Objects']].map(([id, nm]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => { sfx.pop(); setTab(id) }}>{nm}</button>)}
      </div>
      {tab === 'chars' ? (
        <>
          <div className="ws-row"><span>{chars ? chars.length : ALL_CHARS.length} of {ALL_CHARS.length} characters appear on this map</span>
            <Btn color="cream" size="small" onClick={() => set({ characters: null })}>All</Btn>
            <Btn color="cream" size="small" onClick={() => set({ characters: [] })}>None</Btn></div>
          <div className="ws-grid">
            {ALL_CHARS.map((c) => (
              <button key={c.slug} className={`ws-card ${has(c.slug) ? 'on' : ''}`} onClick={() => { sfx.pop(); toggleChar(c.slug) }}>
                <b>{pretty(c.slug)}</b><small>{c.role}</small>{has(c.slug) && <Icon name="tickV2" className="tick" />}
              </button>
            ))}
          </div>
          <div className="ws-note">Villagers, bots and the thieves are drawn from the checked villager skins; the police from the checked police skins. If none of a kind is checked, all of that kind are used.</div>
        </>
      ) : (
        <>
          <div className="ws-row">
            <input className="mp-input" placeholder="Search objects…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={stop} onKeyUp={stop} />
            <select className="ws-select" value={pack} onChange={(e) => setPack(e.target.value)}><option value="">All packs</option>{Object.entries(PACKS).map(([p, n]) => <option key={p} value={p}>{n}</option>)}</select>
          </div>
          <div className="ws-note">{entry.hide.length} hidden · {Object.values(entry.extra).reduce((a, b) => a + b, 0)} added{dungeon ? ' · the dungeon only draws its own dungeon pieces' : ''}. <b>Hide</b> removes every one of that object from the map (and its solid footprint); <b>Add</b> scatters copies around the map.</div>
          <div className="ws-list">
            {shown.slice(0, 160).map((k) => (
              <div key={k} className={`ws-obj ${hidden.has(k) ? 'off' : ''}`}>
                <span className="n">{pretty(k.split('/').slice(1).join('/'))}<small>{PACKS[k.split('/')[0]] || k.split('/')[0]}</small></span>
                <Btn color={hidden.has(k) ? 'pink' : 'cream'} size="small" onClick={() => toggleHide(k)}>{hidden.has(k) ? 'Hidden' : 'Hide'}</Btn>
                <div className="ws-step"><Round color="pink" sym="−" onClick={() => setExtra(k, (entry.extra[k] || 0) - 1)} /><b>{entry.extra[k] || 0}</b><Round color="green" sym="+" disabled={dungeon && !k.startsWith('dun/')} onClick={() => setExtra(k, (entry.extra[k] || 0) + 1)} /></div>
              </div>
            ))}
            {shown.length > 160 && <div className="ws-note">Showing 160 of {shown.length}: search or pick a pack to narrow it down.</div>}
          </div>
        </>
      )}
    </>
  )
}
