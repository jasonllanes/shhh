import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../game/store.js'
import { useWorkshop, BUILTIN, mapCards } from '../game/workshop.js'
import { VILLAGER_SLUGS, POLICE_SLUGS, MEDIEVAL_VILLAGERS, MEDIEVAL_POLICE, defaultCast } from '../game/actors.js'
import { lib } from '../game/props.js'
import { objectThumb, faceThumb } from '../game/thumbs.js'
import { Btn, Icon, Ribbon, Round } from './kit.jsx'
import { sfx } from '../game/sfx.js'

const PACKS = {
  dun: 'Dungeon pieces (KayKit)', furn: 'Furniture (KayKit)', k: 'Forest nature (KayKit)', q: 'Forest nature (Quaternius)',
  res: 'Resources (KayKit)', rest: 'Restaurant (KayKit)', rpg: 'RPG tools (KayKit)', off: 'Office set (VNB)',
}
const pretty = (s) => s.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
const ALL_CHARS = [
  ...VILLAGER_SLUGS.map((s) => ({ slug: s, role: 'Modern villager / thief' })), ...POLICE_SLUGS.map((s) => ({ slug: s, role: 'Modern police' })),
  ...MEDIEVAL_VILLAGERS.map((s) => ({ slug: s, role: 'Medieval villager / thief' })), ...MEDIEVAL_POLICE.map((s) => ({ slug: s, role: 'Medieval police' })),
]
const stop = (e) => e.stopPropagation()

// a picture that appears once its turn in the render queue comes
function Pic({ id, make, className = '' }) {
  const [src, setSrc] = useState(null)
  useEffect(() => { let on = true; make(id).then((u) => on && setSrc(u)); return () => { on = false } }, [id, make])
  return src ? <img className={`ws-pic ${className}`} src={src} alt="" draggable={false} /> : <span className={`ws-pic ws-pic-wait ${className}`} />
}
const Face = ({ slug }) => <Pic id={slug} make={faceThumb} className="face" />
const Obj = ({ k }) => <Pic id={k} make={objectThumb} />

// ---------------------------------------------------------------- the list of maps
export function Workshop() {
  const go = useStore((s) => s.go)
  const { maps, remove, duplicate, startEdit } = useWorkshop()
  const cards = mapCards(maps)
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
                const sum = x ? `${x.characters ? x.characters.length : 'default'} characters · ${x.hide.length} hidden · ${x.put.length} placed · ${x.del.length} removed` : 'Original'
                return (
                  <div key={c.cid} className="ws-map">
                    <Icon name={c.icon} />
                    <div className="ws-map-t"><b>{c.name}</b><small>{c.desc || ''} {sum}</small></div>
                    <Btn color="yellow" size="small" onClick={() => startEdit(c.cid)}>Edit</Btn>
                    <Btn color="cyan" size="small" onClick={() => { const id = duplicate(c.cid); startEdit(id) }}>Duplicate</Btn>
                    {x && <Round color="pink" icon="close" title={BUILTIN.some((b) => b.id === c.cid) ? 'Back to the original' : 'Delete this map'} onClick={() => remove(c.cid)} />}
                  </div>
                )
              })}
              <div className="ws-note"><b>Edit</b> opens the map as a live simulation: fly around, pick which characters and objects it uses, place and remove objects. <b>Duplicate</b> keeps the original untouched. The ✕ button restores an original. Your maps appear next to the built-in ones in Play Solo and in multiplayer rooms (online they are sent with the room).</div>
            </div>
            <div className="paper ws-edit"><Catalogue /></div>
          </div>
          <div className="foot"><Btn color="cream" size="small" sound="back" onClick={() => go('title')}>Back</Btn><span /><span /></div>
        </div>
      </div>
    </>
  )
}

// everything the game is made of
function Catalogue() {
  const keys = useMemo(() => Object.keys(lib.geos).sort(), [])
  const counts = {}
  for (const k of keys) counts[k.split('/')[0]] = (counts[k.split('/')[0]] || 0) + 1
  return (
    <>
      <h3 className="col-h"><Icon name="mail" /> Everything in the game</h3>
      <h4 className="ws-h">Characters ({ALL_CHARS.length})</h4>
      <div className="ws-faces">{ALL_CHARS.map((c) => <div key={c.slug} className="ws-face"><Face slug={c.slug} /><b>{pretty(c.slug)}</b><small>{c.role}</small></div>)}</div>
      <h4 className="ws-h">Objects ({keys.length} models)</h4>
      <div className="ws-chips">{Object.entries(counts).map(([p, n]) => <span key={p} className="ws-chip">{PACKS[p] || p}<small>{n} models</small></span>)}</div>
      <div className="ws-note">Open a map with <b>Edit</b> to see every object with its picture.</div>
    </>
  )
}

// ---------------------------------------------------- the map simulation's side panel
export function WorkshopEditor() {
  const go = useStore((s) => s.go)
  const { maps, editing, setTool, select, change } = useWorkshop()
  const [tab, setTab] = useState('objs')
  const [q, setQ] = useState('')
  const [pack, setPack] = useState('')
  const entry = editing && maps.find((m) => m.id === editing.cid)
  const keys = useMemo(() => Object.keys(lib.geos).sort(), [])
  const shown = useMemo(() => keys.filter((k) => (!pack || k.startsWith(pack + '/')) && (!q || k.toLowerCase().includes(q.toLowerCase()))), [keys, q, pack])
  if (!entry) return null
  const builtin = BUILTIN.some((b) => b.id === entry.id)
  const chars = entry.characters
  const dflt = (() => { const c = defaultCast(entry.base); return [...c.civ, ...c.pol] })()       // who lives on this map unless you choose otherwise
  const has = (slug) => (chars || dflt).includes(slug)
  const toggleChar = (slug) => {
    const cur = chars || dflt
    const next = cur.includes(slug) ? cur.filter((x) => x !== slug) : [...cur, slug]
    change((e) => ({ ...e, characters: next }), true)
  }
  const sel = editing.sel
  const hidden = new Set(entry.hide)
  const dungeon = entry.base === 'dungeon'

  return (
    <div className="ws-ui">
      <div className="ws-top paper tan">
        {builtin ? <b>{BUILTIN.find((b) => b.id === entry.id).name}</b> : <input className="mp-input" value={entry.name} maxLength={28} onChange={(e) => change((m) => ({ ...m, name: e.target.value }), false)} onKeyDown={stop} onKeyUp={stop} />}
        <small>Fly: <kbd>WASD</kbd> · <kbd>Space</kbd>/<kbd>C</kbd> up/down · <kbd>Shift</kbd> fast · right-drag to look · wheel to glide</small>
      </div>
      <div className="ws-panel paper">
        <div className="ws-tools">
          {[['look', '🖐 Look'], ['place', '＋ Place'], ['delete', '🗑 Remove']].map(([id, nm]) => <button key={id} className={editing.tool === id ? 'on' : ''} onClick={() => { sfx.pop(); setTool(id) }}>{nm}</button>)}
        </div>
        <div className="ws-hint">
          {editing.tool === 'place' ? (sel ? <>Click the map to place <b>{pretty(sel.split('/').slice(1).join('/'))}</b>.</> : 'Pick an object below, then click the map.') : editing.tool === 'delete' ? 'Click an object on the map to remove it (walls and floors stay).' : 'Choose a tool: place an object or remove one.'}
          {dungeon && ' (The dungeon only draws dungeon pieces.)'}
        </div>
        <div className="ws-tabs">
          {[['objs', 'Objects'], ['chars', 'Characters']].map(([id, nm]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => { sfx.pop(); setTab(id) }}>{nm}</button>)}
        </div>
        {tab === 'chars' ? (
          <>
            <div className="ws-row"><span>{(chars || dflt).length} of {ALL_CHARS.length} appear on this map</span>
              <Btn color="cream" size="small" onClick={() => change((e) => ({ ...e, characters: null }))}>Default</Btn>
              <Btn color="cream" size="small" onClick={() => change((e) => ({ ...e, characters: ALL_CHARS.map((c) => c.slug) }))}>All</Btn></div>
            <div className="ws-faces big">
              {ALL_CHARS.map((c) => (
                <button key={c.slug} className={`ws-face ${has(c.slug) ? 'on' : 'off'}`} onClick={() => { sfx.pop(); toggleChar(c.slug) }}>
                  <Face slug={c.slug} /><b>{pretty(c.slug)}</b><small>{c.role}</small>{has(c.slug) && <Icon name="tickV2" className="tick" />}
                </button>
              ))}
            </div>
            <div className="ws-note">Villagers, bots and thieves use the ticked villager skins; the police the ticked police skins.</div>
          </>
        ) : (
          <>
            <div className="ws-row">
              <input className="mp-input" placeholder="Search objects…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={stop} onKeyUp={stop} />
              <select className="ws-select" value={pack} onChange={(e) => setPack(e.target.value)}><option value="">All</option>{Object.entries(PACKS).map(([p, n]) => <option key={p} value={p}>{n}</option>)}</select>
            </div>
            {sel && (
              <div className="ws-row"><span>Selected: <b>{pretty(sel.split('/').slice(1).join('/'))}</b></span>
                <Btn color={hidden.has(sel) ? 'pink' : 'cream'} size="small" onClick={() => change((e) => ({ ...e, hide: hidden.has(sel) ? e.hide.filter((x) => x !== sel) : [...e.hide, sel] }))}>{hidden.has(sel) ? 'Hidden everywhere' : 'Hide all of these'}</Btn></div>
            )}
            <div className="ws-objs">
              {shown.slice(0, 150).map((k) => (
                <button key={k} className={`ws-o ${sel === k ? 'on' : ''} ${hidden.has(k) ? 'off' : ''}`} title={k} onClick={() => { sfx.pop(); select(sel === k ? null : k) }}>
                  <Obj k={k} /><small>{pretty(k.split('/').slice(1).join('/'))}</small>
                </button>
              ))}
            </div>
            {shown.length > 150 && <div className="ws-note">Showing 150 of {shown.length}: search or pick a pack.</div>}
          </>
        )}
        <div className="ws-foot">
          <small>{entry.put.length} placed · {entry.del.length} removed · {entry.hide.length} hidden</small>
          <Btn color="cream" size="small" onClick={() => change((e) => ({ ...e, put: [], del: [], hide: [], extra: {} }))}>Reset objects</Btn>
          <Btn color="green" size="small" sound="confirm" onClick={() => go('workshop')}>Done</Btn>
        </div>
      </div>
    </div>
  )
}
