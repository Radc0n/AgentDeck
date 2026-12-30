import { createTypist, type Typist } from '../typist'
import { clamp, easeInOutCubic, seededRandom } from '../theme'
import type { SceneInput } from '../types'
import { makeFlowWorld, type FlowNode, type FlowRegion } from './flowData'
export function createFlowModel(seed: number) {
  const world = makeFlowWorld(seed)
  const random = seededRandom(seed ^ 4187)
  let editor: Typist
  const initialRegion = world.edits[0].region
  let editIndex = 0
  let node: FlowNode = world.regions[initialRegion].nodes.find(item => item.kind === 'file')!
  let currentEdit = world.edits[editIndex]
  editor = createTypist([{ ...currentEdit, text: '' }])
  node.file = currentEdit.file
  let lastInput = 0
  let phase: 'open' | 'travel' | 'save' = 'open'
  let phaseTime = 0
  let pending: SceneInput[] = []
  let time = 0
  let reaction = 0
  let saved = 0
  let totalKeys = 0
  let previousCard = { node, edit: currentEdit, editor }
  let wave = 0
  let waveNode = node
  let nextWake = 12000
  let focus = initialRegion
  let cameraX = world.regions[focus].x + 545
  let cameraY = world.regions[focus].y + 225
  let fromX = cameraX
  let fromY = cameraY
  let targetX = cameraX
  let targetY = cameraY
  let cameraTime = 5500
  function moveCamera(region: number): void {
    focus = region
    fromX = cameraX
    fromY = cameraY
    targetX = world.regions[region].x + 545
    targetY = world.regions[region].y + 225
    cameraTime = 0
  }
  function duration(region: FlowRegion): number {
    const kind = region.nodes[region.stage]?.kind
    if (kind === 'prompt' || kind === 'plan') return 6000 + random() * 6000
    if (kind === 'checks') return 10000 + random() * 10000
    if (kind === 'commit') return 6000 + random() * 6000
    return 20000 + random() * 30000
  }
  function wake(regionIndex: number): void {
    const region = world.regions[regionIndex]
    if (region.stage >= 0) return
    if (region.stage < 0 && world.regions.filter(item => item.stage >= 0).length >= 3) {
      const resting = world.regions.find(item => item !== region && item.stage >= 0)!
      resting.stage = -1
      resting.rest = 30000
    }
    region.failedNode = -1
    region.retried = false
    region.returning = -1
    region.skippedNode = random() < .4 && ['AUTH', 'SEARCH', 'SYNC', 'STORAGE'].includes(region.name)
      ? region.nodes.findLastIndex(node => node.kind === 'file') : -1
    region.stage = 0
    region.elapsed = 0
    region.duration = duration(region)
    region.cycles++
  }
  wake(initialRegion)
  wake((initialRegion + 1) % 7)
  let editPosition = 0
  function apply(kind: SceneInput): void {
    const characters = Array.from(editor.text)
    const caret = editor.caret
    if (kind === 'backspace' && caret > 0) {
      characters.splice(caret - 1, 1)
      editor = createTypist([{ initial: characters.join(''), caret: caret - 1, text: '' }])
      editPosition = Math.max(0, editPosition - 1)
    } else if (kind === 'char' || kind === 'space') {
      const character = Array.from(currentEdit.text)[editPosition++] ?? ' '
      editor = createTypist([{ initial: editor.text, caret, text: character }])
      editor.input('char')
      if (editPosition >= currentEdit.text.length) {
        phase = 'save'
        phaseTime = 0
      }
    }
  }
  function nextEditor(): void {
    previousCard = { node, edit: currentEdit, editor }
    editIndex = (editIndex + 1) % world.edits.length
    moveCamera(world.edits[editIndex].region)
    const candidates = world.regions[focus].nodes
    const files = candidates.filter(item => item.kind === 'file')
    node = files[Math.floor(random() * files.length)]
    if (world.regions[focus].stage < 0) wake(focus)
    currentEdit = world.edits[editIndex]
    node.file = currentEdit.file
    editor = createTypist([{ ...currentEdit, text: '' }])
    editPosition = 0
    phase = 'travel'
    phaseTime = 0
  }
  return {
    ...world,
    get editor() { return editor },
    get edit() { return currentEdit },
    get previousCard() { return previousCard },
    get node() { return node },
    get phase() { return phase },
    get phaseTime() { return phaseTime },
    get pending() { return pending.length },
    get time() { return time },
    get reaction() { return reaction },
    get saved() { return saved },
    get totalKeys() { return totalKeys },
    get wave() { return wave },
    get waveNode() { return waveNode },
    get cameraX() { return cameraX },
    get cameraY() { return cameraY },
    get activity() {
      return world.regions
        .filter(region => region.stage >= 0)
        .map(region => ({
          region: region.name.toLowerCase(),
          step: region.nodes[region.stage].title.toLowerCase()
        }))
    },
    input(kind: SceneInput): void {
      reaction = 1
      totalKeys++
      lastInput = time
      if (kind === 'enter') {
        wave = 1
        waveNode = node
        wake(node.region)
        moveCamera(node.region)
        const idle = world.regions.filter(region => region.stage < 0)
        if (idle.length && world.regions.filter(region => region.stage >= 0).length < 3) wake(world.regions.indexOf(idle[Math.floor(random() * idle.length)]))
        phase = 'save'
        phaseTime = 0
      } else if (phase === 'open') apply(kind)
      else pending.push(kind)
    },
    step(dt: number): void {
      dt = Math.max(0, Math.min(100, dt))
      time += dt
      phaseTime += dt
      reaction = Math.max(0, reaction - dt / 450)
      wave = Math.max(0, wave - dt / 5000)
      cameraTime = Math.min(5500, cameraTime + dt)
      const progress = easeInOutCubic(cameraTime / 5500)
      cameraX = fromX + (targetX - fromX) * progress
      cameraY = fromY + (targetY - fromY) * progress
      if (phase === 'save' && phaseTime >= 180) {
        saved++
        nextEditor()
      }
      if (phase === 'travel' && phaseTime >= 600) {
        phase = 'open'
        phaseTime = 0
        const queued = pending
        pending = []
        for (const key of queued) {
          if (phase === 'open') apply(key)
          else pending.push(key)
        }
      }
      for (const region of world.regions) {
        if (region.stage < 0) {
          region.rest = Math.max(0, region.rest - dt)
          continue
        }
        region.elapsed += dt
        if (region.elapsed >= region.duration) {
          region.elapsed = 0
          const finished = region.stage
          if (region.returning >= 0) {
            region.stage = region.returning
            region.returning = -1
          } else if (region.nodes[finished].kind === 'checks' && ['BILLING', 'DEPLOY'].includes(region.name) && !region.retried && random() < .45) {
            region.retried = true
            region.failedNode = finished
            region.returning = finished
            region.stage = Math.max(0, region.nodes.findIndex(node => node.kind === 'agent'))
          } else {
            if (region.failedNode === finished) region.failedNode = -1
            let nextPosition = region.route.indexOf(region.stage) + 1
            if (region.route[nextPosition] === region.skippedNode) nextPosition++
            region.stage = region.route[nextPosition] ?? region.nodes.length
          }
          if (region.stage < region.nodes.length) {
            if (world.regions.indexOf(region) === focus && time - lastInput > 8000) {
              moveCamera(focus)
              const working = region.nodes[region.stage]
              targetX += clamp(working.x - targetX, -180, 180) * .55
              targetY += clamp(working.y - targetY, -80, 80) * .3
            }
          }
          region.duration = duration(region)
          if (region.stage >= region.nodes.length) {
            region.stage = -1
            region.rest = 30000 + random() * 60000
          }
        }
      }
      nextWake -= dt
      if (nextWake <= 0) {
        nextWake = 18000 + random() * 22000
        const active = world.regions.filter(region => region.stage >= 0).length
        const resting = world.regions.filter(region => region.stage < 0 && (region.rest === 0 || active === 0))
        if (active < 3 && resting.length) {
          const region = resting[Math.floor(random() * resting.length)]
          const regionIndex = world.regions.indexOf(region)
          wake(regionIndex)
          if (time - lastInput > 18000 && phase !== 'open') moveCamera(regionIndex)
        }
      }
    },
    isForegroundMoving: (): boolean => cameraTime < 5500 || phase !== 'open' || wave > 0 || reaction > 0,
    isMoving: (): boolean => true
  }
}
export type FlowModel = ReturnType<typeof createFlowModel>
