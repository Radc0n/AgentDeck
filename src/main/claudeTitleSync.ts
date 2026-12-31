import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, writeFileSync } from 'fs'
import { isAbsolute, join } from 'path'

const MAX_TITLE_LENGTH = 200
/** Claude adı konuşma kaydına sık sık yeniden yazar; kaydın sonuna bakmak yeter. */
const TRANSCRIPT_TAIL_BYTES = 64 * 1024
/** Pencere başlığı değişince adın konuşma kaydına yazılması için tanınan süre */
const CHECK_DELAY_MS = 800
const OSC_TITLE_PATTERN = /\x1b\][02];([^\x07\x1b]*)/g

interface TrackedTerminal {
  /** Pencere başlığı, baştaki dönen simge olmadan */
  windowTitle: string | null
  /** Konuşma kaydında en son görülen ad */
  seenTitle: string | null
  /** Sekmeden gönderilen, kayıtta henüz görülmemiş ad */
  sentTitle: string | null
  timer: ReturnType<typeof setTimeout> | null
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** Claude Code Windows'ta hook'ları Git Bash ile çalıştırır. */
function hasGitBash(): boolean {
  return [process.env.ProgramFiles, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')]
    .some((root) => !!root && existsSync(join(root, 'Git', 'bin', 'bash.exe')))
}

/**
 * Yalnızca AgentDeck'in açtığı Claude'a `--settings` ile verilen hook'lar; kullanıcının
 * genel ayarına yazılmaz.
 * - SessionStart: konuşma kaydının yolunu bırakır (`/rename`'i okuyabilmek için).
 * - UserPromptSubmit: bekleyen sekme adını Claude'a bir kez verir ve dosyayı siler.
 */
export function buildClaudeHookSettings(dir: string): object {
  const fileFor = (suffix: string): string =>
    // Git Bash C:/... biçimini anlar, ters eğik çizgiyi kaçış sayabilir
    `${shellQuote(`${dir.replace(/\\/g, '/')}/`)}"$AGENTDECK_TERMINAL_ID".${suffix}`
  const hook = (command: string): object[] => [{ hooks: [{ type: 'command', command }] }]
  return {
    hooks: {
      SessionStart: hook(`cat > ${fileFor('session.json')}`),
      UserPromptSubmit: hook(
        `cat > /dev/null; f=${fileFor('title.json')}; if [ -f "$f" ]; then cat "$f"; rm -f "$f"; fi`
      )
    }
  }
}

export function normalizeSessionTitle(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  // eslint-disable-next-line no-control-regex
  const title = value.replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH)
  return title || null
}

/** Kullanıcının verdiği son ad. Claude'un kendi ürettiği başlıklar (`ai-title`) sayılmaz. */
export function lastCustomTitle(transcript: string): string | null {
  const lines = transcript.split('\n')
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (!lines[i].includes('"custom-title"')) {
      continue
    }
    try {
      const entry = JSON.parse(lines[i]) as { type?: unknown; customTitle?: unknown }
      if (entry.type === 'custom-title') {
        return normalizeSessionTitle(entry.customTitle)
      }
    } catch {
      // Kuyruğun başındaki yarım satır
    }
  }
  return null
}

/** Çıktıdaki son pencere başlığı; çalışırken dönen simge farkı atılır. */
export function lastWindowTitle(data: string): string | null {
  const title = [...data.matchAll(OSC_TITLE_PATTERN)].at(-1)?.[1]
  return title === undefined ? null : title.replace(/^[^\p{L}\p{N}]+/u, '')
}

function readTail(path: string): string {
  const fd = openSync(path, 'r')
  try {
    const { size } = fstatSync(fd)
    const length = Math.min(size, TRANSCRIPT_TAIL_BYTES)
    const buffer = Buffer.alloc(length)
    readSync(fd, buffer, 0, length, size - length)
    return buffer.toString('utf8')
  } finally {
    closeSync(fd)
  }
}

/** Sekme adı ile Claude oturum adını iki yönde eşitler. Terminale hiçbir şey yazmaz. */
export class ClaudeTitleSync {
  private readonly terminals = new Map<string, TrackedTerminal>()
  private leftoversCleared = false

  constructor(
    private readonly resolveDir: () => string,
    private readonly onSessionTitle: (terminalId: string, title: string) => void,
    private readonly platform: NodeJS.Platform = process.platform,
    private readonly gitBashAvailable: () => boolean = hasGitBash
  ) {}

  /** Claude'a verilecek ayar dosyasının yolu; eşitleme kurulamazsa null (Claude yine açılır). */
  prepare(terminalId: string): string | null {
    // Hook komutları POSIX kabuğu ister; Git Bash'siz Windows'ta eşitleme kurulmaz.
    if (this.platform === 'win32' && !this.gitBashAvailable()) {
      return null
    }
    try {
      const dir = this.resolveDir()
      if (!this.leftoversCleared) {
        // Önceki açılıştan kalanlar; o terminaller uygulamayla birlikte kapandı
        rmSync(dir, { recursive: true, force: true })
        this.leftoversCleared = true
      }
      mkdirSync(dir, { recursive: true })
      const settingsPath = join(dir, 'settings.json')
      writeFileSync(settingsPath, JSON.stringify(buildClaudeHookSettings(dir), null, 2))
      this.forget(terminalId)
      this.terminals.set(terminalId, {
        windowTitle: null,
        seenTitle: null,
        sentTitle: null,
        timer: null
      })
      return settingsPath
    } catch (error) {
      console.error('Claude ad eşitlemesi kurulamadı:', error)
      return null
    }
  }

  /** Sekme adı değişti: Claude yeni adı bir sonraki mesajda alır. */
  setTitle(terminalId: string, label: string): void {
    const terminal = this.terminals.get(terminalId)
    const sessionTitle = normalizeSessionTitle(label)
    if (!terminal || !sessionTitle) {
      return
    }
    const path = this.filePath(terminalId, 'title.json')
    const output = { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', sessionTitle } }
    // Hook yarım dosya okumasın
    writeFileSync(`${path}.tmp`, JSON.stringify(output))
    renameSync(`${path}.tmp`, path)
    terminal.sentTitle = sessionTitle
  }

  /** Pencere başlığının değişmesi, konuşma kaydına bakmak için yalnızca bir işarettir. */
  handleOutput(terminalId: string, data: string): void {
    const terminal = this.terminals.get(terminalId)
    if (!terminal || !data.includes('\x1b]')) {
      return
    }
    const windowTitle = lastWindowTitle(data)
    if (windowTitle === null || windowTitle === terminal.windowTitle) {
      return
    }
    terminal.windowTitle = windowTitle
    if (terminal.timer) {
      clearTimeout(terminal.timer)
    }
    terminal.timer = setTimeout(() => {
      terminal.timer = null
      this.checkSessionTitle(terminalId, terminal)
    }, CHECK_DELAY_MS)
  }

  forget(terminalId: string): void {
    const terminal = this.terminals.get(terminalId)
    if (!terminal) {
      return
    }
    if (terminal.timer) {
      clearTimeout(terminal.timer)
    }
    this.terminals.delete(terminalId)
    rmSync(this.filePath(terminalId, 'session.json'), { force: true })
    rmSync(this.filePath(terminalId, 'title.json'), { force: true })
  }

  private checkSessionTitle(terminalId: string, terminal: TrackedTerminal): void {
    const title = this.readSessionTitle(terminalId)
    if (!title || title === terminal.seenTitle) {
      return
    }
    terminal.seenTitle = title
    if (title === terminal.sentTitle) {
      terminal.sentTitle = null
      return
    }
    // Ad Claude'da değişti; bekleyen eski sekme adı onu sonraki mesajda ezmesin
    rmSync(this.filePath(terminalId, 'title.json'), { force: true })
    terminal.sentTitle = null
    this.onSessionTitle(terminalId, title)
  }

  private readSessionTitle(terminalId: string): string | null {
    try {
      const raw = readFileSync(this.filePath(terminalId, 'session.json'), 'utf8')
      const path = (JSON.parse(raw) as { transcript_path?: unknown }).transcript_path
      if (typeof path !== 'string' || !isAbsolute(path) || !path.endsWith('.jsonl')) {
        return null
      }
      return lastCustomTitle(readTail(path))
    } catch {
      // Oturum henüz başlamadı ya da konuşma kaydı daha yazılmadı
      return null
    }
  }

  private filePath(terminalId: string, suffix: string): string {
    return join(this.resolveDir(), `${terminalId}.${suffix}`)
  }
}
