import { useEffect, useRef, useState } from 'react'
import { useStore } from '../game/store.js'
import { useNet } from '../net/session.js'
import { KINDS, shrinkImage, fileToDataUrl, sendFeedback } from '../net/feedback.js'
import { Btn, Ribbon, Round } from './kit.jsx'

// open it from anywhere (the pause menu does):  window.dispatchEvent(new CustomEvent('shhh-feedback', { detail: { shot, context } }))
export const openFeedback = (detail = {}) => window.dispatchEvent(new CustomEvent('shhh-feedback', { detail }))

export function FeedbackHost() {
  const screen = useStore((s) => s.screen)
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('bug')
  const [text, setText] = useState('')
  const [shot, setShot] = useState(null)
  const [ctx, setCtx] = useState({})
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState('')
  const file = useRef(null)

  useEffect(() => {
    const on = async (e) => {
      const d = e.detail || {}
      setCtx(d.context || {}); setSent(false); setErr(''); setText(''); setShot(null); setOpen(true)
      if (d.shot) { try { setShot(await shrinkImage(d.shot)) } catch { /* no screenshot then */ } }
    }
    window.addEventListener('shhh-feedback', on)
    return () => window.removeEventListener('shhh-feedback', on)
  }, [])

  const close = () => setOpen(false)
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    try { setShot(await shrinkImage(await fileToDataUrl(f))); setErr('') } catch (x) { setErr(x.message) }
  }
  const submit = async () => {
    if (busy || !text.trim()) return
    setBusy(true); setErr('')
    try {
      await sendFeedback({
        kind, details: text, player: useNet.getState().name, screenshot: shot,
        context: { ...ctx, page: location.pathname, screen: `${innerWidth}x${innerHeight}`, touch: 'ontouchstart' in window, ua: navigator.userAgent.slice(0, 120) },
      })
      setSent(true); setText(''); setShot(null)
    } catch (x) { setErr(x.message || 'Could not send that.') }
    setBusy(false)
  }
  const stop = (e) => { e.stopPropagation(); if (e.key === 'Escape' && e.type === 'keydown') close() }   // typing here must never reach the game

  const showFab = !open && screen !== 'playing' && screen !== 'loading'
  return (
    <>
      {showFab && <button className="fb-fab" onClick={() => openFeedback()} title="Report a bug or share an idea">💬 Feedback</button>}
      {open && (
        <div className="modal-wrap fb-back" onMouseDown={(e) => e.target === e.currentTarget && close()} onKeyDown={stop} onKeyUp={stop}>
          <div className="help notebook fb-card" onMouseDown={(e) => e.stopPropagation()}>
            <div className="title-bar"><Ribbon color="cyan"><span>Feedback</span></Ribbon></div>
            <div className="fb-x"><Round color="pink" icon="close" title="Close" onClick={close} /></div>
            {sent ? (
              <div className="paper fb-done">
                <div className="fb-big">💌</div>
                <b>Thank you! It was sent.</b>
                <div className="fb-row"><Btn color="cream" size="small" onClick={() => setSent(false)}>Send another</Btn><Btn color="green" size="small" onClick={close}>Close</Btn></div>
              </div>
            ) : (
              <div className="paper fb-body">
                <div className="fb-kinds">
                  {KINDS.map((k) => (
                    <button key={k.id} className={`fb-kind ${kind === k.id ? 'on' : ''}`} onClick={() => setKind(k.id)}>
                      <span className="fb-ic">{k.icon}</span><b>{k.label}</b><small>{k.hint}</small>
                    </button>
                  ))}
                </div>
                <textarea
                  value={text} maxLength={2000} rows={4} autoFocus onChange={(e) => setText(e.target.value)}
                  placeholder={kind === 'bug' ? 'What happened? What did you expect? Which map or mode?' : kind === 'feature' ? 'What should the game be able to do?' : 'What would make it nicer?'}
                />
                <div className="fb-shot">
                  {shot && <img src={shot} alt="screenshot" />}
                  {shot && <Btn color="cream" size="small" onClick={() => setShot(null)}>Remove</Btn>}
                  <Btn color="yellow" size="small" onClick={() => file.current?.click()}>{shot ? '📎 Change picture' : '📎 Add a picture'}</Btn>
                  <input ref={file} type="file" accept="image/*" hidden onChange={pick} />
                </div>
                {err && <div className="fb-err">{err}</div>}
                <div className="fb-row">
                  <span className="fb-count">{text.length}/2000</span>
                  <Btn color="cream" size="small" sound="back" onClick={close}>Cancel</Btn>
                  <Btn color="green" sound="confirm" disabled={busy || !text.trim()} onClick={submit}>{busy ? 'Sending…' : 'Send'}</Btn>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
