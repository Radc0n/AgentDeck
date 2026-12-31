# Birim 5: lisanslar, marka, iddialar

Kaynak kontrol tarihi: **2026-12-30** (satırda başka tarih yoksa).
**Tür:** B = bağlayıcı kural (yasa ya da mağaza politikası), İ = iyi uygulama. **Karar:** AVK = avukat, MM = mali müşavir karar verir. **Önem:** K kritik, Y yüksek, O orta, D düşük; bu, kuralın genel ağırlığıdır, bulgunun şiddeti değildir (eşleme: `rapor.md`).
**doğrulanamadı / ikincil:** birincil metin okunmadı. Rapora da aynı işaretle geçer, kesin ifadeye çevrilmez.
Ad ve marka araması uygulama adını dışarıya gönderir: yalnız kullanıcı onay verdiyse yap, vermediyse "Bakılamadı" yaz. Varlık kaydı yoksa bu "lisanssız" demek değildir; kaynağı kullanıcıya sor.

## Lisans, varlık, marka

| ID | Gereklilik | Tetikleyici | Nasıl kontrol edilir | Sonuç | Önem | Kaynak |
|---|---|---|---|---|---|---|
| IP-01 B AVK | GPLv3 ikili dağıtımda kaynak kod verme yükümlülüğü (§6); alıcıya ek kısıtlama yok (§10). Mağaza koşullarıyla uyumu: AVK | Üretim bağımlılığında GPL | Lisans taraması, **native Pods/Gradle dahil** | Telif davası, kaldırma | K | [S70](https://www.gnu.org/licenses/gpl-3.0.txt) |
| IP-02 B AVK | AGPLv3 §13: değiştirilmiş yazılımı ağdan kullanana kaynak kod sunma. LGPLv3 §4(d): statik bağlamada yeniden bağlama olanağı. Uygulamaya etkisi: AVK | Backend, statik iOS kütüphanesi | Tarama, sonra AVK | Dava | Y | [S72](https://www.gnu.org/licenses/agpl-3.0.txt), [S73](https://www.gnu.org/licenses/lgpl-3.0.txt) |
| IP-03 B | Telif ve lisans metinleri ikiliyle birlikte verilir (MIT: bildirim tüm kopyalarda; Apache-2.0 §4: lisans kopyası ve varsa NOTICE; BSD metinleri okunmadı) | Her uygulama | "Açık kaynak lisansları" ekranı; desktop paketinde Chromium/Electron bildirimleri | Lisans ihlali | Y | [S74](https://spdx.org/licenses/MIT.html), [S75](https://www.apache.org/licenses/LICENSE-2.0.txt) |
| IP-04 B | OFL font uygulamayla dağıtılabilir; telif ve lisans kopyası eklenmeli | `@expo-google-fonts/*`, `.ttf` | OFL metni pakette mi; ticari font lisansı var mı | İhlal | O | [S71](https://openfontlicense.org/open-font-license-official-text/) |
| IP-05 B | Yalnız size ait veya lisanslı içerik (Apple 5.2, 5.2.1, 2.3.9) | Görsel, ses, ikon | Her dosya için kaynak/lisans kaydı; kaydı olmayanı listele | Kaldırma | Y | [S50](https://developer.apple.com/app-store/review/guidelines/) |
| IP-06 B AVK | AI üretimi varlıkların telif durumu ve sağlayıcı koşulları: **kısmen doğrulanamadı** (ABD Telif Ofisi yalnız prompt ile üretilen çıktıda telif görmüyor; TR/AB ve sağlayıcı koşulları doğrulanamadı) | Üretilmiş logo/çizim | Araç, tarih, prompt kaydı | Hak iddia edememe | O | [S76](https://www.copyright.gov/ai/) |
| IP-07 B AVK | Ad ve ikon başkasının markası olmamalı (Apple 4.1(c)) | Uygulama adı | TÜRKPATENT, EUIPO, USPTO ve iki mağazada ad araması | Kaldırma, dava | K | [S50](https://developer.apple.com/app-store/review/guidelines/) |
| IP-08 B | Üçüncü taraf hizmet verisi için izin (5.2.2); Apple emojisi gömme yok (5.2.5) | Scraping, logo, API | `cheerio`, `puppeteer`, dış logolar; API koşulu linki | Kaldırma | Y | [S50](https://developer.apple.com/app-store/review/guidelines/) |

## İddialar

Her iddiayı kodla ya da canlı yapıyla karşılaştır; yalnız kelime geçti diye bulgu yazma.

| ID | Gereklilik | Tetikleyici | Nasıl kontrol edilir | Sonuç | Önem | Kaynak |
|---|---|---|---|---|---|---|
| CL-01 B | "Uçtan uca şifreli", "güvenli" gerçek olmalı (Apple 2.3.1(a)) | Mağaza metni, i18n | `encrypted`, `şifreli`, `secure` ara; istemcide anahtar üretimi yoksa E2EE **denemez** | Kaldırma, dava | K | [S50](https://developer.apple.com/app-store/review/guidelines/) |
| CL-02 B | "Verin cihazında kalır", "veri toplamıyoruz" | Gizlilik metni | Ağ çağrıları ve senkron tablolarıyla karşılaştır | Kaldırma | K | [S42](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en), [S50](https://developer.apple.com/app-store/review/guidelines/) |
| CL-03 B AVK | Sağlık iddiası: teşhis/tedavi dili daha sıkı incelenir (1.4.1) | "tedavi", "DEHB", "kaygı" | Metin taraması; kanıt linki; uyarı | Ret, tıbbi cihaz riski | Y | [S50](https://developer.apple.com/app-store/review/guidelines/) |
| CL-04 B AVK | Finans: getiri vaadi veya tavsiye | "kazan", "yatırım" | Metin taraması; tavsiye algoritması var mı | Ret, lisans riski | Y | [S50](https://developer.apple.com/app-store/review/guidelines/) |
| CL-05 B | Kanıtlanamaz üstünlük: "en iyi", "1 numara" (2.3.7); sahte yorum yok (5.6.3) | Mağaza metni | Metin taraması | Ret | O | [S50](https://developer.apple.com/app-store/review/guidelines/) |
