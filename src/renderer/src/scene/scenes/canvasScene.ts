import {
  drawBackground, withClip, type Point, type Rect
} from '../theme'
import type { SceneFactory, SceneFrame } from '../types'
import { drawArtboard } from './canvasFrameDraw'
import { createCanvasModel, FRAME_H, FRAME_W, type CanvasModel } from './canvasModel'
import {
  drawComponentShelf, drawLayersPanel, drawPropertyPanel, drawToolbar, type CanvasLayout
} from './canvasPanels'

function createDotPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === 'undefined') return null
  const tile = document.createElement('canvas')
  tile.width = 24
  tile.height = 24
  const tc = tile.getContext('2d')
  if (!tc) return null
  tc.fillStyle = 'rgba(255, 255, 255, 0.068)'
  tc.fillRect(11, 11, 1.4, 1.4)
  return ctx.createPattern(tile, 'repeat')
}

function computeLayout(frame: SceneFrame): CanvasLayout {
  const dockOnLeft = frame.dock.x + frame.dock.width * 0.5 < frame.width * 0.5
  const toolbarH = 42
  const showLayers = frame.width >= 940
  const layersW = frame.width >= 1280 ? 212 : 182
  const propsW = frame.width >= 1280 ? 244 : frame.width >= 960 ? 210 : 190

  const safeLeftH = dockOnLeft ? Math.max(200, frame.dock.y - toolbarH - 12) : frame.height - toolbarH - 12
  const safeRightH = dockOnLeft ? frame.height - toolbarH - 12 : Math.max(200, frame.dock.y - toolbarH - 12)

  const layers: Rect | null = showLayers
    ? { x: 10, y: toolbarH + 10, width: layersW, height: safeLeftH - 10 }
    : null
  const props: Rect = {
    x: frame.width - propsW - 10,
    y: toolbarH + 10,
    width: propsW,
    height: safeRightH - 10
  }

  const boardX = layers ? layers.x + layers.width + 10 : 10
  const board: Rect = {
    x: boardX,
    y: toolbarH,
    width: Math.max(240, props.x - 10 - boardX),
    height: frame.height - toolbarH
  }

  const safeAboveDock = Math.max(260, frame.dock.y - toolbarH - 36)
  const frameScale = Math.min(1, safeAboveDock / (FRAME_H + 34))
  const frameBaseY = toolbarH + 32 + Math.max(0, (safeAboveDock - FRAME_H * frameScale - 16) * 0.45)

  return {
    dockOnLeft,
    toolbarH,
    layers,
    props,
    propInputRect: { x: props.x + 14, y: props.y + 278, width: props.width - 28, height: 32 },
    board,
    frameScale,
    frameBaseY,
    boardCenterX: board.x + board.width * 0.5,
    shelfY: frame.height >= 740 && frame.width >= 1120 ? frame.dock.y + 12 : null
  }
}

function boardToScreen(wx: number, wy: number, model: CanvasModel, layout: CanvasLayout): Point {
  return {
    x: layout.boardCenterX + (wx - model.cameraX) * layout.frameScale,
    y: layout.frameBaseY + wy * layout.frameScale
  }
}

export const createCanvasScene: SceneFactory = (seed) => {
  const model = createCanvasModel(seed)
  let dotPattern: CanvasPattern | null | undefined

  return {
    input: (kind) => model.input(kind),
    step: (dtMs) => model.step(dtMs),
    isMoving: () => model.isMoving(),
    draw(ctx, frame) {
      drawBackground(ctx, frame)
      const layout = computeLayout(frame)
      const still = !model.isMoving()
      if (dotPattern === undefined) dotPattern = createDotPattern(ctx)

      // Sonsuz koyu tahta ve desen tabanlı kayan nokta ızgarası.
      withClip(ctx, layout.board, () => {
        const ox = (((layout.boardCenterX - model.cameraX * layout.frameScale) % 24) + 24) % 24
        if (dotPattern) {
          ctx.save()
          ctx.translate(layout.board.x + ox - 24, layout.board.y)
          ctx.fillStyle = dotPattern
          ctx.fillRect(0, 0, layout.board.width + 48, layout.board.height)
          ctx.restore()
        }

        for (const art of model.frames) {
          const p = boardToScreen(art.x, art.y, model, layout)
          const sw = FRAME_W * layout.frameScale
          if (p.x + sw < layout.board.x - 40 || p.x > layout.board.x + layout.board.width + 40) continue
          ctx.save()
          if (layout.frameScale < 1) {
            ctx.translate(p.x, p.y)
            ctx.scale(layout.frameScale, layout.frameScale)
            drawArtboard(ctx, art, model, 0, 0, frame.now, still)
          } else {
            drawArtboard(ctx, art, model, p.x, p.y, frame.now, still)
          }
          ctx.restore()
        }
      })

      drawComponentShelf(ctx, frame, model, layout)
      if (layout.layers) drawLayersPanel(ctx, model, layout.layers)
      drawPropertyPanel(ctx, model, layout, frame.now, still)
      drawToolbar(ctx, frame, model)
    }
  }
}
