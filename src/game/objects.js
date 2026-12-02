// Stealable objects: how much each is worth and how long it takes to take. Valuable things take longer, which is the risk-versus-reward of the game:
// a gold stack wins the round but keeps you standing in the open for a long time.
// (Kept free of 3D imports so map generators and the UI can read it.)
export const TIERS = {
  common: { value: 1, time: 2.8, label: 'Common' },
  fine: { value: 2, time: 3.8, label: 'Fine' },
  rare: { value: 3, time: 4.8, label: 'Rare' },
  prize: { value: 5, time: 6.4, label: 'Prize' },
}
const TIER_OF = {
  espresso: 'common', dinner: 'common', stew: 'common', jar: 'common', lamp: 'common', books: 'common', journal: 'common', copper: 'common',
  compass: 'fine', map: 'fine', lantern: 'fine', magnifier: 'fine', silks: 'fine', projector: 'fine',
  laptop: 'rare', briefcase: 'rare', silver: 'rare', nuggets: 'rare', blueprint: 'rare',
  goldbar: 'prize', goldstack: 'prize', portrait: 'prize',
}
export const lootInfo = (kind) => { const t = TIERS[TIER_OF[kind] || 'common']; return { tier: TIER_OF[kind] || 'common', value: t.value, time: t.time } }
