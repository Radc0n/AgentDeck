# Eleme: ham kayıttan bulguya

Tarayıcı kaydı adaydır. Rapora ancak bu dosyadaki sorulardan geçen girer.

## 1. Gizli anahtarlar

`triage-secrets.json` her adayı dört kovaya ayırır. Bir satırda birden çok aday varsa **en risklisi** satırın kovasını belirler; komşusu herkese açık bir anahtar diye satır aklanmaz. Değer hiçbir yerde yazmaz, sen de yazma.

| Kova | Anlamı | Yapılacak |
|---|---|---|
| GİZLİ | Bilinen gizli biçim (service_role, `sb_secret_`, `sbp_`, AWS, GitHub, Stripe canlı, özel anahtar…) | Konumu doğrula, bulgu yaz |
| herkese açık | Satırda yalnız Supabase anon JWT ya da `sb_publishable_` var | Bulgu değil; bir satırla an |
| değer değil | Boş değer, değerin tamamı ortam değişkeni göndermesi, ya da kod ifadesi | At |
| bak | Geri kalan her şey; zayıf görünen parolalar dahil | Aşağıdaki sorularla karar ver, önce `öncelik: yüksek` |

`"complete": false` ya da `EKSİK GİRDİ` satırı varsa sayılar kesin değildir: eksik aracı "Bakılamadı"ya yaz.

"bak" satırını değerini göstermeden incele. Yalnız yer, tür ve uzunluk yazan komut:
```bash
python3 -I SKILL/scripts/triage.py goster <repo> <dosya>:<satır> [--commit <sha>]
```
Satırı `cat`, `sed`, `grep` ya da `git show` ile ekrana basma; dosyanın ne olduğunu yolundan, çevresindeki satırlardan ve adından anla. Aynı değerin yinelendiğini anlamak için değerleri script içinde karşılaştır, yazdırma.

Sorular: Bu bir değer mi, ad mı? Kime ait servis? Test ya da örnek verisi mi? İstemcide bulunması tasarım gereği mi (anon, publishable, PostHog proje anahtarı, Firebase web anahtarı)? Repo ya da paket dışarı açık mı?

- Derlenmiş dosyalarda (`.hbc`, `app.asar`, `.map`) yan yana gelen metinler anahtar gibi görünür. "bilinen gizli biçim yok" yalnız bilinen öneklerin arandığını söyler; öneksiz bir parola orada görünmez. Asıl denetimi paketi üreten kaynakta ve kaynak haritasının `sourcesContent` alanında yap.
- Bilinen önek başka bir kelimenin ortasından başlıyorsa eşleşme rastlantıdır.
- Anahtarın hâlâ çalışıp çalışmadığını **deneme**. "Geçerli mi bilinmiyor" yaz ve yenilenmesini öner.

| Durum | Şiddet |
|---|---|
| Sunucu yetkili anahtar pakette, istemcide ya da herkese açık repoda | engel |
| Aynı anahtar özel reponun geçmişinde | yuksek |
| Yetkisi dar, herkese açık olmayan servis anahtarı, özel repoda | orta |

## 2. Bağımlılıklar

`triage-deps.json` kovaları kullanıcıya giden kodla geliştirme aracını ayırır. Kaynak haritasında **görünmek** pakete girdiğinin kanıtıdır. **Görünmemek** yalnız aynı platform, sürüm ve derleme için bilgidir; script yokluğa bakarak hiçbir paketi elemez.

| Kova | Anlamı | Yapılacak |
|---|---|---|
| gömülü çalışma zamanı | Electron gibi, uygulamayla birlikte dağıtılan motor | Her kaydı oku |
| pakette var | Kaynak haritasında görüldü (hangisi: `basis`) | Her paketi oku |
| elle bak | Çalışma zamanı ağacında; pakete girip girmediği kanıtlanmadı | Aşağıdaki gibi karara bağla |
| derleme aracı | Kilit dosyası yalnız derleme araçlarını istiyor (fastlane gibi) | Toplam sayıyı ver, bulgu yazma |
| yalnız geliştirme | npm'in `dev` işaretli paketi, uygulama kodu içe aktarmıyor | Toplam sayıyı ver, bulgu yazma |

"elle bak" paketini şu kanıtlardan biriyle karara bağla: uygulama girişinden pakete giden bir içe aktarma zinciri var mı, ya da paketi yalnız derleme sırasında çalışan bir araç mı çağırıyor? `hint: derleme aracı olabilir` addan çıkarılmış ipucudur, kanıt değildir (`@expo/metro-runtime` adı araç gibi görünür ama pakete girer). Karar verilemeyen paketler raporda sayılarıyla "Bakılamadı"ya girer.

Pakete giren her kayıt için sırayla, ilk "hayır"da dur:
1. Açığın olduğu fonksiyon uygulamada ya da onu çağıran pakette kullanılıyor mu? (`grep`, `file:line` ver)
2. O fonksiyona **başka birinin** verdiği veri ulaşıyor mu? Kullanıcının kendi girdisi kendi cihazını yavaşlatıyorsa en fazla `dusuk`.
3. Uygulamanın ayarı açığı kapatıyor mu? (Örneğin `<webview>` kapalıysa webview açığı ulaşılmaz.)

Üçü de evetse şiddeti CVSS puanından değil, uygulamadaki sonuçtan ver. Karar verilemiyorsa `olasi` ve en fazla `orta`. Aynı paketteki kayıtlar tek bulgudur; düzeltme "X sürümüne yükselt" olur, sürümü kayıttaki `fixed` alanından al.

Derleme aracı açığı ancak dışarıdan gelen veri derleme makinesine ulaşıyorsa (güvenilmeyen PR çalıştıran CI gibi) bulgudur.

## 3. Statik analiz (semgrep, mobsfscan, zizmor)

- Test, script ve örnek dosyadaki kayıt pakete girmiyorsa düşer.
- "Dinamik URL" kaydında URL'nin kaynağını bul: sabit ya da derleme ayarıysa düşer, başka kullanıcıdan geliyorsa bulgudur.
- Semgrep Electron'daki her ayarı yakalamaz (`nodeIntegration` kaçırıldığı görüldü). Kayıt çıkmaması "sağlam" demek değildir; `masaustu` birimi ayarları okuyarak denetler.
- Swift, Kotlin ve SQL için kural sayısı azdır; sessizlik kanıt değildir.

## 4. Supabase lint'leri

- 0029 (`authenticated` bir `SECURITY DEFINER` fonksiyonu çağırabilir) RPC kullanan her uygulamada çıkar. Lint yalnız yetkiyi görür, **gövdeyi görmez**. Fonksiyonların gövdesini oku; `auth.uid()` denetimi varsa kayıt düşer.
- `uid_check: "yok"` bir ipucudur: trigger fonksiyonu ya da dışarıdan çağrılamayan `private` yardımcı ise normaldir. `anon_execute` / `authenticated_execute` true ve denetim yoksa oku.
- `rls: false` + `anon_grants` ya da `authenticated_grants` dolu tablo: `engel` adayı.
- `rls: true` + `policy_count: 0`: veri kapalıdır, güvenlik açığı değil; bilinçli mi diye sor.
- Bakılamayanlar (Auth ayarları, sunucudaki Edge Function'lar) "Bakılamadı"ya girer.

## 5. Şiddet

| Soru | Evet ise |
|---|---|
| Girişsiz biri ya da herhangi bir kullanıcı başkasının özel verisini toplu okuyabiliyor/yazabiliyor mu? | engel |
| Bir hesap ele geçirilebiliyor ya da sunucu yetkisi sızıyor mu? | engel |
| Yetkisi bitmiş biri veriye erişmeye devam ediyor, ya da bir güvenlik düğmesi söylediğini yapmıyor mu? | yuksek |
| Açık, ek bir koşul (cihaza fiziksel erişim, özel zamanlama, zararlı ikinci uygulama) istiyor mu? | bir kademe düşür |
| Sonuç yalnız saldırganın kendi hesabını ya da cihazını etkiliyor mu? | dusuk ya da düşer |
| Yalnız ek savunma katmanı mı eksik? | dusuk |
