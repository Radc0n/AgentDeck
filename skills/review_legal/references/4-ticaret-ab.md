# Birim 4: satış, tüketici hakları ve diğer AB yükümlülükleri

Kaynak kontrol tarihi: **2026-12-30** (satırda başka tarih yoksa).
**Tür:** B = bağlayıcı kural (yasa ya da mağaza politikası), İ = iyi uygulama. **Karar:** AVK = avukat, MM = mali müşavir karar verir. **Önem:** K kritik, Y yüksek, O orta, D düşük; bu, kuralın genel ağırlığıdır, bulgunun şiddeti değildir (eşleme: `rapor.md`).
**doğrulanamadı / ikincil:** birincil metin okunmadı. Rapora da aynı işaretle geçer, kesin ifadeye çevrilmez.
Uygulama ücretsizse ve satış yoksa CM maddeleri "uygulanmaz" olur, tek satırla yaz. CR ve AC maddeleri ücretsiz uygulamada da değerlendirilir. Vergi konusunda hüküm verme, yalnız işaretle.

## Satış ve abonelik

| ID | Gereklilik | Tetikleyici | Nasıl kontrol edilir | Sonuç | Önem | Kaynak |
|---|---|---|---|---|---|---|
| CM-01 B AVK | AB 14 gün cayma; dijital içerikte istisna ancak **açık onay, hak kaybını kabul ve teyit** ile (2011/83 m.16(m)) | Doğrudan satış (web/desktop) | Ödemede onay metni, teyit e-postası | Cayma hakkı sürer, iade | K | [S21](http://publications.europa.eu/resource/celex/02011L0083-20220528) |
| CM-02 B AVK | AB cayma düğmesi: "withdraw from contract here", onay adımı, alındı bildirimi (m.11a) | AB'ye online satış | Hesap/abonelik ekranında düğme. Mağaza satışında kimin yükümlü olduğu: **AVK** | Ceza, uyuşmazlık | K | [S20](http://publications.europa.eu/resource/celex/32023L2673) |
| CM-03 B AVK | UK: online kurulan abonelik online ve kolay bitmeli (DMCCA s.260). Abonelik bölümü (Part 4 Ch. 2) ve 2026/1275 sayılı yönetmelik **2027-01-01**'de yürürlükte | UK abonelik | İptal adım sayısı, hatırlatma e-postası, yenileme cayması | Ceza | K | [S28](https://www.legislation.gov.uk/ukpga/2024/13/section/260), [S83](https://www.legislation.gov.uk/uksi/2026/1365/made), [S27](https://www.legislation.gov.uk/uksi/2026/1275/made) |
| CM-04 B AVK | TR mesafeli satış: ön bilgilendirme, ödeme yükümlülüğü uyarısı, 14 gün cayma. Bilgi verilmezse süre uzar; ispat satıcıda (6502 m.48) | TR'ye doğrudan satış | Ön bilgi formu, kayıt logu | İade, ceza | K | [S07](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6502.pdf) |
| CM-05 B AVK | TR'de anında ifa edilen elektronik hizmette cayma istisnası (Yönetmelik m.15) | Dijital satış | Koşullarda yazıyor mu; süreklilik gösteren aboneliğe uygunluğu: AVK | Uyuşmazlık | Y | [S08](https://www.mevzuat.gov.tr/MevzuatMetin/yonetmelik/7.5.20237.pdf) |
| CM-06 B AVK | TR abonelik: belirli süreli sözleşmeye **otomatik uzama hükmü konamaz**; fesih kurulumdan zor olamaz; kalan ücret 15 günde iade (6502 m.52) | Otomatik yenilenen plan | Koşul metni, iptal akışı, iade süreci | İade, ceza | K | [S07](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6502.pdf) |
| CM-07 B | TR ticari ileti: önceden onay, gönderen bilgisi, gerekçesiz ret (6563 m.6-8). İYS (ileti yönetim sistemi) dışında alınan onay 3 iş gününde İYS'ye kaydedilir; kaydedilmeyen onay geçersizdir | Pazarlama e-postası/SMS, belki push | Onay kutusu ayrı ve boş mu; abonelikten çıkma linki; push'un kapsamı: AVK | m.12 cezası | Y | [S09](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6563.pdf), [S80](https://www.resmigazete.gov.tr/eskiler/2020/01/20200104-2.htm) |
| CM-08 B | TR satıcı bilgisi: güncel tanıtıcı bilgi, sözleşme adımları, gizlilik kuralları (6563 m.3) | Uygulama/site üzerinden satış | "Hakkında/Künye" ekranı | m.12 cezası | Y | [S09](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6563.pdf) |
| CM-09 B AVK | ABD: FTC "click-to-cancel" kuralı 2025'te iptal edildi; ROSCA ve Kaliforniya otomatik yenileme yasası sürüyor (ikincil) | ABD abonelik | Açık onay, online iptal | Dava | Y | [S29](https://churnfree.com/blog/ftc-click-to-cancel-rule/) (ikincil) |
| CM-10 MM | GVK mük. 20/B: mağaza kazancı istisnası; hasılatın tamamı özel banka hesabından, %15 kesinti; 4. dilim tutarını aşan yararlanamaz | Mağaza geliri | Yalnız işaretle. 2026 4. dilim tutarı 5.300.000 TL (GVK m.103 metni). Yıl değişince yeniden oku | Vergi ziyaı cezası | Y | [S15](https://www.mevzuat.gov.tr/MevzuatMetin/1.4.193.pdf) |
| CM-11 MM | Desktop/web satışı 20/B metnindeki "mobil cihaz + satış platformu" kapsamına girmeyebilir; şirket, KDV/VAT, fatura | Electron/Tauri satışı | Yalnız işaretle | Vergi riski | Y | [S15](https://www.mevzuat.gov.tr/MevzuatMetin/1.4.193.pdf) |
| CM-12 MM | ABD dışındaki geliştiriciden vergi formu (W-8BEN vb.) istenebilir | ABD'de satış | App Store Connect vergi ekranı: kullanıcıya sor | Fazla kesinti riski: MM | O | [S88](https://developer.apple.com/help/app-store-connect/manage-tax-information/provide-tax-information/) |
| CM-13 MM | GVK mük. 20/B kapsamındaki teslim ve hizmetler KDV'den istisna (3065 m.17/4-a; 2026'da "geçici 94" eklendi) | Mağaza geliri | Yalnız işaretle; kapsam ve 2026 değişikliği: MM | Vergi riski | O | [S87](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.3065.pdf) |

## Erişilebilirlik, yapay zekâ, siber dayanıklılık

| ID | Gereklilik | Tetikleyici | Nasıl kontrol edilir | Sonuç | Önem | Kaynak |
|---|---|---|---|---|---|---|
| AC-01 B AVK | EAA yalnız sayılan hizmetleri kapsar (e-ticaret dahil). **Hizmet sunan mikro işletme muaf**: <10 kişi ve ≤2 milyon € (m.3(23), 4(5)) | AB'ye uygulama içi satış | Muafiyet beyanı; büyürse yeniden bak | Ceza | O | [S22](http://publications.europa.eu/resource/celex/32019L0882) |
| AC-02 İ | Etiket, kontrast, yazı ölçekleme, hareket azaltma | Her arayüz | `accessibilityLabel` eksikleri, `allowFontScaling={false}`, reduce motion | Kötü yorum | O | İyi uygulama; kaynak yok |
| AI-01 B | AI ile konuşan kişiye bildir (m.50/1) | Sohbet, koç | İlk mesajda ibare | Ceza | Y | [S24](http://publications.europa.eu/resource/celex/32024R1689) |
| AI-02 B AVK | Üretilen ses, görüntü, video, metinde makine okunur işaret (m.50/2). Sağlayıcı siz misiniz, API sahibi mi: **AVK** | AI içerik üretimi | Çıktıda C2PA/metadata korunuyor mu, siliniyor mu | Ceza | Y | [S23](http://publications.europa.eu/resource/celex/32026R1744), [S24](http://publications.europa.eu/resource/celex/32024R1689) |
| AI-03 B | Deepfake açıklaması (m.50/4) | Gerçekçi görsel/ses üretimi | Görünür etiket | Ceza | Y | [S24](http://publications.europa.eu/resource/celex/32024R1689) |
| CR-01 B AVK | CRA: ticari faaliyet kapsamında **ücretsiz** uygulama da girer (m.3(22)). Aktif sömürülen zafiyet CSIRT ve ENISA'ya bildirilir (m.14) | AB'de yazılım, desktop dahil | `SECURITY.md`, iletişim adresi, bildirim planı. Hobi istisnası: AVK | Ceza | Y | [S25](http://publications.europa.eu/resource/celex/32024R2847) |
| CR-02 İ | 2027-12-11 hazırlığı: SBOM ve güncelleme politikası | AB'de yazılım | `syft` çıktısı; bilinen açık listesi | - | O | [S25](http://publications.europa.eu/resource/celex/32024R2847) |
