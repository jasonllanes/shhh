// Ruleset hooks: everything that makes Steal or Die, Infection and Tag War different from the plain modes.
// The Sim calls these at fixed points (per frame, on a theft, on a catch, when checking the end); only the host decides outcomes.
import { sfx } from './sfx.js'

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// ---- hidden suspicion (all rulesets) -------------------------------------------------------------------------------------------
// Every villager and player carries a hidden `sus` (0..2). It rises with sprinting, stealing, attacking, zig-zagging and loitering at treasure,
// and fades with time. Guards never see the number: it only feeds the bots' judgement and the (imperfect) Investigate tool.
export function susTick(sim, dt) {
  if (sim.demo || sim.status !== 'playing') return
  for (const a of sim.agents) {
    if (a.kind === 'police' || !a.alive || a.caught) continue
    const dy = Math.abs(wrap(a.yaw - (a.lastYaw ?? a.yaw))); a.lastYaw = a.yaw
    a.turn = (a.turn || 0) * Math.exp(-dt / 2) + dy                    // radians turned over roughly the last two seconds
    let rate = -0.12
    if (a.sprinting) rate += 0.35
    if (a.stealing) rate += 0.9
    if ((a.atkT || 0) > 0) { rate += 1.0; a.atkT -= dt }
    if (a.turn > 5.5 && a.speed > 0.4) rate += 0.3                      // zig-zagging
    if (a.speed < 0.3 && !a.working && !a.sitting && sim.loot.some((l) => !l.taken && Math.hypot(l.x - a.x, l.z - a.z) < 4)) rate += 0.14     // hanging about at the treasure
    if (a.sitting || a.emoting || a.pc) rate -= 0.1
    a.sus = Math.max(0, Math.min(2, (a.sus || 0) + rate * dt))
  }
}

// What the Investigate tool says about somebody: right more often than not for a thief, wrong now and then for a villager.
export function investigateResult(sim, target) {
  const s = Math.min(1, (target.sus || 0) / 1.2)
  const p = target.kind === 'thief' ? 0.35 + 0.55 * s : 0.07 + 0.35 * s
  return Math.random() < p
}

// ---- scoring --------------------------------------------------------------------------------------------------------------------
export function onSteal(sim, a, l) {
  a.score = (a.score || 0) + (l.value || 1)
  ;(a.bag || (a.bag = [])).push({ kind: l.spot.kind, name: l.spot.name, value: l.value || 1 })
  if (sim.rules === 'sod' && sim.isAuth !== false) (sim.respawnQ || (sim.respawnQ = [])).push({ id: l.id, t: 7 + Math.random() * 6 })       // new things turn up, so there is always something to steal
}

// ---- per frame ------------------------------------------------------------------------------------------------------------------
export function rulesTick(sim, dt) {
  if (sim.demo || sim.status !== 'playing') return
  if (sim.hunt && (!sim.net || sim.isAuth)) {                            // Herd Hunt: with no arrows left (and none in the air) the hunters are done
    const hunters = sim.livePolice()
    if (hunters.length && hunters.every((h) => (h.ammo ?? 0) <= 0)) { sim.noAmmoT = (sim.noAmmoT || 0) + dt; if (sim.noAmmoT > 4 && sim.freeThieves().length) sim.finish('thieves', 'The hunter ran out of arrows!') } else sim.noAmmoT = 0
  }
  if (sim.rules === 'sod') {
    sim.elimT -= dt
    if (sim.net && !sim.isAuth) return                                   // guests only show the countdown; the host rules
    for (const q of sim.respawnQ || []) q.t -= dt
    const due = (sim.respawnQ || []).filter((q) => q.t <= 0)
    if (due.length) {
      sim.respawnQ = sim.respawnQ.filter((q) => q.t > 0)
      for (const q of due) { sim.netEmit({ k: 'respawn', l: q.id }); sim.applyRespawn(q.id) }
    }
    if (sim.elimT <= 0) { sim.elimT = sim.elimEvery; sodEliminate(sim) }
  }
}

// Steal or Die: the player with the lowest score is eliminated (ties: the one holding fewer items, then a coin toss)
function sodEliminate(sim) {
  const free = sim.freeThieves()
  if (free.length <= 1) return
  const key = (a) => (a.score || 0) * 100 + (a.bag?.length || 0)
  const low = Math.min(...free.map(key))
  const pool = free.filter((a) => key(a) === low)
  const victim = pool[Math.floor(Math.random() * pool.length)]
  sim.elimCount = (sim.elimCount || 0) + 1
  sim.netEmit({ k: 'catch', s: victim.id, by: 0, how: 'purge' })
  sim.applyCatch(victim, null, 'purge')
}

// ---- win conditions -------------------------------------------------------------------------------------------------------------
// returns true when the ruleset has decided the round
export function rulesCheckEnd(sim) {
  const nm = (a) => (a.human ? 'You' : a.name)
  if (sim.hunt) {
    if (sim.freeThieves().length === 0) { sim.finish('police', 'Every deer player was found!'); return true }
    return true
  }
  if (sim.rules === 'sod') {
    const live = sim.freeThieves()
    if (live.length <= 1) { sim.finish('thieves', live[0] ? `${nm(live[0])} ${nm(live[0]) === 'You' ? 'are' : 'is'} the last survivor!` : 'Nobody is left.', null, live[0]?.id ?? null); return true }
    return true                                                          // (no first-to-N race here: only the last survivor wins)
  }
  if (sim.rules === 'tagwar') {                                          // like Classic (treasure, guards...), but a bust converts instead of ending the thief's round
    const gone = sim.target > 0 && sim.stolen >= sim.target
    if (!gone && sim.freeThieves().length === 0) { sim.finish('police', 'Every thief was converted into a guard.'); return true }
    return false
  }
  return false
}
export function rulesTimeUp(sim) {
  if (sim.hunt) { sim.finish('thieves', sim.freeThieves().length > 1 ? 'The herd survived until sunset!' : 'A lone deer survived until sunset!'); return true }
  if (sim.rules === 'sod') {
    const best = sim.freeThieves().sort((p, q) => (q.score || 0) - (p.score || 0))[0]
    sim.finish('thieves', best ? `Time's up! ${best.human ? 'You' : best.name} had the highest score.` : "Time's up!", null, best?.id ?? null); return true
  }
  return false
}
