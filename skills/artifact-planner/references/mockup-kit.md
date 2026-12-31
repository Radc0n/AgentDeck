# Mockup kiti

Seçeneklerin `mock` alanı düz HTML'dir ve şablonun hazır sınıflarıyla yazılır. Kendi CSS'ini, `<style>`, `<script>`, `on…=` özniteliği ekleme (build.py reddeder). Tek tek ayar gerekiyorsa `style="--w:60%"` gibi CSS değişkenleri ya da küçük satır içi `style` yeterli.

Amaç: her seçenek **aynı ekranı** göstersin, yalnızca tartışılan şey değişsin. Böylece kullanıcı farkı bir bakışta görür. Tartışılan öğeyi `m-hl` ile çiz (turuncu kesikli çerçeve), gerekirse `m-pin` ile küçük bir etiket koy.

## iPhone çerçevesi

```html
<div class="phone">            <!-- durum çubuğu (9:41, pil) otomatik eklenir; koyu ekran: class="phone dark" -->
  <div class="m-nav">…</div>   <!-- üst çubuk -->
  <div class="m-body">…</div>  <!-- içerik; flex sütun, 6px aralık -->
  <div class="m-bar">…</div>   <!-- alttaki sabit çubuk (oynatıcı vb.) -->
  <!-- üst katmanlar: m-dim, m-sheet, m-menu, m-fab, m-toast (absolute) -->
</div>
```

Telefonun vurgu rengi `plan.mockAccent` (uygulamanın kendi AccentColor'ı). Projenin gerçek ekranına bak ve onu çiz: üst çubuktaki gerçek butonlar, gerçek başlık, gerçek alt çubuk.

## Simgeler

`<i data-i="ad"></i>` → SVG simge. Adlar: `xmark ellipsis ellipsiscircle sparkle play pause back fwd list chat clock book check chev down search home send bell share save copy text stack gear server lock refresh plus`. Emoji kullanma.

## Sınıflar

| Sınıf | Ne |
|---|---|
| `m-nav` | Üst çubuk. İçinde `<i data-i>` (44pt'lik dokunma alanı gibi durur), `<span class="m-title">Başlık</span>` |
| `m-body` | İçerik alanı. `m-grow` boşluğu iter |
| `m-video` | 16:9 video (ortasında oynat üçgeni; `m-video plain` üçgensiz). m-body'nin başında kenara dayanır |
| `m-h`, `m-sub`, `m-txt`, `m-b`, `m-ts` | Başlık, gri alt yazı, gövde metni, kalın, vurgu renkli zaman damgası (`12:30`) |
| `m-line` | Metin iskeleti; genişlik `style="--w:70%"` |
| `m-row`, `m-col` | Yatay / dikey dizi |
| `m-btn`, `m-btn p` | Hap buton, vurgu dolgulu birincil buton. İçine `<i data-i>` girebilir |
| `m-chip` | Küçük etiket |
| `m-feed` + `m-thumb` | Akış kartı: solda küçük resim, sağda `m-col` |
| `m-card` | Gri yuvarlak kutu |
| `m-seg` | Segment kontrol: `<div class="m-seg"><span class="on">Basit</span><span>Normal</span></div>` |
| `m-input` | Yazı kutusu: `<div class="m-input">Soru sor…<i data-i="send"></i></div>` |
| `m-bar` | Alt oynatıcı çubuğu: `m-times` (iki `span`), `m-slider` (`style="--p:40%"`), `m-ctl` (simgeler; büyük olana `class="big"`) |
| `m-dim` | Arka planı karartır (sheet/menü altında) |
| `m-sheet` | Alttan açılan pencere; yükseklik `style="--h:60%"` |
| `m-menu` + `m-mi` | Açılır menü; konum `style="--t:40px;--r:8px;--mw:64%"`. `m-mi sep` grup ayırıcı |
| `m-fab` | Yüzen yuvarlak buton; dikey konum `style="--b:80px"` |
| `m-toast` | Üstte koyu bildirim şeridi |
| `m-steps` | İlerleme adımları: `<span class="done">…</span><span class="now">…</span><span>…</span>` |
| `m-hl` | Tartışılan öğe: turuncu kesikli çerçeve |
| `m-pin` | Küçük turuncu etiket; `style="top:40px;right:8px"` ile konumla |

## Mimari diyagram (telefon yerine)

```html
<div class="d-flow">
  <div class="d-box"><b>Uygulama</b><small>SwiftUI · WKWebView</small></div>
  <div class="d-arrow">HTTPS + token</div>
  <div class="d-box hot"><b>API ucu</b><small>Hermes süreci içinde</small></div>
  <div class="d-arrow x">yedek (kesikli)</div>
  <div class="d-split"><div class="d-box">Gemini</div><div class="d-box ghost">Codex</div></div>
</div>
```

`hot` = bu seçeneğin farkı (turuncu), `ghost` = isteğe bağlı/olmayabilir, `d-arrow x` = kesikli ok.

## Örnek: video sayfası, üst çubukta "Özetle"

```html
<div class="phone">
  <div class="m-nav"><i data-i="xmark"></i><span class="m-title">Filtreli YouTube</span><i data-i="sparkle" class="m-hl"></i><i data-i="ellipsiscircle"></i></div>
  <div class="m-body">
    <div class="m-video"></div>
    <div class="m-h">Videonun başlığı iki satıra kadar uzayabilir</div>
    <div class="m-sub">Kanal adı · 1,2 B görüntüleme</div>
    <span class="m-line" style="--w:90%"></span><span class="m-line" style="--w:60%"></span>
  </div>
  <div class="m-bar"><div class="m-times"><span>4:12</span><span>18:40</span></div><div class="m-slider" style="--p:22%"></div>
    <div class="m-ctl"><i data-i="back"></i><i data-i="pause" class="big"></i><i data-i="fwd"></i></div></div>
</div>
```

Bir seçenekte telefon ekranı fazla doluysa içerik iskeletini (`m-line`) azalt; metin 2-3 kelimeyi geçmesin, telefon 212px genişliğinde.
