import { readFileSync, writeFileSync } from 'node:fs'

export interface DisplayBlocker {
  start: () => number
  stop: (id: number) => void
}

export interface DisplayAwake {
  isEnabled: () => boolean
  setEnabled: (enabled: boolean) => boolean
  restore: () => void
}

/**
 * Ekranın boşta kararmasını (dolayısıyla boşta uykuyu) engeller; yönetici izni
 * istemez. Engel yalnızca uygulama açıkken yaşar, bu yüzden tercih dosyada
 * tutulup açılışta yeniden uygulanır.
 */
export function createDisplayAwake(
  settingsFile: () => string,
  blocker: DisplayBlocker
): DisplayAwake {
  let blockerId: number | null = null

  const apply = (enabled: boolean): void => {
    if (enabled && blockerId === null) {
      blockerId = blocker.start()
    } else if (!enabled && blockerId !== null) {
      blocker.stop(blockerId)
      blockerId = null
    }
  }

  return {
    isEnabled: () => blockerId !== null,
    setEnabled: (enabled) => {
      writeFileSync(settingsFile(), JSON.stringify({ keepDisplayOn: enabled }))
      apply(enabled)
      return blockerId !== null
    },
    restore: () => {
      try {
        const settings: unknown = JSON.parse(readFileSync(settingsFile(), 'utf8'))
        apply((settings as { keepDisplayOn?: unknown } | null)?.keepDisplayOn === true)
      } catch {
        // Dosya yok veya bozuk: varsayılan kapalı.
      }
    }
  }
}
