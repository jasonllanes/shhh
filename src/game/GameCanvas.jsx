import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { buildDungeon } from './dungeon.js'
import { buildForest } from './forest.js'
import { buildOffice } from './office.js'
import { loadMap, world } from './world.js'
import { Sim } from './sim.js'
import { attachInput, input, resetInput, requestLock } from './input.js'
import { useStore, bus } from './store.js'
import { getRoom } from '../net/session.js'
import { useWorkshop } from './workshop.js'
import { editCam, resetEditCam, updateEditCam, applyEditCam, attachEditor } from './editorCam.js'


const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`
const SKY_FRAG = `
varying vec3 vDir;
uniform vec3 sunDir;
uniform float dark;
void main(){
  float h = clamp(vDir.y, -0.1, 1.0);
  vec3 horizon = vec3(1.0, 0.89, 0.71);
  vec3 mid = vec3(0.78, 0.89, 0.92);
  vec3 top = vec3(0.43, 0.74, 0.95);
  vec3 c = mix(horizon, mid, smoothstep(0.0, 0.25, h));
  c = mix(c, top, smoothstep(0.2, 0.9, h));
  float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
  c += vec3(1.0, 0.72, 0.4) * pow(s, 18.0) * 0.55 + vec3(1.0, 0.9, 0.7) * pow(s, 200.0);
  c = mix(c, vec3(0.03, 0.02, 0.08), dark);
  gl_FragColor = vec4(c, 1.0);
}`

let skyUniforms = null
const baseOf = new WeakMap()
const DARK = new THREE.Color('#0a0616')
// Sanity Mode ghost time: the sky, fog and lights fade towards night (k = 0..1)
function applyDark(scene, k) {
  const bg = scene.background
  if (bg?.isColor) { let b = baseOf.get(bg); if (!b) baseOf.set(bg, (b = bg.clone())); bg.copy(b).lerp(DARK, k) }
  const f = scene.fog
  if (f) { let b = baseOf.get(f); if (!b) baseOf.set(f, (b = { c: f.color.clone(), n: f.near, f: f.far })); f.color.copy(b.c).lerp(DARK, k); f.near = b.n * (1 - 0.7 * k); f.far = b.f * (1 - 0.55 * k) }
  for (const l of scene.children) if (l.isLight) { l.userData.b ??= l.intensity; l.intensity = l.userData.b * (1 - 0.72 * k) }
  if (skyUniforms) skyUniforms.dark.value = k
}

function Sky() {
  const uniforms = useMemo(() => (skyUniforms = { sunDir: { value: new THREE.Vector3(-40, 55, 30) }, dark: { value: 0 } }), [])
  return (
    <mesh scale={420} renderOrder={-10}>
      <sphereGeometry args={[1, 24, 16]} />
      <shaderMaterial vertexShader={SKY_VERT} fragmentShader={SKY_FRAG} uniforms={uniforms} side={THREE.BackSide} depthWrite={false} fog={false} />
    </mesh>
  )
}

function World() {
  const screen = useStore((s) => s.screen)
  const session = useStore((s) => s.session)
  const paused = useStore((s) => s.paused)
  const editing = useWorkshop((s) => s.editing)
  const rev = useWorkshop((s) => s.rev)
  const mode = screen === 'playing' || screen === 'result' ? 'game' : screen === 'workshopMap' && editing ? 'edit' : 'demo'     // 'edit' = the Map Workshop's simulation
  const [sim, setSim] = useState(null)
  const [scene, setScene] = useState(null)
  const simRef = useRef(null)
  const lastInside = useRef(-1)
  const sceneRef = useRef(null)
  const gl = useThree((s) => s.gl)
  const threeScene = useThree((s) => s.scene)
  const threeCamera = useThree((s) => s.camera)
  useEffect(() => { threeScene.add(threeCamera) }, [threeScene, threeCamera])   // so things parented to the camera (the FPS gun) render

  // create / replace the simulation
  useEffect(() => {
    const st = useStore.getState()
    // swap the world first: menus always show the village, matches use the map picked in the lobby
    const wk = mode === 'edit' ? useWorkshop.getState() : null
    const entry = wk ? wk.maps.find((x) => x.id === wk.editing.cid) : null
    const map = mode === 'game' ? (st.settings.rules === 'hunt' ? 'forest' : st.settings.map) : entry ? entry.base : 'forest'
    const custom = mode === 'game' ? st.settings.custom : entry
    const match = mode === 'game' ? st.match : null            // multiplayer: everybody builds the same world from the host's seed
    loadMap(map, custom?.seed ?? (match ? match.seed : Math.floor(Math.random() * 1e6)), custom, { hides: mode === 'game' && st.settings.mode === 'sanity', variant: mode === 'game' && !custom ? st.settings.variant : 1 })       // (an edited map keeps its layout; Sanity Mode adds hiding spots)
    if (mode === 'edit' && editCam.fresh) resetEditCam(world)
    const sc = map === 'dungeon' ? buildDungeon() : map === 'office' ? buildOffice() : buildForest(world.variant)
    sceneRef.current = sc
    setScene(sc)
    useStore.setState({ activeMap: map })
    const s = new Sim({
      settings: entry ? { ...st.settings, mode: 'steal', npcs: 24, custom: entry } : st.settings,
      demo: mode !== 'game',
      match, net: match ? getRoom() : null,
      cb: {
        hud: (h) => useStore.getState().setHud(h),
        toast: (t) => useStore.getState().pushToast(t),
        thunder: () => { if (mode === 'game') useStore.getState().bumpThunder() },
        announce: (a) => { if (mode === 'game') useStore.getState().setAnnounce(a) },
        end: (r) => useStore.getState().setResult(r),
        view: (v) => useStore.getState().setSettings({ view: v }),
        puzzle: (p) => { input.suppressPause = true; if (document.pointerLockElement) document.exitPointerLock(); useStore.getState().setPuzzle(p) },
        swap: (name, kind, watch) => useStore.getState().setSwap({ name, kind, watch, id: Math.random() }),
      },
    })
    simRef.current = s; bus.sim = s; lastInside.current = -1
    if (import.meta.env.DEV || location.search.includes('debug')) { window.__sim = s; window.__loadMap = loadMap; window.__world = world; window.__input = input; window.__Sim = Sim }     // handy for debugging in the console
    setSim(s)
    resetInput()
    return () => { s.dispose(); if (bus.sim === s) bus.sim = null; if (sc.dispose) sc.dispose() }
  }, [mode, session, rev])

  // the Map Workshop: a free camera and click-to-place / click-to-remove on the ground
  useEffect(() => {
    if (mode !== 'edit') return
    return attachEditor(gl.domElement, () => threeCamera, (x, z) => useWorkshop.getState().pick(x, z), world.cfg?.floorY ?? 0)
  }, [mode, gl, threeCamera])

  // input only while playing
  useEffect(() => {
    const detach = attachInput(gl.domElement)
    return detach
  }, [gl])
  useEffect(() => {
    input.enabled = screen === 'playing' || screen === 'result'      // after the round you can still orbit to look for the thieves
    if (screen !== 'playing' && screen !== 'result') resetInput()
    input.onPauseRequest = () => {
      const s = simRef.current
      if (s && s.status === 'playing') useStore.getState().setPaused(true)
    }
  }, [screen])
  // solo: pausing freezes the world. Online the world keeps going for everyone else, so only the controls are held back.
  useEffect(() => { const s = simRef.current; if (!s) return; if (s.match) { s.uiPaused = paused; s.paused = false } else s.paused = paused }, [paused, sim])
  // a screenshot of the game for the feedback form (drawn again right now, so the canvas is not blank)
  useEffect(() => {
    bus.capture = () => { try { gl.render(threeScene, threeCamera); return gl.domElement.toDataURL('image/jpeg', 0.85) } catch { return null } }
    return () => { bus.capture = null }
  }, [gl, threeScene, threeCamera])
  useEffect(() => { if (screen !== 'playing' && document.pointerLockElement) document.exitPointerLock() }, [screen])

  useFrame((state, dt) => {
    const s = simRef.current
    if (!s) return
    if (mode === 'edit') updateEditCam(dt)
    s.update(dt)
    applyDark(state.scene, s.dark || 0)
    const sc = sceneRef.current
    sc?.update(state.clock.elapsedTime, s.paused ? 0 : dt, mode === 'edit' ? { x: editCam.x, z: editCam.z } : s.human || s.cam.look, state.camera.position)
    if (sc?.setDoor) {
      for (const d of world.doors) sc.setDoor(d.id, d.open)
      const inside = s.insideIdx ?? -1
      if (inside !== lastInside.current) { if (lastInside.current >= 0) sc.setRoof(lastInside.current, true); if (inside >= 0) sc.setRoof(inside, false); lastInside.current = inside }
    }
    if (mode === 'edit') applyEditCam(state.camera); else s.applyCamera(state.camera, dt)
  })

  return (
    <>
      {scene && <primitive object={scene.group} />}
      {sim && <primitive object={sim.root} />}
    </>
  )
}

function Environment() {
  const map = useStore((s) => s.activeMap)
  if (map === 'office') {
    return (
      <>
        <color attach="background" args={['#262431']} />
        <fog attach="fog" args={['#262431', 70, 160]} />
        <hemisphereLight args={['#ffffff', '#9aa0b8', 1.9]} />
        <directionalLight
          castShadow position={[-18, 60, 26]} intensity={1.7} color="#fff6e6"
          shadow-mapSize={[2048, 2048]} shadow-camera-left={-45} shadow-camera-right={45} shadow-camera-top={34} shadow-camera-bottom={-34}
          shadow-camera-near={10} shadow-camera-far={140} shadow-bias={-0.0004} shadow-normalBias={0.05}
        />
      </>
    )
  }
  if (map === 'dungeon') {
    return (
      <>
        <color attach="background" args={['#17112a']} />
        <fog attach="fog" args={['#17112a', 35, 120]} />
        <hemisphereLight args={['#a39de0', '#4a3a5e', 1.35]} />
        <directionalLight
          castShadow position={[-26, 70, 34]} intensity={2.0} color="#b9c2ff"
          shadow-mapSize={[2048, 2048]} shadow-camera-left={-58} shadow-camera-right={58} shadow-camera-top={58} shadow-camera-bottom={-58}
          shadow-camera-near={10} shadow-camera-far={170} shadow-bias={-0.0005} shadow-normalBias={0.05}
        />
      </>
    )
  }
  return (
    <>
      <color attach="background" args={['#f9dcb0']} />
      <fog attach="fog" args={['#f7d9b0', 85, 230]} />
      <Sky />
      <hemisphereLight args={['#fff0d6', '#8bb36a', 1.15]} />
      <directionalLight
        castShadow position={[-40, 55, 30]} intensity={2.5} color="#ffe0b0"
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-66} shadow-camera-right={66} shadow-camera-top={66} shadow-camera-bottom={-66}
        shadow-camera-near={10} shadow-camera-far={160} shadow-bias={-0.0004} shadow-normalBias={0.05}
      />
    </>
  )
}

export default function GameCanvas() {
  return (
    <Canvas shadows dpr={[1, 1.75]} camera={{ fov: 55, near: 0.1, far: 700, position: [0, 30, 60] }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
      <Environment />
      <World />
    </Canvas>
  )
}
export { requestLock }
