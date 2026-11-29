// Player feedback (bugs, feature ideas, suggestions) - the same table and the same rules as the cuzi project, in the same Supabase project.
// Anyone may send; only the developer can read it (supabase/schema.sql: feedback_list / feedback_shot / feedback_mark + FEEDBACK_READ_KEY).
// Every message is tagged context.app = 'shhh' so it can be told apart from cuzi's.
import { supabaseClient } from './backend.js'
import { supabaseConfigured } from './config.js'

export const KINDS = [
  { id: 'bug', icon: '🐞', label: 'Bug', hint: 'Something is broken' },
  { id: 'feature', icon: '✨', label: 'Feature', hint: 'Something new to add' },
  { id: 'suggestion', icon: '💡', label: 'Suggestion', hint: 'Make something better' },
]

const MAX_SIDE = 960          // longest side of an attached screenshot
const MAX_CHARS = 160000      // a data URL longer than this is squeezed harder (the table accepts < 400000)

// shrink any image (a file, or a screenshot of the game) to a small JPEG data URL
export async function shrinkImage(src) {
  const img = await new Promise((resolve, reject) => {
    const im = new Image()
    im.onload = () => resolve(im)
    im.onerror = () => reject(new Error("That image couldn't be read."))
    im.src = src
  })
  const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
  const cv = document.createElement('canvas')
  cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k))
  const cx = cv.getContext('2d')
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height)
  cx.drawImage(img, 0, 0, cv.width, cv.height)
  for (const q of [0.6, 0.5, 0.4, 0.3, 0.22]) {
    const out = cv.toDataURL('image/jpeg', q)
    if (out.length <= MAX_CHARS) return out
  }
  return cv.toDataURL('image/jpeg', 0.15)
}

export const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(r.result)
  r.onerror = () => reject(new Error("That file couldn't be read."))
  r.readAsDataURL(file)
})

export const feedbackAvailable = supabaseConfigured

export async function sendFeedback({ kind, details, player, context, screenshot }) {
  if (!supabaseConfigured) throw new Error('Sending feedback needs Supabase: put VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.')
  const text = String(details || '').trim()
  if (!text) throw new Error('Write a few words first.')
  const sb = await supabaseClient()
  if (!sb) throw new Error("Couldn't load the online service.")
  let res
  try {
    res = await sb.from('feedback').insert({
      kind, details: text.slice(0, 2000), player: player ? String(player).slice(0, 40) : null,
      context: { app: 'shhh', ...(context || {}) }, screenshot: screenshot || null,
    })
  } catch (e) { throw new Error("Can't reach Supabase. Check your internet connection.") }
  const { error } = res
  if (error) {
    if (/PGRST205|42P01|schema cache|does not exist/i.test(`${error.code} ${error.message}`)) throw new Error('Feedback is not set up in Supabase yet. Run supabase/schema.sql in the Supabase SQL Editor.')
    throw new Error(error.message || 'Could not send that.')
  }
}
