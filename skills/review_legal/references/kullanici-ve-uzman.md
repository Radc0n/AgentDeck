# Yalnız kullanıcının ya da uzmanın yanıtlayabilecekleri

## 1. Başta sorulacaklar (tek tur, yalnız yanıtı bulunamayanlar)

Önce koda, mağaza metnine, politikaya ve önceki rapora bak. Yanıtı orada olanı sorma. Kalanları **tek mesajda**, seçenekli sor; yanıt gelmezse varsayımı yaz ve devam et.

1. Hangi mağaza ve ülkeler? (varsayım: App Store + Google Play, bütün ülkeler)
2. Ücretli bir şey var mı ya da 6 ay içinde olacak mı? (varsayım: koddaki durum)
3. Geliştirici hesapları kişisel mi şirket mi? Play hesabı 13 Kasım 2023'ten sonra mı açıldı?
4. Uygulama kimin için: hangi yaş grubunu hedefliyorsun? (varsayılan yok: yanıt gelmezse `bilinmiyor`. Mağazadaki 4+ gibi içerik derecesi bunun yanıtı değildir)
5. Uygulama adını TÜRKPATENT, EUIPO, USPTO ve mağazalarda arayayım mı? Bu, adı dışarıdaki sitelere gönderir. (varsayım: hayır)

## 2. Konsol ekranları

Koddan görülmez. Kullanıcı bakıp yanıtlamadıysa **"Bakılamadı"**, asla "geçti" değil.

| Ekran | Bakılacak şey | Madde |
|---|---|---|
| App Store Connect → Business (Compliance) | DSA trader beyanı yapılmış mı, hangi durumda | AP-23 |
| App Store Connect → App Privacy | Etiketler gerçek veri akışıyla aynı mı, politika URL'si | AP-05, AP-20, PR-03 |
| App Store Connect → App Information → Age Rating | Yeni sorular; kullanıcı içeriği ve sosyal özellik beyanı | AP-24 |
| App Store Connect → App Review Information | Demo hesap çalışıyor mu, notlar yeni özellikleri anlatıyor mu | AP-11, AP-12 |
| App Store Connect → Pricing and Availability | Ülkeler (AB, UK, ABD, Çin) | EU, UK, US, AP-32 |
| App Store Connect → Agreements, Tax, Banking | Ücretli uygulama sözleşmesi, vergi formu | CM-12 |
| Play Console → App content | Data safety, hedef kitle, içerik derecelendirme, Financial features, hesap silme URL'si | GP-03, 04, 12, 17 |
| Play Console → hesap ayrıntıları | Trader beyanı, geliştirici doğrulama, kapalı test şartı | GP-02, 15, 16 |
| EAS / CI ortam değişkenleri | Politika URL'si yayın build'inde de tanımlı mı | AP-05 |

## 3. Belge ve sözleşmeler

İmzalı metni isteme, yalnız "var / yok / bilmiyorum" ve tarihini sor.

- Her veri işleyenle (Supabase, Expo, e-posta, analitik, AI) DPA, yani veri işleme sözleşmesi (EU-03)
- KVKK standart sözleşmesi ve Kuruma 5 iş günü içinde yapılan bildirim (TR-05)
- Çalışan sayısı, yıllık bilanço; VERBİS (veri sorumluları sicili) kaydı ya da istisna (TR-06)
- Yazılı ihlal planı: kim, kime, kaç saatte haber verir (TR-07, EU-06)
- Görsel, font, ses ve logoların kaynağı ve lisansı (IP-04..06)
- Bildirimlere kimin ne sürede baktığı (AP-06, GP-05)

## 4. Avukata sorulacaklar

Yalnız tetiklenenleri rapora koy. `<...>` alanlarını bu uygulamanın gerçekleriyle doldur; avukat başka bir şey okumadan yanıtlayabilsin.

| Madde | Soru |
|---|---|
| TR-09, TR-10 | "Uygulamamda <arkadaşlık, profil, ortak challenge> var, yaklaşık <n> kullanıcısı var. 5651 sayılı Kanun m.2/1-s ve ek m.4/7 anlamında sosyal ağ sağlayıcı mıyım? Öyleysem 15 yaş altını engellemek için hangi yaş doğrulama yeterli, ebeveyn araçları (ek m.4/20) bana da uygulanır mı?" |
| TR-11 | "Kullanıcı metinlerini kiraladığım bir bulut veritabanında (<sağlayıcı>) saklıyorum. 5651 m.5 anlamında yer sağlayıcı ben miyim, sağlayıcı mı? Bildirim ve trafik kaydı yükümlülüğüm var mı?" |
| TR-12 | "Uygulamam 5651 ek m.5 anlamında oyun ya da oyun platformu sayılır mı?" |
| TR-04, TR-05 | "Kullanıcı verisi <ülke>'deki sunucuda, işleyen <sağlayıcı>. KVKK m.9 için standart sözleşme mi gerekir, sağlayıcının kendi DPA'sı yeter mi, 5 iş günlük bildirimi kim yapar?" |
| TR-02, TR-03 | "<veri türü> özel nitelikli veri sayılır mı; hangi hukuki sebebe dayanabilirim?" |
| EU-02, EU-09, EU-11, UK-01 | "Türkiye'den, <diller> dilinde, <ücretsiz/ücretli> uygulama sunuyorum. GDPR m.27 temsilcisi, DSA m.13 yasal temsilcisi ve UK temsilcisi atamam gerekir mi? DSA m.12 için destek e-postası yeter mi? Sürekli senkron 'arada sırada' işleme sayılır mı?" |
| EU-04 | "Türkiye'deki şirketim/ben AB kullanıcısının verisini <ülke>'de işliyorum. m.44-46 için hangi güvence gerekli?" |
| EU-08 | "Rızaya dayandığım <özellik> için hangi ülkede hangi yaşta ebeveyn onayı gerekir?" |
| EU-10, CR-01 | "Ücretsiz/ücretli uygulamam CRA ve 2024/2853 sayılı direktif bakımından ticari faaliyet mi? Hobi istisnası bana uyar mı?" |
| UK-02 | "UK'de <n> kullanıcım var, uygulamada <özellik> var. Online Safety Act kapsamında mıyım, risk değerlendirmesi yapmalı mıyım?" |
| US-02 | "Uygulamamın hedef kitlesi <yaş ya da bilinmiyor>, içerik derecesi <4+>, görsel dili <maskot, çizim>. COPPA'ya göre çocuğa yönelik sayılır mı?" |
| US-04..07 | "Teksas SB 2420 ve benzeri eyalet yasaları için mağazadan gelen yaş kategorisini almam ve kullanmam zorunlu mu? Reşit olmayan için ne değişmeli?" |
| AP-18 | "<sağlık/finans özelliği> düzenlemeye tabi hizmet mi? Uygulamayı şirket üzerinden mi yayımlamalıyım?" |
| AP-22 | "<özel algoritma / Fransa dağıtımı> için şifreleme beyanı ya da izin gerekir mi?" |
| AP-23, GP-15 | "Gelirim <var/yok>. DSA'ya göre trader sayılır mıyım? Sayılırsam ev adresim yayımlanmadan ne yapabilirim?" |
| CM-01..06, CM-09 | "Aboneliği <mağaza / kendi sitem> satıyor. Cayma hakkı, ön bilgilendirme ve iptal yükümlülükleri mağazada mı bende mi? Otomatik yenilenen <aylık/yıllık> plan 6502 m.52'ye uyar mı?" |
| CM-07 | "Hatırlatma ve kampanya push'ları 6563 anlamında ticari ileti mi?" |
| AC-01 | "Mikro işletme muafiyeti bana uygulanır mı?" |
| AI-02 | "Üretimi API ile <sağlayıcı> yapıyor. AI Act m.50(2) işaretleme yükümlüsü kim?" |
| IP-01, IP-02 | "<paket> (<lisans>) üretim paketinde. App Store dağıtımıyla uyumlu mu, neyi yayımlamam gerekir?" |
| IP-06, IP-07 | "Logo ve çizimler <araç> ile üretildi. Üzerlerinde hak iddia edebilir miyim? <ad> adı için marka engeli var mı?" |
| CL-03, CL-04 | "Şu cümle sağlık/yatırım iddiası sayılır mı: '<cümle>'?" |

## 5. Mali müşavire sorulacaklar

| Madde | Soru |
|---|---|
| CM-10 | "Mağaza gelirim GVK mükerrer m.20/B istisnasına girer mi? İstisna belgesi ve özel banka hesabını ilk gelirden önce mi açmalıyım? Bu yılki sınır kaç TL?" |
| CM-11 | "Aynı uygulamanın masaüstü/web satışından gelen gelir 20/B'ye girer mi? Girmezse şirket ve fatura gerekir mi?" |
| CM-12 | "ABD mağaza geliri için hangi vergi formunu doldurmalıyım?" |
| CM-13 | "20/B kapsamındaki gelirde KDV istisnası (3065 m.17/4-a) bana uygulanır mı; 2026 değişikliği neyi etkiledi?" |
| TR-06 | "Yıllık çalışan sayım ve bilanço toplamım VERBİS eşiğinin altında mı?" |
