// The Map Workshop sits behind a password. Only a SHA-256 of it is kept here (not the password itself), and a correct entry is remembered for this tab.
// (This is a gate in the page, not real security: anyone who edits the page's code can skip it.)
const HASH = 'aba3b060f9017de83de5c0cc7aaaf7e4c6c14b9544a43e2943b65ca337863248'
const KEY = 'shhh-workshop-ok'

export const workshopUnlocked = () => { try { return sessionStorage.getItem(KEY) === '1' } catch { return false } }

export async function checkWorkshopPassword(pw) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(pw)))
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
    if (hex !== HASH) return false
    try { sessionStorage.setItem(KEY, '1') } catch { /* private mode: it just asks again next time */ }
    return true
  } catch { return false }
}
