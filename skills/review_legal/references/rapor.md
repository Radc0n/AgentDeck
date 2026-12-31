# Triyaj ve rapor

## Şiddet: K/Y/O/D'den sözleşme şiddetine

Listedeki önem, kuralın genel ağırlığıdır. Bulgunun şiddetini **bu uygulamadaki gerçek etki** belirler. K kendiliğinden `engel` değildir.

Sırayla sor:
1. Kural bu uygulamaya uygulanıyor mu? Hayır → bulgu yok, "Uygulanmaz" listesine tek satır.
2. Aykırılık kod, metin ya da canlı yapıda gösterilebiliyor mu? Hayır → `olasi` ya da "Bakılamadı".
3. Yayınlanırsa ne olur?

| Şiddet | Ölçüt | Örnek |
|---|---|---|
| `engel` | Ret ya da kaldırma neredeyse kesin, veri açıkta ya da açık yasa ihlali | Uygulamada hesap silme yok; politika toplanan veriyi gizliyor; canlı tablo herkese açık |
| `yuksek` | Yayından önce düzelmeli, ama ret kesin değil ya da kapsamı uzman belirleyecek | 15 yaş kuralı + sosyal özellik; bildirimlere bakan yok |
| `orta` | Yakında düzelt; tek başına yayını durdurmaz | Lisans ekranı yok; gizlilik bildirimi boş |
| `dusuk` | Not, temizlik | Kullanılmayan izin metni; anahtar kelime alanı 2 bayt uzun |

Sınırlar:
- **Belge yokluğu ihlal değildir.** Sözleşme, bildirim, konsol beyanı ya da web sayfası repoda görünmüyorsa "yok" yazma: "Bakılamadı" + kullanıcıya ya da avukata soru. Repodaki metin kendi başına yanlışsa o kısım bulgudur; "repoda ve politikada bulunamadı, konsol görülemedi" diye yaz ve `olasi` ver.
- **İçerik derecesi hedef yaş değildir.** "4+" uygulamanın çocuklara yönelik olduğunu göstermez; hedef yaş bilinmiyorsa "bilinmiyor" yaz.
- SQL ve fonksiyon kanıtında **en son tanımı** göster: aynı fonksiyon sonraki migration'da yeniden yazılmış olabilir.
- Yalnız **ikincil** ya da **doğrulanamadı** kaynağa dayanan bulgu en fazla `yuksek` ve daima `olasi`.
- **AVK/MM** bulgusunda olguyu kesin yaz ("yaş kapısı yok"), hukuki sonucu yazma ("yasa ihlali"). `decided_by` alanı `avukat` ya da `mali_musavir`, `confidence` `olasi`. Uygulamanın kapsama girdiği açıksa `yuksek`, değilse `orta`.
- Tarihi gelmemiş kural `engel` olmaz; 30 gün içindeyse `yuksek`, değilse `orta`. Yalnız konsolda yapılan beyan (trader, yaş formu) bulgu değildir: "Bakılamadı" ve "Yaklaşan tarihler" bölümlerine yaz.
- Kaynaksız **İ** maddesi en fazla `orta`.
- Aynı kökten çıkan maddeler tek bulgudur (politika eksikse TR-01, EU-01, AP-05, PR-03 birlikte).

Karar: bir `engel` → `yayinlama`; bir `yuksek` → `duzelt`; yoksa `hazir`. Reddedilen ya da çürütülen bulgu karara girmez.

## Klasör

`~/.claude/reviews/<uygulama>/<YYYY-AA-GG>-legal/` (varsa `-2`, `-3`):
`rapor.md`, `bulgular.json`, `envanter.json`, `db-yapi.json`, `veri-akisi.md`, `tazelik.md`.

## bulgular.json

```json
{"version":1,"skill":"review_legal","app":"","repo":"","commit":"","dirty":true,"date":"",
 "verdict":"hazir|duzelt|yayinlama",
 "findings":[{"id":"LEG-001","title":"","severity":"engel|yuksek|orta|dusuk","confidence":"kesin|olasi",
   "where":["dosya:satır | ekran | mağaza alanı"],"evidence":"","scenario":"kime ne olur",
   "rule":"madde ID'si + kanun/kılavuz + URL","fix":"","effort":"S|M|L",
   "decided_by":"gelistirici|avukat|mali_musavir","found_by":"","verified_by":"","status":"acik"}],
 "not_checked":[{"item":"","reason":""}]}
```

- `effort`: S = bir saatten az, M = bir güne kadar, L = daha uzun.
- `found_by`: bulan ajanın `backend:model` adı (ör. `codex:gpt-6.1-sol`). Sözleşmedeki alanlara ektir; doğrulayanın farklı aileden olduğu bununla denetlenir.
- `verified_by`: bulguyu **bu haliyle** onaylayan, farklı aileden ajanın `backend:model` adı. Yalnız bir kısmını onayladıysa önce bulguyu o kısma daralt. Doğrulama yoksa boş bırak ve raporda söyle.
- `verified_by` boşken `engel` ya da `yuksek` bulgu `kesin` olamaz; denetleyici hata verir.
- `where` satır numarasını yazmadan hemen önce dosyayı aç.

Bitince: `python3 -I SKILL/scripts/check_report.py <rapor klasörü> --repo <repo>`

## rapor.md iskeleti

```
# <Uygulama>: yayın öncesi hukuk ve mağaza kuralları

**Karar: YAYINLAMA | DÜZELT | HAZIR.** <en önemli tek iş>
Teknik ön kontroldür, hukuki görüş değildir.
<commit, tarih, kontrol listesinin yaşı, kim nasıl yaptı, bağımsız doğrulama var mı>

## Uygulama profili            <mağaza, ülke, gelir, hesap, veri, sosyal, AI, yaş; varsayımlar işaretli>
## Önceki rapora göre          <yeni / düzeldi / hâlâ açık; yoksa "ilk rapor">
## Bulgular                    <engel → dusuk; her biri: sorun, kanıt, kime ne olur, düzeltme, kural, kim karar verir>
## Uzmana sorulacaklar         <avukat ve mali müşavir; hazır soru>
## Geçen kontroller            <kısa>
## Uygulanmayan alanlar        <tek satır ve nedeni>
## Düşen bulgular              <yalnız çürütülenler, birer satır; tur yapılmadıysa öyle yaz>
## Bakılamadı                  <madde ve neden>
## Yaklaşan tarihler           <yalnız bu uygulamayı ilgilendirenler>
```

"Teknik ön kontroldür, hukuki görüş değildir" cümlesi raporda **bir kez** geçer.
