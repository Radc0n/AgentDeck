/**
 * xterm onData hem gerçek tuşları hem TUI protokolünü (odak, mouse, paste
 * sarmalayıcıları) yollar. Dikkat makinesi yalnızca gerçek yazıyı "kullanıcı
 * sordu" saysın.
 */

const FOCUS_REPORT = /^\x1b\[[IO]/
const SGR_MOUSE = /^\x1b\[<[\d;]*[Mm]/
const X10_MOUSE = /^\x1b\[M[\s\S]{3}/
const BRACKETED_PASTE_MARKER = /^\x1b\[20[01]~/
// xterm'in TUI sorgularına otomatik cevapları: DA (c), CPR (R), DSR (n),
// DECRPM ($y), OSC renk cevabı, DCS (XTVERSION / DECRQSS). Kullanıcı yazısı değil.
const CSI_REPLY = /^\x1b\[[?>=]?[\d;]*(?:[cRn]|\$y)/
const OSC_REPLY = /^\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/
const DCS_REPLY = /^\x1bP[\s\S]*?\x1b\\/

function stripProtocolPrefix(data: string): string {
  let rest = data
  let changed = true

  while (changed && rest.length > 0) {
    changed = false
    const next = rest
      .replace(FOCUS_REPORT, '')
      .replace(SGR_MOUSE, '')
      .replace(X10_MOUSE, '')
      .replace(BRACKETED_PASTE_MARKER, '')
      .replace(CSI_REPLY, '')
      .replace(OSC_REPLY, '')
      .replace(DCS_REPLY, '')

    if (next !== rest) {
      rest = next
      changed = true
    }
  }

  return rest
}

const NAV_ONLY =
  /^(?:\x1b\[[ABCDHF]|\x1b\[[56]~|\x1b\[1;[23][ABCD]|\x1b\[Z|\t|\x1b)+$/

/** Odak/mouse/paste işaretçisi değilse kullanıcı ajanı meşgul etmiş sayılır. */
export function isEngagingUserInput(data: string): boolean {
  return stripProtocolPrefix(data).length > 0
}

/**
 * Yeni tur / yeni cevap sayılacak girdi.
 * Ok/Tab/Esc seçmeli kartta gezinmedir — responseNotified sıfırlanmasın (çift ding).
 */
export function isTurnStartingInput(data: string): boolean {
  if (!isEngagingUserInput(data)) {
    return false
  }

  const rest = stripProtocolPrefix(data)
  return !NAV_ONLY.test(rest)
}
