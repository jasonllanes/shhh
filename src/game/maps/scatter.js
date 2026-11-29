// Shared lists of nature models (keys into the prop library) and a few placement helpers for the generated maps.
import { size } from './propSizes.js'

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
export const GREEN_TREES = [
  ...range(1, 5).map((n) => `q/CommonTree_${n}`), ...range(1, 5).map((n) => `q/PineTree_${n}`), ...range(1, 5).map((n) => `q/BirchTree_${n}`), ...range(1, 3).map((n) => `q/Willow_${n}`),
  'k/Tree_1_A_Color1', 'k/Tree_1_B_Color1', 'k/Tree_2_A_Color1', 'k/Tree_2_C_Color1', 'k/Tree_3_A_Color1', 'k/Tree_3_B_Color1', 'k/Tree_4_A_Color1', 'k/Tree_4_B_Color1',
]
export const AUTUMN_TREES = [...range(1, 3).map((n) => `q/CommonTree_Autumn_${n}`), ...range(1, 3).map((n) => `q/BirchTree_Autumn_${n}`), ...range(1, 2).map((n) => `q/PineTree_Autumn_${n}`), ...range(1, 2).map((n) => `q/Willow_Autumn_${n}`)]
export const DEAD_TREES = ['k/Tree_Bare_1_A_Color1', 'k/Tree_Bare_1_B_Color1', 'k/Tree_Bare_2_A_Color1', 'k/Tree_Bare_2_B_Color1']
export const BUSHES = ['q/Bush_1', 'q/Bush_2', 'q/BushBerries_1', 'q/BushBerries_2', 'k/Bush_2_A_Color1', 'k/Bush_3_A_Color1', 'k/Bush_4_B_Color1']
export const ROCKS = [...range(1, 7).map((n) => `q/Rock_${n}`), ...range(1, 7).map((n) => `q/Rock_Moss_${n}`), 'k/Rock_3_C_Color1', 'k/Rock_2_B_Color1']
export const DECOR = ['q/Flowers', 'q/Plant_1', 'q/Plant_2', 'q/Plant_3', 'q/Plant_4', 'q/Plant_5', 'q/Grass', 'q/Grass_Short', 'k/Grass_1_A_Color1', 'k/Grass_2_B_Color1']

// scale that gives a tree a pleasant height; KayKit trees are modelled smaller than Quaternius ones
export const treeScale = (key, R) => (key.startsWith('k/') ? R(1.1, 1.5) : R(1.5, 2.1))
// a collision circle that hugs the model: radius from its real footprint (a bit under, so you never bump thin air)
export const hugRadius = (key, s) => { const [w, , d] = size(key); return Math.max(0.2, (Math.max(w, d) * s) / 2 * 0.82) }
