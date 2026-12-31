# AgentDeck

Çoklu terminal masaüstü uygulaması. Projeleri sekmelerde tutar, her projede birden fazla
gömülü terminal açar (xterm + node-pty / ConPTY) ve bir terminal ilgi istediğinde haber verir.

Windows x64 ve macOS Apple Silicon (arm64) için aynı sürüm.

## Kurulum

Gereken tek şey Node.js (20 veya üstü; 22.14 ile test edildi). Visual Studio ya da
Xcode build tools gerekmez — `node-pty` hazır derlenmiş binary ile gelir.

### Windows

```powershell
npm install
npm run dist:dir
```

Sonra uygulamayı aç:

```text
dist\win-unpacked\AgentDeck.exe
```

İstersen bu exe'ye masaüstü kısayolu oluştur. Kod değiştikçe `npm run dist:dir` komutunu
tekrar çalıştırman yeterli.

> Uygulamayı kendi makinende derlediğin için Windows SmartScreen uyarısı çıkmaz. Hazır
> indirilen bir installer'da çıkardı — sebebi imza değil, indirilen dosyaya eklenen
> "Mark of the Web" damgası.

### macOS

```bash
npm install
npm run dist:mac
open dist/mac-arm64/AgentDeck.app
```

`dist:mac` electron-builder fuse'larından sonra uygulamayı imzalar (varsa Apple
Development sertifikasıyla, yoksa ad-hoc). Fuse
imzayı bozduğu için bu adım olmadan macOS uygulamayı SIGKILL ile öldürür.

## Kapak kapalıyken uyanık kalma (macOS)

Bu ayar ilk kullanımda yönetici şifresi ister ve `/etc/sudoers.d/agentdeck-sleep` dosyasını
yazar. Dosya, kullanıcının yalnızca `pmset -a disablesleep 0` ve `1` komutlarını şifresiz
çalıştırmasına izin verir. Uygulamayı silmek bu dosyayı ve ayarı geri almaz; kaldırmak için:

```bash
sudo pmset -a disablesleep 0
sudo rm /etc/sudoers.d/agentdeck-sleep
```

## Windows'ta farklar

- Sekme adı eşitlemesi ve ajan skill'leri için Git for Windows gerekir.
- Skill'lerden Logo Creator ve Review Security yalnız macOS'ta kurulur.
- "Kapak kapalıyken de çalışsın" güç planındaki kapak eylemini ve boşta uykuyu kapatır; yönetici
  izni istemez, kapatınca eski değerleri geri yazar.

## Ajan skill'leri

`skills/` klasöründeki Terminal Manager, Logo Creator, Artifact Planner, Review Legal ve
Review Security uygulamayla birlikte gelir. İlk açılışta bir kez sorulur; onaylarsan
`~/.claude/skills` (Codex varsa `~/.codex/skills`) altına kopyalanır. Sonradan Ayarlar
menüsünden de kurulabilir.

- Sende aynı adlı skill varsa dokunulmaz. Elle değiştirdiğin dosyalar güncellenmez.
- Terminal Manager'ın dosya yazan ajanları izin sormadan çalışır
  (`--dangerously-skip-permissions` ve karşılıkları) ve senin kotanı kullanır.
- Gerekenler: `python3` ve kullanacağın CLI'lar (`claude`, `codex`, `agy`). Logo Creator
  ayrıca Xcode Command Line Tools ister.
- Kaldırmak için ilgili klasörü `~/.claude/skills` altından sil.

## Geliştirme

```bash
npm run dev        # hot reload ile geliştirme modu
npm run typecheck  # TypeScript kontrolü
npm test           # testler (vitest)
```

## Diğer dokümanlar

- [`documents/setup-ve-guncelleme.md`](documents/setup-ve-guncelleme.md) — installer üretme,
  sürüm artırma, ikon değiştirme, sorun giderme
- [`documents/windows-guvenli-build.md`](documents/windows-guvenli-build.md) — imzalı release
  ve kod imzalama sertifikası
- [`documents/bildirim-sistemi.md`](documents/bildirim-sistemi.md) — tamamlanma ding'i,
  Grok kancası, Windows/macOS ses yolları

## Lisans ve markalar

Kod [MIT lisansı](LICENSE) ile dağıtılır. `skills/review_security/vendor/` altındaki üçüncü
taraf içerik kendi lisanslarıyla gelir (bkz. oradaki `SOURCES.md`; Trail of Bits bölümü
CC BY-SA 4.0). Claude, Codex, Cursor, Grok, Antigravity, OpenCode
ve diğer ürün adları ile logoları sahiplerinin markalarıdır ve MIT lisansının kapsamında
değildir. AgentDeck bu şirketlerle bağlantılı değildir.
