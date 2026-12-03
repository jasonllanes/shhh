import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Btn, Icon, asset } from './kit.jsx'
import { sfx } from '../game/sfx.js'
import { useWorkshop, mapCards } from '../game/workshop.js'

// Every built-in map comes in two versions: 1 is the original layout, 2 a different one.
export const MAP_FAMILIES = [
  { id: 'forest', name: 'Whispering Forest', icon: 'adventure', versions: ['Winding trails around the campfire', 'An autumn forest: a wide oval of trails'] },
  { id: 'office', name: 'The Office', icon: 'options', versions: ['An open-plan hall and eight rooms', 'Six larger rooms around the hall'] },
  { id: 'dungeon', name: 'Dungeon', icon: 'chestSkull', versions: ['Nine halls around a great hall', 'A huge great hall with smaller rooms around it'] },
]
export const preview = (id, v) => asset(`maps/${id}-${v}.jpg`)
export const mapLabel = (s, cards) => {
  const fam = MAP_FAMILIES.find((f) => f.id === s.map)
  const custom = s.customId && cards.find((c) => c.cid === s.customId && !MAP_FAMILIES.some((f) => f.id === c.cid))
  if (custom) return { name: custom.name, version: null, img: preview(s.map, 1) }
  const v = s.variant === 2 && !s.customId ? 2 : 1
  return { name: fam?.name || 'Map', version: v, img: preview(s.map, v), customized: !!s.customId && v === 1 }
}

// the map as it stands now (a preview picture with its name and version) and, for the host, the button that opens the picker
export function MapChooser({ s, set, lock }) {
  const maps = useWorkshop((st) => st.maps)
  const cards = mapCards(maps)
  const [open, setOpen] = useState(false)
  const cur = mapLabel(s, cards)
  return (
    <>
      <div className="mapsum" style={{ backgroundImage: `url(${cur.img})` }}>
        <div className="ms-shade">
          <div className="ms-name">{cur.name}{cur.customized ? ' · customized' : ''}</div>
          <div className="ms-ver">{cur.version ? `Version ${cur.version}` : 'Custom map'}</div>
        </div>
        {!lock && <Btn color="yellow" size="small" icon="shop" sound="confirm" onClick={() => setOpen(true)}>Choose Map</Btn>}
      </div>
      {open && createPortal(<MapModal s={s} cards={cards} onPick={(patch) => { set(patch) }} onClose={() => setOpen(false)} />, document.body)}       {/* (in the body: the lobby's pop-in animation would otherwise confine a fixed layer to itself) */}
    </>
  )
}

function MapModal({ s, cards, onPick, onClose }) {
  // what is highlighted (its preview fills the background): first tap / hover highlights, "Select" confirms
  const cur = { map: s.map, variant: s.variant === 2 && !s.customId ? 2 : 1, cid: s.customId || null }
  const [hi, setHi] = useState(cur)                          // the selection (a click sets it; "Select" confirms it)
  const [peek, setPeek] = useState(null)                       // hovering only previews the background: it never changes the selection on the way to the button
  const custom = cards.filter((c) => !MAP_FAMILIES.some((f) => f.id === c.cid))
  const patchOf = (h) => {
    if (h.cid && h.cid !== h.map) { const c = cards.find((x) => x.cid === h.cid); return { map: c.base, variant: 1, custom: c.custom, customId: c.cid } }
    if (h.variant === 2) return { map: h.map, variant: 2, custom: null, customId: null }
    const c = cards.find((x) => x.cid === h.map)
    return { map: h.map, variant: 1, custom: c?.custom || null, customId: c?.custom ? c.cid : null }
  }
  const sameHi = (a, b) => a.map === b.map && a.variant === b.variant && (a.cid || null) === (b.cid || null)
  const isCur = (h) => sameHi(h, { ...cur, cid: cur.cid && MAP_FAMILIES.some((f) => f.id === cur.cid) ? null : cur.cid })
  const hiName = (() => {
    if (hi.cid && hi.cid !== hi.map) return cards.find((c) => c.cid === hi.cid)?.name
    return `${MAP_FAMILIES.find((f) => f.id === hi.map)?.name} · Version ${hi.variant}`
  })()
  const confirm = () => { sfx.confirm(); onPick(patchOf(hi)); onClose() }
  return (
    <div className="mapmodal" onClick={onClose}>
      <div className="mm-bg" style={{ backgroundImage: `url(${preview((peek || hi).map, (peek || hi).variant)})` }} />
      <div className="mm-shade" />
      <div className="mm-panel" onClick={(e) => e.stopPropagation()}>
        <div className="mm-title">Choose Map</div>
        <div className="mm-rows">
          {MAP_FAMILIES.map((f) => (
            <div key={f.id} className="mm-row">
              <div className="mm-fam"><Icon name={f.icon} /> {f.name}</div>
              <div className="mm-cards">
                {[1, 2].map((v) => {
                  const h = { map: f.id, variant: v, cid: null }
                  return (
                    <button key={v} className={`mm-card ${sameHi(hi, h) ? 'hi' : ''} ${isCur(h) ? 'cur' : ''}`} style={{ backgroundImage: `url(${preview(f.id, v)})` }}
                      onMouseEnter={() => setPeek(h)} onMouseLeave={() => setPeek(null)} onClick={() => { sfx.pop(); setHi(h) }} onDoubleClick={() => { setHi(h); sfx.confirm(); onPick(patchOf(h)); onClose() }}>
                      <span className="mm-lab"><b>Version {v}</b><small>{f.versions[v - 1]}</small></span>
                      {isCur(h) && <i className="mm-cur">in use</i>}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          {custom.length > 0 && (
            <div className="mm-row">
              <div className="mm-fam"><Icon name="shop" /> Your maps</div>
              <div className="mm-cards">
                {custom.map((c) => {
                  const h = { map: c.base, variant: 1, cid: c.cid }
                  return (
                    <button key={c.cid} className={`mm-card small ${sameHi(hi, h) ? 'hi' : ''} ${s.customId === c.cid ? 'cur' : ''}`} style={{ backgroundImage: `url(${preview(c.base, 1)})` }} onClick={() => { sfx.pop(); setHi(h) }}>
                      <span className="mm-lab"><b>{c.name}</b><small>{c.desc}</small></span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
        <div className="mm-foot">
          <Btn color="cream" size="small" sound="back" onClick={onClose}>Cancel</Btn>
          <span className="mm-pick">{hiName}</span>
          <Btn color="green" size="small" icon="tickV2" onClick={confirm}>Select</Btn>
        </div>
      </div>
    </div>
  )
}
