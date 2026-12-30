/** Son görünür satırlardaki etkileşim yapısını tanır; düz yazıdaki soru sözcükleri yetmez. */
export function terminalQuestion(visibleRows: readonly string[]): boolean {
  const rows = visibleRows.slice(-30).map(row =>
    row.trim().replace(/^[│┃║]\s?/, '').replace(/\s?[│┃║]$/, '').trim()
  )
  while (rows.length && /^[\s─━═└┘┌┐╰╯╭╮│┃║]*$/.test(rows[rows.length - 1])) rows.pop()
  const bottom = rows.slice(-8)
  const footer = /^(?:Press enter to confirm or esc to cancel\.?|Esc to cancel\s*[·•]\s*Tab to amend(?:\s*[·•].*)?|Enter to select\s*[·•].*\bEsc to cancel|↑\/↓ navigate\s*(?:[·•]\s*y copy|\[y\] confirm)|(?:z\s*\(o\)\s*)?Type your answer here)$/i
  if (footer.test(bottom.at(-1) ?? '')) return true

  const tail = rows.slice(-14)
  const choice = /^(?:[❯›>]\s*)?(?:\d+[.)]\s+.+|(?:Yes|No)(?:[,.:]\s*.*)?)$/i
  const selected = /^[❯›>]\s*(?:\d+[.)]\s+|(?:Yes|No)\b)/i
  const choices = tail.filter(row => choice.test(row))
  if (choices.length < 2 || !tail.some(row => selected.test(row))) return false
  const lastChoice = tail.findLastIndex(row => choice.test(row))
  const hints = /^(?:Esc to cancel(?:\s*[·•].*)?|Enter to select(?:\s*[·•].*)?|Press (?:enter|Enter) to (?:select|confirm)(?:.*)|Use (?:arrow keys|↑\/↓) to (?:select|navigate)(?:.*))$/i
  if (tail.slice(lastChoice + 1).some(row => row && !hints.test(row) && !/^[─━═└┘┌┐╰╯╭╮│┃║]+$/.test(row))) return false
  const heading = /^(?:Do you want to (?:proceed|make this edit\b.*)|Would you like to run the following command|Allow\b.*|Apply\b.*|Approve\b.*).*\?$/i
  const question = rows.some((row, index) =>
    [1, 2, 3].some(count => heading.test(rows.slice(index, index + count).join(' ').trim())) ||
    /^(?:Yes, allow access|No, deny access|Yes, and always allow(?:\b.*)?)$/i.test(row.replace(/^[❯›>]\s*(?:\d+[.)]\s*)?/, ''))
  )
  return question || choices.some(row => /^(?:[❯›>]\s*)?(?:\d+[.)]\s*)?(?:Yes|No)\b/i.test(row))
}
