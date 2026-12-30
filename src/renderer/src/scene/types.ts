export type SceneKind = 'flow' | 'code' | 'query' | 'constellation' | 'notes' | 'world' | 'canvas'

/** Gerçek tuşun değeri bu sınırdan geçmez. */
export type SceneInput = 'char' | 'space' | 'backspace' | 'enter'

export interface SceneFrame {
  /** Bütün ölçüler CSS pikselidir. */
  width: number
  height: number
  /** Terminalin örttüğü köşe; önemli içerik buraya çizilmez. */
  dock: { x: number; y: number; width: number; height: number }
  /** Milisaniye; yalnızca imleç gibi geçici ayrıntılar için. */
  now: number
}

/** İlerleme yalnızca input ile başlar; draw durum değiştirmez. */
export interface Scene {
  /** enter yalnızca önceki enter'dan beri yazı girildiyse gelir. */
  input(kind: SceneInput): void
  /** Motor 0–100 ms verir; gizli sahneye zaman işletilmez. */
  step(dtMs: number): void
  /** Opak arka plan dahil tüm kareyi boyar. */
  draw(ctx: CanvasRenderingContext2D, frame: SceneFrame): void
  /** Bitmap kaynaklarını bırakır; sahnenin modelini korur. */
  releaseResources?(): void
  /** Arka plan noktalarından ayrı; kamera ve doğrudan tepkiler tam hızda çizilir. */
  isForegroundMoving?(): boolean
  /** false: yanıp sönen metin imleci dışında görüntü sabittir. */
  isMoving(): boolean
}

/** Aynı tohum aynı kurguyu üretir; örnekler motor belleğinde saklanır. */
export type SceneFactory = (seed: number) => Scene
