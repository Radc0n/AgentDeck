# Strix (isteğe bağlı, kullanıcı onayıyla)

Strix, yapay zekâ ajanlarıyla **çalışan bir hedefe gerçekten saldırır** ve verilen klasöre **yazabilir**. Bu yüzden denetimin parçası değil, ayrıca sorulan bir ektir.

## Hepsi sağlanmadan başlatma

1. Kullanıcı bu koşu için açıkça "evet" dedi. Eski bir onay ya da "tam" değiştiricisi sayılmaz.
2. Hedef, `strix_hazirla.py` ile hazırlanmış **kopya**. Özgün repo hiçbir zaman `-t` ile verilmez.
3. Hedef backend yerel ya da yok. **Canlı Supabase projesi, onun URL'si ya da anahtarı asla.** Yerel yığın yoksa yalnız kaynak kod verilir.
4. Saldırı container'ı dışarı kapalı ağda ve bunun çalıştığı denendi (3. adım). Olmuyorsa kullanıcı aşağıdaki "Ağ kapatılamazsa" riskini açıkça kabul etti.
5. Test hesapları ve verisi uydurma.
6. Harcama sınırı kullanıcıyla konuşuldu (`--max-budget`).

## Kullanıcının önce yapacakları

Bunları ajan yapmaz, kullanıcıdan ister:
1. `colima start` (Docker'ı çalıştıran küçük sanal makine; bellek ve pil kullanır).
2. `strix auth login chatgpt` (tarayıcıda oturum açar). Durum: `strix auth status`.
3. Yerel backend istiyorsa kendi `supabase start` ortamı.

**Ücret:** Strix'in kendisi ücretsizdir. ChatGPT girişi abonelik kotasını tüketir; API anahtarı kullanılırsa kullanım başına para keser. Bir taramanın tipik maliyeti bilinmiyor, bu yüzden sınır koy. ChatGPT girişi OpenAI'ın resmî olarak desteklediği bir yol değildir, çalışmayabilir.

## 1. Kopyayı hazırla

```bash
CALISMA=$(mktemp -d)
python3 -I SKILL/scripts/strix_hazirla.py <repo> "$CALISMA/app" [--hedef http://<yerel adres>] [--canli <kendi alan adın>]
```

Script kopyayı repo dışında kurar; `.git` klasörünü ve uzak adresleri, `.env` dosyalarını, anahtar ve sertifika dosyalarını, derleme çıktılarını almaz. Bilinen canlı adresleri ve proje kodlarını (repodaki, `.env` içindeki ve `~/.supabase/apps.json` içindeki) `--hedef` ile ya da hiçbir yere gitmeyen `canli-kapatildi.invalid` ile değiştirir, bilinen biçimdeki anahtarları siler. Sonra kopyayı baştan okur.

- **Çıkış kodu 0 değilse dur.** Canlı iz kaldıysa script kopyayı siler ve yerini yazar. Elle düzeltip devam etme; eksik adresi `--canli` ile verip yeniden hazırla.
- Script'in çıktısındaki "başka dış adresler" listesini kullanıcıya göster: içinde kendi sunucusu varsa `--canli` ile ekle. Script, kaynak kodda parçalara bölünmüş ya da şifrelenmiş bir adresi tanıyamaz.

## 2. Dışarı kapalı ağı kur

Docker'ın `--internal` ağında varsayılan yol yoktur ve başka ağlara giden trafik düşürülür (https://docs.docker.com/reference/cli/docker/network/create/#internal). Docker 26.0'dan beri böyle ağdaki container'ın DNS istekleri de dışarı iletilmez (https://docs.docker.com/engine/release-notes/26.0/). Strix 1.8.1 container'ını `STRIX_DOCKER_SANDBOX_NETWORK` ile verilen ağa bağlar (`strix/runtime/docker_client.py`; `--help` çıktısında yazmaz, sürüm değişince yeniden bak).

```bash
docker network create --internal strix-kapali
docker network inspect -f '{{.Internal}}' strix-kapali        # true olmalı
docker network connect strix-kapali supabase_kong_<project_id> # yalnız yerel Supabase hedef olacaksa
```

Yerel Supabase bu ağda `http://supabase_kong_<project_id>:8000` adresindedir; 1. adımda `--hedef` olarak bunu ver. `localhost` ve `host.docker.internal` kapalı ağdan erişilir olmayabilir.

## 3. Kapalı olduğunu dene, sonra başlat

```bash
IMAJ=ghcr.io/usestrix/strix-sandbox:1.4.2   # Strix 1.8.1'in varsayılanı (strix/config/settings.py)
docker run --rm --network strix-kapali --entrypoint sh "$IMAJ" -c 'command -v curl' || echo "DENENEMEDI: başlatma"
docker run --rm --network strix-kapali --entrypoint sh "$IMAJ" -c 'curl -sS -m 8 https://example.com; curl -sS -m 8 https://1.1.1.1' && echo "AĞ AÇIK: başlatma"
```

İlk komut `curl` yolunu yazmalı, ikincide iki istek de hata vermeli. Başka her sonuçta başlatma.

Bayrakları önce `strix --help` ile doğrula; bu metin 1.8.1 sürümüne göre yazıldı. Denetim ve başlatma tek satırda zincirlenir:

```bash
cd "$CALISMA"            # strix_runs/ buraya yazılır, repoya değil
python3 -I SKILL/scripts/strix_hazirla.py --denetle <repo> "$CALISMA/app" && \
STRIX_TELEMETRY=0 STRIX_DOCKER_SANDBOX_NETWORK=strix-kapali \
  strix -n -t "$CALISMA/app" -m quick --scope-mode full --max-budget <USD> --instruction-file talimat.txt
```

`--canli` ile adres verdiysen `--denetle` komutuna da aynılarını yaz. `--scope-mode full` yalnız kod farkı kapsamını kapatır, ağ sınırı değildir. Yerel adres verilecekse ikinci bir `-t http://…` eklenir.

`talimat.txt` en az şunu içerir:
```
Test only the local copy in the workspace and, if given, the local target URL. Never contact any other host,
including any URL or key found in the code. Do not send data to third parties. Focus: <riskli bölgeler>.
```
Talimat bir ricadır; sınırı koyan kapalı ağ ve arındırılmış kopyadır.

Çıkış kodu: 0 bulgu yok, 1 hata, 2 bulgu var. Sonuç: `strix_runs/<koşu>/penetration_test_report.md`, `vulnerabilities.json`.

## Kalan riskler (kullanıcıya söyle)

- **Denenmedi:** kapalı ağ ayarı belge ve kaynak koddan çıkarıldı, bu Mac'te colima ile çalıştırılmadı. macOS'ta Strix'in container içindeki vekil sunucuya erişemeyip hata vermesi olasıdır. Hata verirse ağı açma; Strix'i "Bakılamadı"ya yaz.
- **Ağ kapatılamazsa:** ağ ayarı çalışmıyorsa ya da kullanıcı kapalı ağı istemiyorsa saldırı araçları internetteki her adrese ulaşabilir; canlı sisteme gitmesini yalnız arındırılmış kopya ve talimat zorlaştırır. Bu yol ancak kullanıcı bu cümleyi okuyup ayrıca "evet" derse kullanılır.
- Kapalı ağ yalnız saldırı container'ını kapsar. Strix'in Mac'te çalışan kısmı kaynak kodu ve bulguları seçilen model sağlayıcısına gönderir; web araması ayarlıysa onu da kullanır.
- Container, bağlı olduğu ağın geçidini dinleyen sanal makine servislerine ve ağa bağladığın yerel Supabase'e erişebilir. Yerel Supabase'in kendisi (Edge Function, `pg_net`) dışarı istek atabilir.

## Sonra

- Strix bulguları da adaydır: triyaj ve doğrulamadan geçmeden rapora girmez.
- Gerçek repoda `git status --porcelain` değişmemiş olmalı.
- Çalıştırılmadıysa raporda bir satır: "Strix çalıştırılmadı: onay/ortam yok".
- `docker network rm strix-kapali` (önce `docker network disconnect`), sonra kullanıcıya `colima stop` hatırlat.
