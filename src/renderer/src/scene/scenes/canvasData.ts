import { seededRandom, type Rect } from '../theme'

export const FRAME_W = 376
export const FRAME_H = 472
export const FRAME_GAP = 64

export type RoleId = 'design' | 'copy' | 'ux'
export type FrameArchetype = 'inbox' | 'form' | 'chart' | 'empty' | 'table' | 'pricing' | 'thread'
export type FieldKind =
  | 'heading'
  | 'subtitle'
  | 'metric'
  | 'list'
  | 'input'
  | 'button'
  | 'prop'
  | 'bubble'
  | 'tableRow'
  | 'tierItem'

export interface FieldSpec {
  readonly id: string
  readonly label: string
  readonly kind: FieldKind
  readonly role: 'design' | 'copy'
  readonly text: string
  readonly meta?: string
  readonly centered?: boolean
}

export interface ScreenBlueprint {
  readonly slug: string
  readonly title: string
  readonly badge: string
  readonly archetype: FrameArchetype
  readonly accent: string
  readonly accentLabel: string
  readonly tokenName: string
  readonly fields: readonly FieldSpec[]
}

// Kestrel uygulaması için 7 farklı yerleşime sahip 12 ekran (>2000 karakter kurgusal içerik).
export const SCREEN_BLUEPRINTS: readonly ScreenBlueprint[] = [
  {
    slug: 'overview',
    title: 'Sprint Pulse',
    badge: 'Sprint 14',
    archetype: 'chart',
    accent: '#3b69c4',
    accentLabel: 'Slate 600',
    tokenName: 'chart.series',
    fields: [
      { id: 'h1', label: 'Chart Title', kind: 'heading', role: 'copy', text: 'Weekly velocity' },
      { id: 'm1', label: 'Throughput', kind: 'metric', role: 'design', text: '94% on track', meta: 'DELIVERY' },
      { id: 'm2', label: 'Cycle Time', kind: 'metric', role: 'design', text: '1.8 days', meta: 'MEDIAN' },
      { id: 'note', label: 'Insight Row', kind: 'list', role: 'copy', text: 'Review queue dropped 22% since Tuesday', meta: 'Trend' },
      { id: 'btn', label: 'Primary CTA', kind: 'button', role: 'design', text: 'Share report' },
      { id: 'prop', label: 'Bar Radius', kind: 'prop', role: 'design', text: '4px · 8pt grid' }
    ]
  },
  {
    slug: 'triage',
    title: 'Inbox Triage',
    badge: '6 unread',
    archetype: 'inbox',
    accent: '#3f7d5c',
    accentLabel: 'Sage 600',
    tokenName: 'list.row',
    fields: [
      { id: 'q', label: 'Search Filter', kind: 'input', role: 'copy', text: 'is:open label:craft', meta: 'Filter' },
      { id: 'h1', label: 'Queue Title', kind: 'heading', role: 'copy', text: 'Incoming team requests' },
      { id: 'r1', label: 'Thread 1', kind: 'list', role: 'copy', text: 'Keyboard shortcut map for table view', meta: 'Nora · 4m' },
      { id: 'r2', label: 'Thread 2', kind: 'list', role: 'copy', text: 'Export weekly digest as crisp PDF', meta: 'Soren · 18m' },
      { id: 'r3', label: 'Thread 3', kind: 'list', role: 'copy', text: 'Verify offline cache hydration state', meta: 'Talia · 1h' },
      { id: 'btn', label: 'Assign CTA', kind: 'button', role: 'design', text: 'Assign selected' },
      { id: 'prop', label: 'Row Padding', kind: 'prop', role: 'design', text: '12px · Compact' }
    ]
  },
  {
    slug: 'schedule',
    title: 'Quiet Hours',
    badge: 'Defaults',
    archetype: 'form',
    accent: '#3b69c4',
    accentLabel: 'Slate 600',
    tokenName: 'input.field',
    fields: [
      { id: 'h1', label: 'Settings Title', kind: 'heading', role: 'copy', text: 'Focus window rules' },
      { id: 'sub', label: 'Helper Copy', kind: 'subtitle', role: 'copy', text: 'Protect uninterrupted maker blocks across zones' },
      { id: 'f1', label: 'Window Input', kind: 'input', role: 'copy', text: 'Tue – Thu, 09:30 to 13:00', meta: 'Deep work window' },
      { id: 'f2', label: 'Digest Input', kind: 'input', role: 'copy', text: 'Morning 09:00 and Afternoon 16:30', meta: 'Summary delivery' },
      { id: 'r1', label: 'Bypass Rule', kind: 'list', role: 'copy', text: 'Urgent release alerts bypass quiet hours', meta: 'Active' },
      { id: 'btn', label: 'Save CTA', kind: 'button', role: 'design', text: 'Save cadence' },
      { id: 'prop', label: 'Input Radius', kind: 'prop', role: 'design', text: '6px · Stone' }
    ]
  },
  {
    slug: 'onboard',
    title: 'Welcome Flow',
    badge: 'Empty State',
    archetype: 'empty',
    accent: '#3b69c4',
    accentLabel: 'Slate 600',
    tokenName: 'empty.frame',
    fields: [
      { id: 'h1', label: 'Hero Heading', kind: 'heading', role: 'copy', text: 'Start a calm workspace', centered: true },
      { id: 'sub', label: 'Empty Copy', kind: 'subtitle', role: 'copy', text: 'Import starter templates or begin from a clean canvas', centered: true },
      { id: 'btn', label: 'Start CTA', kind: 'button', role: 'design', text: 'Create first board', centered: true },
      { id: 'tip', label: 'Checklist Tip', kind: 'list', role: 'copy', text: 'Invite collaborators by role or link', meta: 'Step 1/3' },
      { id: 'prop', label: 'Canvas Tone', kind: 'prop', role: 'design', text: '#D8DCE2 · Calm' }
    ]
  },
  {
    slug: 'tokens',
    title: 'Design Tokens',
    badge: 'v1.8',
    archetype: 'table',
    accent: '#3b69c4',
    accentLabel: 'Slate 600',
    tokenName: 'color.surface',
    fields: [
      { id: 'h1', label: 'Table Heading', kind: 'heading', role: 'copy', text: 'Surface & ink tokens' },
      { id: 'sub', label: 'Table Subcopy', kind: 'subtitle', role: 'copy', text: 'Calibrated low-glare stone palette for dark desktops' },
      { id: 't1', label: 'Token Row 1', kind: 'tableRow', role: 'design', text: 'surface.base  ·  #D8DCE2', meta: 'AA 7.4' },
      { id: 't2', label: 'Token Row 2', kind: 'tableRow', role: 'design', text: 'surface.card  ·  #E4E7EC', meta: 'AA 8.1' },
      { id: 't3', label: 'Token Row 3', kind: 'tableRow', role: 'design', text: 'accent.slate  ·  #3B69C4', meta: 'AA 5.2' },
      { id: 'btn', label: 'Sync CTA', kind: 'button', role: 'design', text: 'Sync to library' },
      { id: 'prop', label: 'Scale Unit', kind: 'prop', role: 'design', text: '4px · Baseline' }
    ]
  },
  {
    slug: 'billing',
    title: 'Plan & Seats',
    badge: 'Annual',
    archetype: 'pricing',
    accent: '#a3712a',
    accentLabel: 'Ochre 600',
    tokenName: 'tier.card',
    fields: [
      { id: 'h1', label: 'Pricing Title', kind: 'heading', role: 'copy', text: 'Workspace plans' },
      { id: 'sub', label: 'Billing Copy', kind: 'subtitle', role: 'copy', text: 'Predictable seat pricing with annual lock' },
      { id: 'price', label: 'Studio Price', kind: 'metric', role: 'design', text: '$24 / seat', meta: 'STUDIO' },
      { id: 'f1', label: 'Tier Perk 1', kind: 'tierItem', role: 'copy', text: 'Unlimited boards' },
      { id: 'f2', label: 'Tier Perk 2', kind: 'tierItem', role: 'copy', text: 'SSO & audit log' },
      { id: 'btn', label: 'Upgrade CTA', kind: 'button', role: 'design', text: 'Choose Studio' },
      { id: 'note', label: 'Seat Summary', kind: 'subtitle', role: 'copy', text: '18 of 25 seats allocated · renews Dec 01' },
      { id: 'prop', label: 'Card Stroke', kind: 'prop', role: 'design', text: '1.5px · Ochre' }
    ]
  },
  {
    slug: 'review',
    title: 'Design Review',
    badge: '3 replies',
    archetype: 'thread',
    accent: '#6d58b5',
    accentLabel: 'Iris 600',
    tokenName: 'thread.item',
    fields: [
      { id: 'h1', label: 'Thread Title', kind: 'heading', role: 'copy', text: 'November craft review' },
      { id: 'b1', label: 'Comment 1', kind: 'bubble', role: 'copy', text: 'Softened the stone cards so evening sessions never glare.', meta: 'Nora · 09:42' },
      { id: 'b2', label: 'Comment 2', kind: 'bubble', role: 'copy', text: 'Table row density reads great at 1500px and compact widths.', meta: 'Soren · 09:46' },
      { id: 'b3', label: 'Comment 3', kind: 'bubble', role: 'copy', text: 'Approved for v2.4 staging once focus rings match tokens.', meta: 'Talia · 09:51' },
      { id: 'reply', label: 'Reply Draft', kind: 'input', role: 'copy', text: 'Updated focus ring token to 2px slate', meta: 'Reply to thread' },
      { id: 'btn', label: 'Send CTA', kind: 'button', role: 'design', text: 'Post reply' },
      { id: 'prop', label: 'Bubble Radius', kind: 'prop', role: 'design', text: '10px · Thread' }
    ]
  },
  {
    slug: 'deploy',
    title: 'Rollout Check',
    badge: 'Canary 25%',
    archetype: 'chart',
    accent: '#3f7d5c',
    accentLabel: 'Sage 600',
    tokenName: 'deploy.gate',
    fields: [
      { id: 'h1', label: 'Rollout Title', kind: 'heading', role: 'copy', text: 'Desktop canary health' },
      { id: 'm1', label: 'Crash-Free', kind: 'metric', role: 'design', text: '99.96%', meta: 'STABILITY' },
      { id: 'm2', label: 'Cold Boot', kind: 'metric', role: 'design', text: '240 ms', meta: 'STARTUP' },
      { id: 'note', label: 'Gate Status', kind: 'list', role: 'copy', text: 'Signed macOS & Windows bundles verified', meta: 'Ready' },
      { id: 'btn', label: 'Promote CTA', kind: 'button', role: 'design', text: 'Promote to 50%' },
      { id: 'prop', label: 'Gate Accent', kind: 'prop', role: 'design', text: '#3F7D5C · Sage' }
    ]
  },
  {
    slug: 'audit',
    title: 'Access Log',
    badge: 'Policy',
    archetype: 'inbox',
    accent: '#3b69c4',
    accentLabel: 'Slate 600',
    tokenName: 'audit.entry',
    fields: [
      { id: 'q', label: 'Audit Query', kind: 'input', role: 'copy', text: 'actor:studio range:30d', meta: 'Search events' },
      { id: 'h1', label: 'Log Heading', kind: 'heading', role: 'copy', text: 'Recent security events' },
      { id: 'r1', label: 'Event 1', kind: 'list', role: 'copy', text: 'Editor role granted on design library', meta: 'Kira · 12m' },
      { id: 'r2', label: 'Event 2', kind: 'list', role: 'copy', text: 'Build runner token rotated cleanly', meta: 'Rami · 2h' },
      { id: 'r3', label: 'Event 3', kind: 'list', role: 'copy', text: 'Retention policy locked at 90 days', meta: 'Milo · 5h' },
      { id: 'btn', label: 'Export CTA', kind: 'button', role: 'design', text: 'Export CSV' },
      { id: 'prop', label: 'Row Height', kind: 'prop', role: 'design', text: '54px · Dense' }
    ]
  },
  {
    slug: 'feedback',
    title: 'Research Notes',
    badge: '9 calls',
    archetype: 'table',
    accent: '#6d58b5',
    accentLabel: 'Iris 600',
    tokenName: 'study.row',
    fields: [
      { id: 'h1', label: 'Study Heading', kind: 'heading', role: 'copy', text: 'Interview synthesis' },
      { id: 'sub', label: 'Study Context', kind: 'subtitle', role: 'copy', text: 'Recurring themes from nine studio sessions' },
      { id: 't1', label: 'Theme 1', kind: 'tableRow', role: 'copy', text: 'Side-by-side variants cut switching', meta: '8 / 9' },
      { id: 't2', label: 'Theme 2', kind: 'tableRow', role: 'copy', text: 'Inline spec badges clarify spacing', meta: '7 / 9' },
      { id: 't3', label: 'Theme 3', kind: 'tableRow', role: 'copy', text: 'Muted stone prevents desktop glare', meta: '9 / 9' },
      { id: 'btn', label: 'Digest CTA', kind: 'button', role: 'design', text: 'Share digest' },
      { id: 'prop', label: 'Line Height', kind: 'prop', role: 'design', text: '1.45 · Body' }
    ]
  },
  {
    slug: 'kit',
    title: 'Component Kit',
    badge: 'Library',
    archetype: 'empty',
    accent: '#a3712a',
    accentLabel: 'Ochre 600',
    tokenName: 'ui.kit',
    fields: [
      { id: 'h1', label: 'Kit Heading', kind: 'heading', role: 'copy', text: 'Publish shared variants', centered: true },
      { id: 'sub', label: 'Kit Subcopy', kind: 'subtitle', role: 'copy', text: 'Bundle buttons, forms, and stone tokens in one package', centered: true },
      { id: 'btn', label: 'Publish CTA', kind: 'button', role: 'design', text: 'Publish kit v1.8', centered: true },
      { id: 'tip', label: 'Coverage Row', kind: 'list', role: 'copy', text: '28 verified primitives across 4 states', meta: '100% AA' },
      { id: 'prop', label: 'Focus Ring', kind: 'prop', role: 'design', text: '2px · #A3712A' }
    ]
  },
  {
    slug: 'prefs',
    title: 'Team Defaults',
    badge: 'Workspace',
    archetype: 'form',
    accent: '#3f7d5c',
    accentLabel: 'Sage 600',
    tokenName: 'prefs.form',
    fields: [
      { id: 'h1', label: 'Prefs Heading', kind: 'heading', role: 'copy', text: 'Workspace defaults' },
      { id: 'sub', label: 'Prefs Subcopy', kind: 'subtitle', role: 'copy', text: 'Baseline naming and export settings for new projects' },
      { id: 'f1', label: 'Prefix Input', kind: 'input', role: 'copy', text: 'KSL — Kestrel Studio', meta: 'Project key prefix' },
      { id: 'f2', label: 'Export Input', kind: 'input', role: 'copy', text: '2x PNG + SVG tokens bundle', meta: 'Default export preset' },
      { id: 'r1', label: 'Auto Sync', kind: 'list', role: 'copy', text: 'Publish token updates on main branch', meta: 'Enabled' },
      { id: 'btn', label: 'Apply CTA', kind: 'button', role: 'design', text: 'Apply defaults' },
      { id: 'prop', label: 'Field Gap', kind: 'prop', role: 'design', text: '10px · Stack' }
    ]
  }
]

const VARIANT_TAGS = ['Core', 'Compact', 'Refined', 'V2'] as const

export function buildBlueprintDeck(seed: number): ScreenBlueprint[] {
  const rand = seededRandom(seed ^ 0x51a7c3)
  const pool = [...SCREEN_BLUEPRINTS]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const tmp = pool[i]
    pool[i] = pool[j]
    pool[j] = tmp
  }
  // Aynı yerleşime sahip iki ekranı yan yana düşürme.
  for (let i = 1; i < pool.length; i++) {
    if (pool[i].archetype !== pool[i - 1].archetype) continue
    for (let j = i + 1; j < pool.length; j++) {
      if (pool[j].archetype !== pool[i - 1].archetype) {
        const tmp = pool[i]
        pool[i] = pool[j]
        pool[j] = tmp
        break
      }
    }
  }
  return pool
}

export function variantLabel(cycle: number): string {
  return VARIANT_TAGS[cycle % VARIANT_TAGS.length]
}

// Her ekran yerleşimi için bileşen kutularını tam geometrisine göre hesaplar.
export function computeFieldRects(blueprint: ScreenBlueprint): Rect[] {
  const pad = 20
  const fullW = FRAME_W - pad * 2
  const halfW = (fullW - 12) / 2

  switch (blueprint.archetype) {
    case 'chart':
      return [
        { x: pad, y: 64, width: 204, height: 28 }, // heading (sağda 7D/30D/90D var)
        { x: pad, y: 236, width: halfW, height: 58 }, // metric A
        { x: pad + halfW + 12, y: 236, width: halfW, height: 58 }, // metric B
        { x: pad, y: 306, width: fullW, height: 48 }, // insight row
        { x: pad + 132, y: FRAME_H - 54, width: fullW - 132, height: 34 }, // CTA
        { x: pad, y: FRAME_H - 94, width: fullW, height: 28 } // prop
      ]

    case 'inbox':
      return [
        { x: pad, y: 64, width: fullW, height: 32 }, // search filter input
        { x: pad, y: 108, width: fullW, height: 26 }, // heading
        { x: pad, y: 144, width: fullW, height: 56 }, // row 1
        { x: pad, y: 208, width: fullW, height: 56 }, // row 2
        { x: pad, y: 272, width: fullW, height: 56 }, // row 3
        { x: pad + 132, y: FRAME_H - 54, width: fullW - 132, height: 34 }, // CTA
        { x: pad, y: FRAME_H - 94, width: fullW, height: 28 } // prop
      ]

    case 'form':
      return [
        { x: pad, y: 64, width: fullW, height: 28 }, // heading
        { x: pad, y: 96, width: fullW, height: 20 }, // subtitle
        { x: pad, y: 126, width: fullW, height: 58 }, // input 1
        { x: pad, y: 194, width: fullW, height: 58 }, // input 2
        { x: pad, y: 312, width: fullW, height: 44 }, // toggle card active rule row
        { x: pad + 132, y: FRAME_H - 54, width: fullW - 132, height: 34 }, // CTA
        { x: pad, y: FRAME_H - 94, width: fullW, height: 28 } // prop
      ]

    case 'empty':
      return [
        { x: pad + 12, y: 224, width: fullW - 24, height: 28 }, // centered heading
        { x: pad + 12, y: 256, width: fullW - 24, height: 22 }, // centered subtitle
        { x: pad + 56, y: 292, width: fullW - 112, height: 36 }, // centered primary CTA
        { x: pad, y: 348, width: fullW, height: 48 }, // checklist row
        { x: pad, y: FRAME_H - 54, width: fullW, height: 28 } // prop bar at bottom
      ]

    case 'table':
      return [
        { x: pad, y: 64, width: fullW, height: 28 }, // heading
        { x: pad, y: 96, width: fullW, height: 20 }, // subtitle
        { x: pad + 1, y: 162, width: fullW - 2, height: 44 }, // table row 1
        { x: pad + 1, y: 208, width: fullW - 2, height: 44 }, // table row 2
        { x: pad + 1, y: 254, width: fullW - 2, height: 44 }, // table row 3
        { x: pad + 132, y: FRAME_H - 54, width: fullW - 132, height: 34 }, // CTA
        { x: pad, y: FRAME_H - 94, width: fullW, height: 28 } // prop
      ]

    case 'pricing': {
      const rightCardX = pad + halfW + 12
      return [
        { x: pad, y: 64, width: 204, height: 28 }, // heading
        { x: pad, y: 96, width: fullW, height: 20 }, // subtitle
        { x: rightCardX + 12, y: 164, width: halfW - 24, height: 44 }, // price inside Studio card
        { x: rightCardX + 12, y: 218, width: halfW - 24, height: 28 }, // perk 1
        { x: rightCardX + 12, y: 250, width: halfW - 24, height: 28 }, // perk 2
        { x: rightCardX + 12, y: 306, width: halfW - 24, height: 32 }, // CTA inside Studio card
        { x: pad, y: 372, width: fullW, height: 22 }, // seat summary note
        { x: pad, y: FRAME_H - 54, width: fullW, height: 28 } // prop
      ]
    }

    case 'thread':
      return [
        { x: pad, y: 64, width: 230, height: 28 }, // heading (sağda avatarlar var)
        { x: pad, y: 106, width: fullW - 28, height: 58 }, // bubble 1
        { x: pad + 28, y: 174, width: fullW - 28, height: 58 }, // bubble 2
        { x: pad, y: 242, width: fullW - 28, height: 58 }, // bubble 3
        { x: pad, y: 316, width: fullW, height: 58 }, // reply composer input
        { x: pad + 216, y: FRAME_H - 54, width: fullW - 216, height: 34 }, // compact Send CTA
        { x: pad, y: FRAME_H - 51, width: 202, height: 28 } // prop left of Send
      ]
  }
}
