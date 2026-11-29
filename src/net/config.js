// Where multiplayer and feedback talk to. The two VITE_SUPABASE_* values come from .env (the anon key is public by design).
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
export const supabaseConfigured = !!(SUPABASE_URL && SUPABASE_KEY)

const query = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams()
// ?mp=local forces the "local test" backend (rooms live in this browser: handy for trying it out in two tabs)
export const forceLocal = query.get('mp') === 'local'
// ?relay=1 pretends direct connections are impossible, so the Supabase relay fallback can be tried (and tested)
export const forceRelay = query.get('relay') === '1'
export const inviteFromUrl = (query.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)

// STUN finds each player's public address so two browsers can connect directly. TURN (optional) relays the few that cannot.
export const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
]
if (import.meta.env.VITE_TURN_URL) {
  ICE_SERVERS.push({
    urls: String(import.meta.env.VITE_TURN_URL).split(',').map((s) => s.trim()).filter(Boolean),
    username: import.meta.env.VITE_TURN_USERNAME || undefined,
    credential: import.meta.env.VITE_TURN_CREDENTIAL || undefined,
  })
}
