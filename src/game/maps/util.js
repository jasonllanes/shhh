// small helpers shared by the map builders
export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const yawTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z)
export const ang = (deg) => (deg * Math.PI) / 180
