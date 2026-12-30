# AgentDeck bildirim sistemi

**Tarih:** 2026-08-21
**Durum:** Çalışır · Windows ve macOS sesi main process’ten · Grok kancası AgentDeck içinde no-op
**Önem:** Kullanıcı ajan turu bitince ding duymak istiyor; oturum açılışında sessiz kalınacak.

Bu belge bilinçli tasarımı, dosya haritasını ve “tekrarlama / kendi kendine bozulma”
tuzaklarını kaydeder. Bildirim yolunu değiştirmeden önce burayı oku.

## İstenen davranış

| Durum | Rozet / toast | Ses |
|---|---|---|
| Grok (veya diğer ajan) oturumu yeni açıldı | Yok | Yok |
| Kullanıcı sordu, tur bitti, pencere/sekme odakta | Rozet yok | Ding |
| Kullanıcı sordu, tur bitti, başka yere bakıyor (AgentDeck'te başka sekme dahil) | `needsAttention` + okunana kadar kalan sessiz toast | Ding |
| Ajan yazı beklemeden devam etti (arka plan işi bitti) ve yine bitirdi | Yeni tur sayılır, yukarıdaki gibi | Ding |
| Proje sekmesi elle "okunmadı" işaretlendi | Proje açılana / okundu yapılana kadar kalan toast; uygulama açılışında yeniden çıkar | Yok |
| Grok seçmeli soru kartı (`ask_user_question`) veya onay bekliyor | Odaktaysa rozet yok | Ding |
| Aynı tur için ikinci BEL / ikinci sessizlik | Yok | Yok |
| Düz `shell` terminali BEL gönderdi | Yok | Yok |
| AgentDeck dışındaki normal Grok CLI | AgentDeck karışmaz | Grok kancası çalar |

Toast `silent: true`. Ses toast’a bırakılmaz — paketlemede Start Menu kısayolu
olmayan `win-unpacked` toast’ı sessiz veya yok.

## Neden üç katman var

1. **Grok CLI kancası** (`~/.grok/config.toml`)
   Dışarıdaki Terminal / harici Grok için. AgentDeck PTY’de kanca no-op
   (`AGENTDECK=1`). Windows kancası PowerShell SoundPlayer, macOS kancası `afplay`.
2. **AgentDeck dikkat makinesi** (`attentionMonitor.ts`)
   BEL / OSC notify, onay kartı ve idle chrome. Rozet + “bu tur çalındı” kilidi.
   3 sn sessizlik yedeği **bildirim üretmez** — düşünme/araç durakları sahte ding olur.
3. **Main-process sesi** (`attentionSound.ts`)
   Electron renderer `AudioContext` / HTMLAudio paketli uygulamada ve odak
   dışındayken güvenilir değil. Tamamlanma ding’i Windows’ta PowerShell,
   macOS’ta `afplay` ile her zaman buradan.

Çift ötmemek için: PTY ortamında `AGENTDECK=1`. Grok kancası bunu görünce
`exit 0`. Sesi yalnızca madde 3 çalar.

## Akış

```
PTY çıktısı
  → classifyPtyOutput          notify | content | activity | noise
  → stripRealBell              gerçek BEL xterm'e gitmez (OSC sonlandırıcı BEL kalır)
  → notify + ajan profili      applyCliNotify
  → content                    output (busy)
  → activity                   başlık/progress: sessizlik saati yenilenir, tur sayılmaz
  → advanceTitleSpinner        OSC 0/2 başlık spinner'ı kalktı → tur bitti (applyCliNotify)
  → 400 ms poll                evaluateAttentionTimeout (busy → idle; ding yok)
  → ring?                      playCompletionSound
       win32  → playAttentionSound()   (PowerShell SoundPlayer)
       darwin → playAttentionSound()   (afplay sistem sesi)
       diğer  → ringTerminal()         (renderer WAV)
  → needsAttention             macOS Dock rozeti = bekleyen ajan sayısı
  → needsAttention             (needsAttention bitince toast da kapanır)
                               Electron Notification (sessiz toast, "Claude 1 · proje")
                               tıklanınca FOCUS_TERMINAL → o proje + sekme açılır
  → renderer                   ATTENTION_CHANGED → sekme/proje rozeti
```

CLI notify gelmezse (Grok odak bilmez, `unfocused` varsayılanı, TERM_PROGRAM
bilinmiyor) `condition=always` BEL yolunu açar. Sessizlik tek başına ding
üretmez: ajan düşünürken veya araç çalışırken token gelmez.

Antigravity (agy) alt-screen TUI her karede sohbet + saat çizer. Bunu `content`
saymak 3 sn yedeği hiç doldurmaz; BEL de Windows native toast kadar gelmez.
Footer `? for shortcuts` (ve `esc to cancel` yoksa) ajan yanıtladıktan sonra
tur bitişi sayılır. Onay/picker chrome (`No, deny access`, `↑/↓ navigate`)
Grok kartı gibi hemen notify.

### Ajan başına tur sinyali (macOS’ta ölçüldü, 2026-10-04)

`TERM_PROGRAM=AgentDeck` bilinmeyen terminal olduğu için CLI’ların çoğu BEL /
OSC 9 göndermez. Gerçek PTY’de ölçülen işaretler:

| Ajan | BEL | Tur bitişi işareti |
|---|---|---|
| Claude Code | yok | başlık `◐◑◒◓ …` → `✳ …` |
| Codex | yok | başlık braille spinner `⠇ …` → spinner’sız başlık |
| Grok | var | braille spinner başlık + BEL (kanca `condition=always`) |
| Antigravity | yok | footer `? for shortcuts` (`esc to cancel` yokken) |
| Cursor Agent | yok | footer `Add a follow-up` (`ctrl+c to stop` yokken) |
| OpenCode | yok | **güvenilir işaret yok** — bildirim üretmez |

Başlık spinner’ı (`isSpinnerTitle`: U+2800–28FF veya U+25D0–25D3) dönerken
spinner’sız başlığa geçiş `shouldNotifyTitleComplete` ile bildirir. Busy şartı
yok: uzun düşünmede poll busy → idle indirmiş olabilir, spinner zaten kanıt.

xterm’in TUI sorgularına otomatik cevapları (DA `c`, CPR `R`, DECRPM `$y`,
OSC renk, DCS) `isTurnStartingInput` için yazı değildir. Sayılırsa oturum
açılışında `hasUserEngaged` sahte yanar ve başlık spinner’ı açılışta ding üretir.

### Toast'ın ekranda kalması (macOS)

Toast, okunmadı işaretiyle birlikte yaşar (`src/main/attentionToasts.ts`): işaret
sönünce `close()` edilir. Ekranda durup durmayacağını ise macOS belirler:
Sistem Ayarları > Bildirimler > AgentDeck stili **Kalıcı** olmalı. "Geçici" ise
banner birkaç saniyede Bildirim Merkezi'ne iner. `NSUserNotificationAlertStyle=alert`
yalnız uygulama ilk kaydolurken varsayılanı belirler; sonradan etkisi yok
(2026-12-30'da ölçüldü: plist `alert`, gerçek stil banner).

Başlık spinner'ının başlaması (`turnStart`) yeni turdur ve bildirim kilidini açar.
Yalnız `userInput` açsaydı arka plan işinden dönen ajanın bitişi sessiz kalırdı.

macOS Electron 42+ toast `UNNotification` ister: nesne GC edilirse veya imza
yoksa `failed` sessiz kalır. Toast nesnesi Set’te tutulur, `id` tekildir,
pencere arkadayken Dock bir kez zıplar. `npm run dev` imzasız `Electron.app`
olarak çalışır; toast `UNErrorDomain 1` (izin yok) ile düşer. Toast’ı
`npm run dist:mac` çıktısıyla dene — ad-hoc imzalı pakette `show` geliyor.

Seçmeli soru kartı turu **bitirmez** (`turn_complete` yok) ve resmi olay
listesinde de yok. Kart TUI’si sürekli çizildiği için 3 sn yedek de dolmaz.
`classifyPtyOutput` kart chrome’unu (`Type your answer here`, `navigate`+`copy`,
`Always allow on all sessions`) `notify` sayar — BEL olmasa da hemen ding.

Ok / Tab / Esc gezinmedir; `isTurnStartingInput` bunları yeni tur saymaz.
Aynı terminalde 1,5 sn içinde ikinci ses kesilir (j/k ile kartta dolaşırken).

## Dikkat makinesi

Dosya: `src/main/attentionMonitor.ts`

Durumlar: `idle` → `busy` → `needsAttention`.

Önemli bayraklar:

- `hasUserEngaged` — kullanıcı bu oturuma yazdı. Yazılmadan gelen BEL / çıktı yok sayılır
  (oturum-açılış bildirimi buradan kesildi).
- `responseNotified` — bu tur için ses/rozet verildi. Focus veya yeni tur
  başlatan girdi (yazı / Enter / rakam) sıfırlar; ok/Tab sıfırlamaz.
- `lastFocusAt` + `focusCooldownMs` (2,5 sn) — sekmeye dönüşteki TUI yeniden çizimi
  yeni ajan yanıtı sayılmaz.
- `suppressNotify` — bu terminale **ve** pencereye bakıyorsan rozet yok; ses yine çalar
  (`applyCliNotify.ring`).

Sabitler: `busyTimeoutMs = 3000` (yalnız busy→idle), `focusCooldownMs = 2500`.

`isAgentTerminal`: `grok` / `claude` / `cursor` / `codex` / `antigravity` / `opencode` / `custom`.
`shell` hiç bildirim üretmez.

## Grok config (kullanıcı ev dizini)

Dosya: `src/main/grokNotifications.ts`
Hedef: `%USERPROFILE%\.grok\config.toml`

Her Grok PTY spawn’ında `ensureGrokNotificationConfig()` çalışır. Config yoksa
dokunulmaz. Yazılamazsa PTY yine açılır (`try/catch` in `ipc.ts`).

İşaret satırı: `# agentdeck: grok-notify`

Eklenen blok (özet):

```toml
# agentdeck: grok-notify
[ui.notifications]
method = "bel"
condition = "always"
idle_threshold_secs = 0
events = ["turn_complete", "approval_required"]

[[ui.notifications.hooks]]
command = "... powershell ... if ($env:AGENTDECK -eq '1') { exit 0 }; SoundPlayer ..."
events = ["turn_complete", "approval_required"]
only_unfocused = false
timeout_secs = 8
```

`condition = always` zorunlu: Grok, `TERM_PROGRAM=AgentDeck` için odak takibi
yapamaz. Varsayılan `unfocused` AgentDeck içinde hiç `turn_complete` göndermez.

Birleştirme kuralları (`mergeGrokNotificationConfig`):

- Tam olarak bir `[ui.notifications]` kökü ve bu alt ağaçta
  `$env:AGENTDECK` koruması varsa dosya **aynen** kalır. Grok yorum satırını
  silerek config'i yeniden serialize etse de bu kontrol çalışır.
- Bildirim kökü yoksa blok dosya sonuna eklenir.
- Bildirim kökü eksik/eskiyse veya birden çok kez bulunuyorsa bütün
  `ui.notifications` alt ağaçları tek kanonik AgentDeck bloğuna indirilir.
- Bildirimlerden sonra gelen bağımsız TOML tabloları korunur.
- `session_ready` **eklenmez** (açılır açılmaz ding).

### Sahiplik sınırı

Birleştirme gerçek TOML parser kullanmaz; satır bazında yalnız
`ui.notifications` tablosunu ve alt tablolarını sahiplenir. Bu yüzden AgentDeck
bildirim ayarını onarırken kullanıcının aynı alt ağaçtaki özel hook'larını
kanonik AgentDeck hook'u ile değiştirir. Diğer TOML tablolarına dokunmaz.

Kullanıcı kendi bildirim hook'unu kullanacaksa AgentDeck'in Grok bildirim
entegrasyonu ayrıca ayarlanabilir hale getirilmelidir; aynı tabloya iki ayrı
`[ui.notifications]` kökü yazılamaz.

## Ses

### Windows (asıl yol)

`src/main/attentionSound.ts` → `powershell.exe -WindowStyle Hidden` →
`System.Media.SoundPlayer` + `PlaySync()`.

WAV adayları sırayla:

1. `Windows Notify System Generic.wav`
2. `Windows Notify.wav`
3. `Windows Background.wav`
4. `notify.wav`

Hiçbiri yoksa `[System.Media.SystemSounds]::Asterisk`. Spawn hatası yutulur;
uygulama düşmez. `PlaySync` çocuk süreçte; Electron’u bloklamaz.

`playCompletionSound` Windows ve macOS’ta `ringTerminal` çağırmaz. Renderer WAV
bu platformlarda tamamlanma yolunda kullanılmaz.

### macOS (asıl yol)

`src/main/attentionSound.ts` → `/usr/bin/afplay` → sistem sesi.

AIFF adayları sırayla:

1. `/System/Library/Sounds/Hero.aiff`
2. `/System/Library/Sounds/Glass.aiff`
3. `/System/Library/Sounds/Ping.aiff`
4. `/System/Library/Sounds/Tink.aiff`

`afplay -v 3` (`MAC_NOTIFY_VOLUME`) ile çalınır. Glass yumuşak ve yüksek frekanslı
olduğu için arka planda kayboluyordu; Hero 3'te net, 4'te cızırdıyor.

Hiçbiri yoksa `osascript -e beep`. Spawn hatası yutulur; uygulama düşmez.

Grok kancası (AgentDeck dışı):

```bash
/bin/bash -c 'if [ "$AGENTDECK" = "1" ]; then exit 0; fi; /usr/bin/afplay -v 3 /System/Library/Sounds/Hero.aiff'
```

Windows kancası (`$env:AGENTDECK`) macOS’ta yeniden yazılır; tersi de geçerli.

### Renderer WAV (Linux veya `TERMINAL_BELL`)

`src/renderer/src/attentionSound.ts` + `assets/attention.wav`.
İlk tık/tuş `unlockAttentionSound` (autoplay kilidi).
`useTerminalIO` `onTerminalBell` gelirse çalar.

Pencere: `autoplayPolicy: 'no-user-gesture-required'`,
`backgroundThrottling: false`. CSP `media-src 'self'`.
`agentdeck://` protokolü `.wav` için `Content-Type: audio/wav` verir.

## Ortam

`src/main/terminalEnv.ts`:

- `TERM_PROGRAM=AgentDeck`
- `AGENTDECK=1`
- `AGENTDECK_TERMINAL_ID=<id>` (`ptyManager` ekler)

Kanca `AGENTDECK` ile no-op olur. Bu değişken kalkarsa dış kanca da çalar → **çift ding**.

## Dosya haritası

| Dosya | İş |
|---|---|
| `src/main/attentionMonitor.ts` | FSM, CLI notify, odak tamamlanma |
| `src/main/attentionMonitor.test.ts` | FSM sözleşmesi |
| `src/main/ptyOutput.ts` | BEL / OSC 9 / 99 / 777; başlık-progress activity; başlık spinner; idle footer |
| `src/main/attentionToasts.ts` | toast yaşam döngüsü: göster, okununca kapat, GC'den koru |
| `src/main/attentionNotice.ts` | toast başlığı (sekme · proje), Dock rozeti metni |
| `src/main/bellDetect.ts` | `stripRealBell` — gerçek BEL xterm’e gitmez |
| `src/main/attentionSound.ts` | Windows PowerShell / macOS afplay ding |
| `src/main/grokNotifications.ts` | `config.toml` birleştirme |
| `src/main/ipc.ts` | poll, toast, `playCompletionSound`, grok spawn hook |
| `src/main/terminalEnv.ts` | `AGENTDECK=1` |
| `src/main/index.ts` | AppUserModelId, wav MIME, autoplay, throttle |
| `src/renderer/src/hooks/useAttentionSync.ts` | rozet store + ses unlock |
| `src/renderer/src/hooks/useTerminalIO.ts` | focus/input/bell IPC |
| `src/renderer/src/projectAttention.ts` | proje sekmesinde unread noktası |
| `src/renderer/src/attentionSound.ts` | renderer WAV |
| `src/shared/ipc.ts` | `TERMINAL_BELL`, `ATTENTION_CHANGED`, `FOCUS_TERMINAL`, dismiss/reset |

Test: `npx vitest run` — attention / grokNotifications / attentionSound / ptyOutput
paketleri yeşil kalmalı.

## Bilinçli tuzaklar (tekrarlama)

1. **Grok kancasının AgentDeck içinde çalacağını varsayma.** ConPTY / PTY’de
   dış kanca sessiz (`AGENTDECK=1`). Ses main process’te.
2. **`condition = unfocused` geri koyma.** AgentDeck bilinmeyen terminal;
   turn_complete hiç gelmez.
3. **`session_ready` ekleme.** Açılır açılmaz gereksiz ding.
4. **Kullanıcı yazmadan BEL’i notify sayma.** Oturum banner / TUI çizimi
   sahte bildirim üretir.
4b. **Seçmeli kartı “tur bitti” sanma.** Tur devam eder; ding `looksLikeBlockingPrompt`
   ile gelir. Grok’a `ask_user_question` olayı eklenirse bu eşleşmeyi sadeleştir.
5. **Odaklı sekmede sesi de kesme.** Rozet yok, ding var — bu ürün kararı.
6. **Toast’a ses bırakma.** `silent: true` kalsın.
7. **Main/preload değişince `npm run dev` tam kapatılıp açılsın.** HMR main’i
   yenilemez; eski süreç eski ses yolunu çalar.
8. **Yeni Grok sekmesi aç.** Eski PTY eski env / eski hook ile doğmuş olabilir.
9. **`useConptyDll` bildirim değil, paketleme düzeltmesi.** Paketli Electron’da
   node-pty `process.execPath` ile kill forklayınca ikinci AgentDeck penceresi
   açılıyordu. Bildirimle karıştırma.

## İleride bozulursa bakılacak yer

Tanı: `AGENTDECK_TRACE_ATTENTION=<dosya>` ortam değişkeni focus / userInput /
durum geçişi / notify / Dock rozeti / toast `show`-`failed` satırlarını o
dosyaya yazar (`npm run dev` main stdout’u güvenilir iletmiyor). Paketli
uygulamada: `open -n --env AGENTDECK_TRACE_ATTENTION=/tmp/attn.log dist/mac-arm64/AgentDeck.app`.

| Semptom | İlk bakış |
|---|---|
| Dış Grok öter, AgentDeck sessiz | `npm run dev` tam restart? Yeni grok sekmesi? `playAttentionSound` spawn? |
| AgentDeck + dış Grok çift öter | `AGENTDECK=1` PTY’de mi? Hook hâlâ `exit 0` mu? |
| Açılır açılmaz ding | `session_ready` config’e mi girdi? `hasUserEngaged` atlandı mı? |
| Tur ortasında erken ding | Sessizlik yedeği geri geldiyse; Grok BEL erken mi? |
| Config bozuldu | `~/.grok/config.toml` işaret / çift tablo / kuyruk silindi |
| Rozet yanıyor ses yok | Windows PowerShell / macOS afplay yolu yok; spawn error yutuluyor |
| Ses var rozet yok, bakıyorsun | Beklenen (`suppressNotify`) |
| macOS toast birkaç saniyede kayboluyor | Sistem Ayarları > Bildirimler > AgentDeck stili "Kalıcı" değil |
| macOS toast yok, ding var | İmza / UNNotification `failed`; Dock zıplaması yedek. Sistem Ayarları > Bildirimler > AgentDeck |
| Claude / Codex tur bitince sessiz | Başlık spinner glifi değişti mi? `AGENTDECK_TRACE_ATTENTION=/tmp/attn.log` ile `notify` satırı geliyor mu? |
| Yeni sekmede yazınca hiç bildirim yok | Günlükte o terminal için `userInput` var mı? Yoksa `useTerminalIO` odağı kaçırdı (focus olayı dinleyiciden önce) — onData'da `document.activeElement` kontrolü |
| Açılışta tek ding | Terminal sorgu cevabı `userInput` sayılıyor (`terminalInput.ts` CSI/OSC/DCS cevapları) |
| Antigravity tur bitince sessiz | Idle footer (`? for shortcuts`) classify edilmiyor; alt-screen saat 3 sn yedeği öldürüyor |

## Kasıtlı olarak yapılmayanlar

- Claude / Codex / Cursor için benzer CLI config yazımı yok (onların kendi
  notify’si + onay kartı / idle chrome).
- `config.toml` gerçek TOML merge değil.
- Bildirimler henüz commit/PR değil (clipboard PR ayrı, merge edildi).

Bu sistemi “CLI kendi çalsın, AgentDeck karışmasın” diye sadeleştirmek Windows
ConPTY’de sessizliğe döner. Tersi — yalnızca Grok kancası, main sessiz — aynı.
İki tarafın işbölümü bilinçli.
