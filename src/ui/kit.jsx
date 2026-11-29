import { useMemo } from 'react'
import { sfx } from '../game/sfx.js'
import { lootIcons } from '../game/loot.js'

export const asset = (path) => `${import.meta.env.BASE_URL}${path}`
export const Icon = ({ name, className, style, alt = '' }) => <img className={className} style={style} src={name?.startsWith('data:') ? name : asset(`ui/${name}.png`)} alt={alt} draggable={false} />

// sound: 'click' (default) | 'confirm' (the big go-ahead buttons) | 'back' (back / cancel / leave) | 'none'
export function Btn({ color = 'green', size, icon, children, onClick, disabled, className = '', sound = 'click', ...rest }) {
  const play = sound === 'confirm' ? sfx.confirm : sound === 'back' ? sfx.back : sound === 'none' ? null : sfx.click
  return (
    <button
      className={`btn ${color} ${size || ''} ${className}`} disabled={disabled}
      onMouseEnter={() => !disabled && sfx.hover()}
      onClick={(e) => { play?.(); onClick?.(e) }}
      {...rest}
    >
      {icon && <Icon name={icon} />}
      <span>{children}</span>
    </button>
  )
}

export function Round({ color = 'cream', icon, sym, onClick, disabled, title, className = '' }) {
  const play = icon === 'close' || icon === 'xRounded' ? sfx.back : sfx.click
  return (
    <button className={`round ${color}b ${className}`} disabled={disabled} title={title} onMouseEnter={() => !disabled && sfx.hover()} onClick={(e) => { play(); onClick?.(e) }}>
      {icon && <Icon name={icon} />}
      {sym && <b className="sym pop-text">{sym}</b>}
    </button>
  )
}

export const Ribbon = ({ color = 'pink', children, className = '' }) => (
  <div className={`ribbon ${color}r ${className}`}><span className="pop-text">{children}</span></div>
)

export function Stepper({ value, min, max, step = 1, onChange, suffix = '', locked = false }) {
  return (
    <div className={`stepper ${locked ? 'locked' : ''}`}>
      <Round color="pink" sym="−" className="minus" disabled={locked || value <= min} onClick={() => onChange(Math.max(min, value - step))} />
      <div className="val">{value}{suffix}</div>
      <Round color="green" sym="+" disabled={locked || value >= max} onClick={() => onChange(Math.min(max, value + step))} />
    </div>
  )
}

export const Toggle = ({ value, onChange, disabled = false }) => (
  <button className={`toggle ${value ? 'on' : ''} ${disabled ? 'locked' : ''}`} disabled={disabled} aria-pressed={value} onClick={() => { sfx.toggle(!value); onChange(!value) }} />
)

export function Bar({ value, color = 'pink', className = '', style }) {
  const v = Math.max(0, Math.min(1, value))
  return (
    <div className={`bar ${className}`} style={style}>
      <div className={`fill ${color}f`} style={{ clipPath: `inset(0 ${(1 - v) * 100}% 0 0 round 40px)` }} />
    </div>
  )
}

// Leaves, coins and little stealable things drifting down the screen (replaces the old bubbles).
const FALL_UI = ['coin', 'coin', 'gem', 'key', 'coins']
export function Bubbles({ n = 22 }) {
  const items = useMemo(() => {
    const loot = Object.values(lootIcons)
    return Array.from({ length: n }, (_, i) => {
      const r = Math.random()
      const kind = r < 0.42 ? 'leaf' : r < 0.62 && loot.length ? 'loot' : 'ui'
      return {
        kind, left: Math.random() * 100, size: kind === 'leaf' ? 1.3 + Math.random() * 1.3 : 1.6 + Math.random() * 1.6, dur: 11 + Math.random() * 12, delay: -Math.random() * 22,
        sway: 3 + Math.random() * 7, spin: (Math.random() < 0.5 ? -1 : 1) * (180 + Math.random() * 360),
        leaf: ['🍃', '🍂', '🍁', '🍃'][i % 4], src: kind === 'loot' ? loot[Math.floor(Math.random() * loot.length)] : asset(`ui/${FALL_UI[i % FALL_UI.length]}.png`),
      }
    })
  }, [n])
  return (
    <div className="falling">
      {items.map((it, i) => (
        <span key={i} className="fall" style={{ left: `${it.left}%`, fontSize: `${it.size}em`, animationDuration: `${it.dur}s`, animationDelay: `${it.delay}s`, '--sway': `${it.sway}vw`, '--spin': `${it.spin}deg` }}>
          {it.kind === 'leaf' ? it.leaf : <img src={it.src} alt="" draggable={false} />}
        </span>
      ))}
    </div>
  )
}

export function Confetti() {
  const items = useMemo(() => Array.from({ length: 48 }, () => ({
    left: Math.random() * 100, dur: 3 + Math.random() * 3, delay: -Math.random() * 5,
    color: ['#f745b9', '#c3e24a', '#4abdf7', '#f7b94a', '#ffffff', '#a56fd0'][Math.floor(Math.random() * 6)],
  })), [])
  return <div className="confetti">{items.map((c, i) => <i key={i} style={{ left: `${c.left}%`, background: c.color, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` }} />)}</div>
}
