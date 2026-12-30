import { createFlowScene } from './scenes/flowScene'
import { createCodeScene } from './scenes/codeScene'
import { createQueryScene } from './scenes/queryScene'
import { createConstellationScene } from './scenes/constellationScene'
import { createNotesScene } from './scenes/notesScene'
import { createWorldScene } from './scenes/worldScene'
import { createCanvasScene } from './scenes/canvasScene'
import type { SceneFactory, SceneKind } from './types'

export interface SceneRegistration {
  kind: SceneKind
  label: string
  create: SceneFactory
}

/** Sıra hem menü hem klavye gezintisi içindir. */
export const SCENES: readonly SceneRegistration[] = [
  { kind: 'flow', label: 'İş akışı', create: createFlowScene },
  { kind: 'code', label: 'Kod', create: createCodeScene },
  { kind: 'query', label: 'Sorgu ve grafik', create: createQueryScene },
  { kind: 'constellation', label: 'Takımyıldız', create: createConstellationScene },
  { kind: 'notes', label: 'Not ağı', create: createNotesScene },
  { kind: 'world', label: 'Dünya trafiği', create: createWorldScene },
  { kind: 'canvas', label: 'Tasarım tuvali', create: createCanvasScene }
]
