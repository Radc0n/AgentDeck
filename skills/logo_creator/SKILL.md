---
name: logo_creator
description: Bir uygulama, site ya da proje için birbirinden gerçekten farklı logo/uygulama ikonu fikirleri üretir; fikir başına paralel bir codex terminali (image gen) çalıştırır, sonuçları kontrol eder, tıklayıp seçilebilen ve logoları örnek Dock'ta gösteren bir galeri sayfası (artifact) sunar, seçilen logoyu da gerçek ikon dosyalarına (macOS PNG/.icns, Windows .ico) çevirip projeye takar. /logo_creator ile ya da kullanıcı "logo yap", "logo alternatifleri üret", "ikon tasarla", "uygulamaya logo lazım", "logoyu değiştirelim", "bu logonun varyasyonlarını üret", "yeni app icon" dediğinde ve galeriden kopyalanmış "Beğendiğim logolar:" listesi yapıştırdığında kullan. Var olan bir ikonun yalnızca boyutunu/formatını düzeltmek, arayüz ikonları (menü, buton) ya da logo dışı görseller için kullanma.
argument-hint: "[uygulama ya da proje] [6 fikir] [6 alternatif]"
---

# /logo_creator

Sen sanat yönetmenisin: fikirleri sen bulursun, codex ajanları çizer, sen elersin, kullanıcı seçer. Varsayılan: **6 fikir × 6 logo = 36 logo**, yaklaşık 5-10 dakika. Kullanıcı sayı verdiyse ona uy.

Araç: `python3 ~/.claude/skills/logo_creator/scripts/logo.py` (aşağıda `logo.py`). Ajanlar `terminal_manager`'ın `run_agent.py` dosyasıyla çalışır; doğrudan `codex` çağırma.

## 1. Tanı (kısa)

README, manifest ve mevcut ikona bak; konuşmadaki ve hafızadaki zevk ipuçlarını topla (ör. "siyah üstüne beyaz"). Şunları kendin yaz: uygulama ne yapar, kim kullanır, **asıl vaadi ne**, adı ne çağrıştırıyor. 

İki şeyi de burada netleştir; ikisi de spec'e girer:

- **Alan (`category`) ve ele veren nesneler (`anchors`):** Uygulamanın adını bilmeyen biri ikona bakınca "bu bir … uygulaması" diyebilmeli. Bunu sağlayan 4-8 nesneyi yaz (ağırlık uygulaması: yüklü halter, ağırlık plakası, kettlebell, bükülü kol).
- **Mevcut logodan ne kalsın (`keep`):** Mevcut bir logo varsa ve kullanıcı bunu söylemediyse başlamadan **tek soru** sor (AskUserQuestion, çoklu seçim): "Mevcut logodan neyi koruyalım?" Seçenekler o logoya özel olsun: rengi, şekli/fikri, stili, hiçbiri (sıfırdan). Logo yoksa sorma. Kendi kendine "mevcut logoyu kullanma" kararı verme.

Ürünün ne olduğu hiçbir yerden çıkmıyorsa bunu da aynı soruda sor.

## 2. Fikirleri bul (işin asıl kısmı)

Galeriyi iyi yapan, fikirlerin aynı şeyin renk değişimi değil, ayrı düşünceler olması **ve hepsinin alanı ilk bakışta belli etmesidir**. Farklı kaynaklardan birer tane seç:

| Kaynak | AgentDeck'teki örnek |
|---|---|
| İsmin birinci anlamı | deck = kart destesi, kartlar terminal penceresi |
| İsmin ikinci anlamı, kelime oyunu | deck = gemi güvertesi, `>` yelken olur |
| Ürünün fiziksel karşılığı | kumanda masası, tuş, fader |
| Asıl vaat | "hangi ajan seni çağırıyor": karanlıkta tek ışık, çan |
| Karakter | terminalde yaşayan, yüzü `>` ve `_` olan maskot |
| Harf | baş harfler, ürünün parçalarından kurulmuş |

AgentDeck'te işe yarayan şey, neredeyse her fikirde terminal işaretinin (`>`, imleç, pencere) durmasıydı: fikir farklı, alan hep belli. Bir fitness uygulamasının ilk turunda "dambıl ve kas çizme" yasağı konunca geriye tebeşir, kıvrımlı çizgi, iki halka gibi spora benzemeyen şekiller kaldı ve kullanıcı seti beğenmedi.

- Alanın kendi nesnelerini **yasaklama**; sıradan çizimini yasakla ("tek başına düz bir dambıl" olmaz, "dambıldan kurulmuş T" olur).
- Her fikri şu soruyla ele: "Adını ve açıklamasını kapatsam ne uygulaması olduğu anlaşılır mı?" Anlaşılmıyorsa fikre bir `anchors` nesnesi kat ya da fikri değiştir. Yalnızca salondakilerin bileceği ince göndermeler (bar yolu, pim) tek başına yetmez.

Örnekleri kopyalama; bu ürünün kendi dünyasından çıkar. İki fikir aynı çizime varacaksa birini değiştir. Kullanıcı bir fikir verdiyse o da listede olsun.

Her fikir için `idea` alanına 3-5 **İngilizce** cümle yaz: kavramın özü, 3-4 somut çıkış noktası (alan nesnesi içlerinde olsun), kaçınılacak sıradan çizim. Ajana ne çizeceğini tek tek dikte etme; en iyi sonuçlar ona yer bırakınca çıktı.

## 3. Hazırla ve başlat

`RUN_DIR=<scratchpad>/logo-<slug>/`. `RUN_DIR/spec.json`:

```json
{
  "app": "AgentDeck",
  "out": "/Users/you/projects/AgentDeck-logo-ideas",
  "product": "AgentDeck is a macOS and Windows desktop app that ... The owner is ...",
  "category": "developer tool for coding in the terminal",
  "anchors": ["prompt chevron >", "block cursor", "terminal window"],
  "keep": ["The white-on-black look of the current icon."],
  "count": 6,
  "constraints": [],
  "concepts": [
    {"id": "deste", "name": "Deste", "title": "The Deck", "idea": "\"Deck\" as a deck of cards: ..."}
  ]
}
```

- `out` proje reposunun **yanında** olsun (`<repo>-logo-ideas`), içinde değil: 36 PNG kullanıcının commit'ine karışmasın. Doluysa yeni bir ad ver; `init` dolu klasöre yazmaz.
- `category` ve `anchors` zorunlu, `keep` kullanıcının cevabı ("hiçbiri" dediyse yazma).
- İsteğe bağlı: `lang` (galeri dili, varsayılan `Turkish`), `model`, `effort`, `reviewer` (varsayılan `gemini-4-neon-medium`; çizenle aynı model ailesinden olmasın).

```
logo.py init RUN_DIR/spec.json RUN_DIR
python3 ~/.claude/skills/terminal_manager/run_agent.py register RUN_DIR --repo <açık proje> --title "<app> logo fikirleri" --manager-pid $PPID
```

`register`, ilerlemeyi AgentDeck'in Board'unda gösterir. `init`'in yazdırdığı komutların **hepsini tek mesajda**, her birini ayrı `run_in_background` Bash çağrısı olarak başlat. Kota için dalgalara bölme: fikirler bağımsız, toplam harcama aynı ve kullanıcı paralel istiyor. (terminal_manager'daki "backend başına 3" sınırı burada geçmez.)

Fikirleri tek satırlık bir tabloyla kullanıcıya göster ve bildirimleri bekle; yoklama yapma.

## 4. Kontrol et

### 4a. Kendin bak

Her ajan bitince: `logo.py check RUN_DIR/spec.json RUN_DIR <id>`, sonra yazdırdığı `sheet-<id>.png` dosyasını **aç ve bak**; en altta 32 px halleri var. Şunlara bak: bozuk harf ya da istenmeyen yazı, tek görselde birden çok ikon, **alanı belli etmeyen soyut şekil**, küçükken çamurlaşma, bilinen bir markaya benzeme, aynı çizimin tekrarı.

- Kullanılamaz görsel ya da eksik dosya: aynı ajanı `--resume <session>` ile kısa ve kesin düzeltmeyle sürdür.
- Yalnızca zayıf olan kalsın, ama raporda dürüstçe söyle ("BMW amblemine benziyor").
- `QUOTA`: biten fikirlerle galeriyi yap, eksikleri söyle.
- Sonuç: `run_agent.py verdict RUN_DIR <id> ok|reject "neden"`.

Kullanıcıya her fikirden sonra bir iki cümlelik izlenim yeter.

### 4b. Kör inceleme (atlanmaz)

Fikri bilen göz, logoda fikri görür; bu yüzden senin bakman yetmez. Bütün fikirler bitince:

1. `logo.py blind RUN_DIR/spec.json RUN_DIR`: logoları karıştırıp 12'lik adsız klasörlere koyar ve klasör başına bir reviewer komutu yazdırır. Komutların hepsini aynı mesajda, ayrı arka plan çağrılarıyla başlat. Reviewer'a uygulamanın adını, alanını ya da fikirleri **söyleme**.
2. `logo.py judge RUN_DIR/spec.json RUN_DIR`: her logo için "bu ne uygulaması?" cevabını listeler.
3. Cevap `category` ile aynı alandaysa logo geçer. Yanlış ya da "unclear" ise **geçemez**; "ama fikri güzel" diye geçirme. Reviewer bütün logoları art arda gördüğü için ipucu alabilir: tahmin doğru ama güveni `low` ise ve gördüğü şey alan nesnesi değilse onu da geçememiş say.
4. Geçemeyenleri çizen ajana `--resume <session>` ile **bir kez** yeniden çizdir: reviewer'ın ne sandığını yaz, alan nesnesini büyütmesini iste, aynı dosya adına kaydettir ve concept.json'daki açıklamayı güncellettir. Sonra `blind ... <id>` + `judge` ile o fikri tekrar incelet.
5. İkinci kez geçemeyen logo galeriye girmez: `gallery --drop 5-3,5-6`. Elenen sayısını raporda söyle.

`gallery`, kör incelemeden geçmemiş ya da sonradan değişmiş logo varsa çalışmaz.

## 5. Galeriyi sun

Tüm setten 3-5 öneri seç: kör incelemede alanı doğru ve güvenle bilinenlerden, farklı fikirlerden, küçükken okunan, kullanıcının zevkine yakın. Numara `<fikir>-<görsel>` biçiminde.

```
logo.py gallery RUN_DIR/spec.json RUN_DIR --picks 5-1,3-1,2-6 --drop 5-6
```

`UYARI` satırı çıkan görseli gözle kontrol et. Çıktı tek dosya: `OUT/galeri/index.html`. Artifact olarak ekle (`publish_files`, `as: index.html`, icon `palette`; oturumun ilk yayınıysa önce `guide` `pages`), olmazsa yerel dosyayı `open` ile aç. Artifact yalnızca kullanıcıya açık başlar; "yayınladım" deme, "oluşturdum" de. Ardından `run_agent.py finish RUN_DIR --gate pass --review "..."`.

Rapor: link, önerilerin ve birer cümlelik nedenleri, **tek bir favori**, kaynak PNG klasörü, sonraki adım: "Seçimi kopyala"ya basıp yapıştırmak.

## 6. Seçimden sonra

**Birkaç logo seçildi ya da "bunu geliştir" dendi → varyasyon turu.** Yeni spec, yeni `out` (`<out>/tur-2`), seçilen logo başına bir concept ve `"reference": "<seçilen PNG>"`. `idea` alanına korunacak özü ve kullanıcının yorumunu yaz. 3-5. adımlar aynı, kör inceleme dahil.

**Tek logo seçildi → gerçek ikon.** Galerideki PNG'nin etrafında düz zemin var, doğrudan ikon olmaz:

```
logo.py icon <seçilen.png> <out>/secilen
```

Üretir: `icon-mac.png` (1024, Apple ölçüsünde karo, şeffaf kenar), `icon.icns`, `icon.ico`. PNG'yi açıp bak. Kullanıcı "bu olsun" dediyse projeye tak:

1. İkon geçen her yeri bul: build ayarı, `build/`, uygulama içindeki logo görselleri, favicon, README. Uygulama içi logo çoğunlukla ayrı dosyadır ve unutulur.
2. Commit edilmemiş eski ikonları `<out>/reference/eski/` içine yedekle, sonra değiştir.
3. Uygulama içi küçük logo koyu ya da açık zeminde duruyorsa zeminle birlikte göster ve kontrol et; gerekirse yalnızca sembolü şeffaf zeminle ver.
4. Projenin tip kontrolünü/testini çalıştır. Çalışan uygulamanın üzerine derleme yapma; kapatıp derleme komutunu kullanıcıya ver. Commit yalnızca istenirse.

iOS mağaza ikonu şeffaflık ve hazır köşe istemez: onun için karonun rengini 1024 karenin tamamına yayan ayrı bir görsel hazırla.

## Sınırlar

- Başka bir markanın logosunu ya da bilinen bir karakteri taklit etme. Benzerliği gözle kontrol etmek marka araştırması değildir; ticari kullanımda bunu bir kez söyle.
- Görsele ya da dosyaya YZ imzası koyma.
- `logo.py` macOS ister (Swift, `sips`, `iconutil`).
