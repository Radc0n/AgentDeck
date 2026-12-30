import { describe, expect, it } from 'vitest'
import { hiddenEdges, revealDelta, wheelToHorizontal } from './tabScroll'

const view = { left: 100, right: 500 }

describe('revealDelta', () => {
  it('görünen sekmede çubuğu oynatmaz', () => {
    expect(revealDelta(view, { left: 100, right: 200 })).toBe(0)
    expect(revealDelta(view, { left: 400, right: 500 })).toBe(0)
  })

  it('taşan sekmeyi kenarda pay bırakarak getirir', () => {
    expect(revealDelta(view, { left: 450, right: 550 })).toBe(86)
    expect(revealDelta(view, { left: 50, right: 150 })).toBe(-86)
  })

  it('görünümden geniş sekmenin başını gösterir', () => {
    expect(revealDelta(view, { left: 300, right: 900 })).toBe(200)
  })
})

describe('hiddenEdges', () => {
  it('her yönde en yakın gizli sekmeyi seçer', () => {
    const tabs = [
      { left: -200, right: -100 },
      { left: 0, right: 90 },
      { left: 200, right: 300 },
      { left: 480, right: 560 },
      { left: 600, right: 700 }
    ]
    expect(hiddenEdges(view, tabs)).toEqual({ left: 1, right: 3 })
  })

  it('noktası görünen sekmeleri saymaz', () => {
    expect(hiddenEdges(view, [{ left: 40, right: 140 }, { left: 400, right: 500 }])).toEqual({
      left: null,
      right: null
    })
  })
})

describe('wheelToHorizontal', () => {
  const wheel = { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false }

  it('dikey hareketi yataya çevirir', () => {
    expect(wheelToHorizontal({ ...wheel, deltaY: 40 })).toBe(40)
    expect(wheelToHorizontal({ ...wheel, deltaY: -3, deltaMode: 1 })).toBe(-48)
  })

  it('yatay hareketi ve zoom hareketini tarayıcıya bırakır', () => {
    expect(wheelToHorizontal({ ...wheel, deltaX: 30, deltaY: 5 })).toBe(0)
    expect(wheelToHorizontal({ ...wheel, deltaY: 40, ctrlKey: true })).toBe(0)
  })
})
