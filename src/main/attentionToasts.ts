import { Notification } from 'electron'
import type { AttentionNotice } from './attentionNotice'

export interface AttentionToastEvents {
  onClick: () => void
  onFailed?: () => void
}

/**
 * Okunmamış her şey için en fazla bir toast. Toast, `clear` çağrılana (kullanıcı
 * okuyana) kadar tutulur: macOS'ta nesne GC olursa bildirim de silinir.
 *
 * Ekranda kalıp kalmayacağına macOS karar verir: Sistem Ayarları > Bildirimler >
 * AgentDeck stili "Kalıcı" olmalı. Uygulama bunu sonradan değiştiremez.
 */
export class AttentionToasts {
  private readonly toasts = new Map<string, Notification>()
  private seq = 0

  constructor(private readonly trace: (line: string) => void = () => {}) {}

  /** Bu anahtar için zaten toast varsa (kullanıcı çarpıyla kapatmış olsa da) yenisini açmaz. */
  show(key: string, notice: AttentionNotice, events: AttentionToastEvents): void {
    if (this.toasts.has(key) || !Notification.isSupported()) {
      return
    }
    this.seq += 1
    const toast = new Notification({
      id: `agentdeck-${key}-${this.seq}`,
      title: notice.title,
      body: notice.body,
      silent: true
    })
    this.toasts.set(key, toast)
    toast.once('show', () => this.trace(`toast show: ${notice.title}`))
    toast.once('failed', (_event, error) => {
      this.trace(`toast failed: ${error}`)
      events.onFailed?.()
    })
    toast.once('click', () => {
      this.trace(`toast click: ${key}`)
      events.onClick()
    })
    toast.show()
  }

  clear(key: string): void {
    const toast = this.toasts.get(key)
    if (!toast) {
      return
    }
    this.toasts.delete(key)
    toast.close()
    this.trace(`toast clear: ${key}`)
  }

  keys(): string[] {
    return [...this.toasts.keys()]
  }
}
