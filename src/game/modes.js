// The game modes. A match has an engine family (`settings.mode`: 'steal' | 'killer' | 'sanity', which decides the teams and the controls)
// and a ruleset (`settings.rules`, which adds the scoring, timers and win conditions on top). See docs/ARCHITECTURE.md.
export const RULESETS = [
  { id: 'classic', mode: 'steal', name: 'Steal Mode', icon: 'adventure', desc: 'Thieves vs police',
    info: 'Thieves steal the treasure, the police find them. Seen stealing or shot = out. Shoot a villager and the officer is out.' },
  { id: 'infection', mode: 'steal', name: 'Infection', icon: 'warningCircle', desc: 'Guards investigate',
    info: 'Thieves blend into the crowd and take the treasure (the rarer it is, the longer it takes). Guards cannot just spot a thief: they have to watch behaviour and use Investigate on suspects, which is often right, but not always. Shoot a villager and you are out.' },
  { id: 'tagwar', mode: 'steal', name: 'Tag War', icon: 'armor', desc: 'Caught = converted',
    info: 'No treasure: thieves only have to stay hidden among the villagers. A thief the guards shoot is converted into a guard and can never go back. Guards win when no thief is left; thieves win if one is still free when the timer ends.' },
  { id: 'sod', mode: 'killer', name: 'Steal or Die', icon: 'chestSkull', desc: 'Everyone steals — and hunts',
    info: 'No police: everybody is a villager-lookalike thief with a hidden knife, stealing and hunting each other. Stab a rival (3 stabs) to eliminate them; hit a villager and you are slowed down. Scores stay secret and treasure is worth more the rarer it is: every minute the player with the lowest score is eliminated. The last one standing wins.' },
  { id: 'sanity', mode: 'sanity', name: 'Sanity Mode', icon: 'warningCircle', desc: 'Tasks, ghosts & a citizen',
    info: 'The police is a citizen with no weapon, who has to finish every task (maths, puzzles) before time runs out. The thieves are ghosts: they spoil finished tasks so the citizen must go back and redo them. When the citizen’s sanity is full it is ghost time — the ghosts turn into monsters and can hurt the citizen!' },
]
export const defaultRules = (mode) => (mode === 'killer' ? 'sod' : mode === 'sanity' ? 'sanity' : 'classic')
export const validRules = (mode, r) => (RULESETS.some((x) => x.id === r && x.mode === mode) ? r : defaultRules(mode))
export const rulesOf = (s) => validRules(s?.mode, s?.rules)
export const rulesetInfo = (id) => RULESETS.find((r) => r.id === id) || RULESETS[0]
