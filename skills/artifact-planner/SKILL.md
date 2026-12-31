---
name: artifact-planner
description: Bir özelliği kodlamadan önce tasarım, UX ve mimari kararlarını kullanıcıyla birlikte, görsel olarak vermek için claude.ai artifact'i olarak şık bir karar sayfası üretir. Her soru için 2-4 seçenek, gerçek uygulama ekranına benzeyen iPhone mockup'ları ya da mimari diyagramlar, bir öneri; kullanıcı seçer, seçeneğe not yazar ve sonunda tek butonla seçimlerini prompt olarak kopyalayıp sohbete yapıştırır. /artifact-planner ile ya da kullanıcı "tasarım seçenekleri sun", "butonu nereye koyalım, göster", "görsel olarak planlayalım", "seçenekleri artifact'te göster", "UX fikirleri sun, ben seçeyim", "kodlamadan önce tasarımı konuşalım" dediğinde kullan. Kullanıcı bir uygulama özelliğinin nasıl görüneceğine/çalışacağına dair birden fazla karar vermesi gerekiyorsa ve bunları görmek istiyorsa, açıkça "artifact" demese de bunu kullan. Tek bir hızlı soru, saf kod incelemesi ya da hazır bir planı uygulama (/plan_steps, /implement_steps) için kullanma.
argument-hint: "[konu]"
---

> **Windows:** komutları Git Bash'te çalıştır; `python3` yazan yerde `python -X utf8` kullan.

# /artifact-planner

İstek: $ARGUMENTS

Kullanıcıyla kodlamadan önce, sanki aynı masada eskiz çiziyormuş gibi plan yapacağız. Sen seçenekleri hazırlayıp görselleştirirsin, kullanıcı seçer ve not düşer, seçimler bir prompt olarak sana geri döner. Sayfa senin fikirlerini satmak için değil, kullanıcının hızlı ve isabetli karar vermesi için var.

Tasarım iskeleti sabit (`assets/template.html`): sen yalnızca içeriği (bir JSON plan) yazarsın, `scripts/build.py` onu sayfaya gömer. Böylece her seferinde aynı özenli arayüz çıkar ve sen enerjini soruların ve mockup'ların kalitesine harcarsın.

## Akış

### 1. Bağlamı topla

- Sohbette zaten konuşulmuş, karara bağlanmış her şeyi çıkar. Karara bağlanmış şeyi tekrar sorma; sayfanın üstündeki `facts` satırına yaz ki kullanıcı neyin sabit olduğunu görsün.
- Özellik mevcut bir uygulamaya giriyorsa ilgili ekranın kodunu oku: üst çubukta hangi butonlar var, başlık ne, alt çubuk var mı, vurgu rengi ne (`AccentColor`, tema dosyası). Mockup'lar bu gerçek ekranı çizmeli; kullanıcı kendi uygulamasını tanımalı.
- Koddan ya da sistemden cevabını bulabileceğin şeyi soru yapma, git bak.

### 2. Soruları seç

- 5-12 soru. Her biri cevabı **yapılacak işi değiştiren** bir karar olsun. "Renk mavi mi olsun" gibi sonradan bir satırla değişecek şeyleri sorma, ama kullanıcı özellikle istediyse sor.
- Gruplar (`group`): genelde `Tasarım`, `Akış ve UX`, `Mimari`, `Kapsam`. Sorular kullanıcının deneyimi sırasına göre dizilsin: önce nerede başlıyor, sonra ne görüyor, sonra arka planda ne oluyor.
- Mimari soruları kısa ve somut tut: "sunucu ucu nerede çalışsın", "sonuç nasıl gelsin (yoklama / akış / bildirim)". Her seçenekte bir `d-flow` diyagramı olsun.
- Her soruda 2-4 seçenek ve **tam olarak bir** `recommended`. Gerçekten savunulabilir seçenekler sun; öneriyi parlatmak için zayıf seçenek uydurma. Önerinin gerekçesi `desc` içinde bir cümle.
- `pros`/`cons`: her biri en fazla 2 madde, her madde tek kısa cümle. Asıl farkı yaz ("video oynarken de açılır"), genel laf yazma ("kullanıcı dostu").
- Bir sorunun bağlamı gerekiyorsa `why` alanına tek cümle yaz: neden şimdi karar vermemiz gerektiği ya da neyi etkilediği.

### 3. Mockup'ları çiz

`references/mockup-kit.md`'yi oku; sınıflar ve örnekler orada. Kurallar:

- Arayüz sorusunda her seçenek **aynı ekranı** çizer, yalnızca tartışılan öğe değişir ve `m-hl` ile işaretlenir. Kullanıcı farkı bir bakışta görmeli.
- Gerçek metin kullan, kısa: "Özetle", "Basit · Normal · Detaylı", "12:30'da". Lorem ipsum yok, emoji yok; kalan yerleri `m-line` iskeletiyle doldur.
- Akış sorusunda (ör. bekleme ekranı) ekranın o anki halini çiz: `m-steps`, `m-toast`, `m-sheet`.
- Mimari sorusunda telefon yerine `d-flow` diyagramı.
- Görsel gerektirmeyen bir seçenekte (ör. "ilk sürümde yok") `mock` alanını boş bırakabilirsin.

### 4. Planı yaz ve derle

Planı scratchpad'e `plan.json` olarak yaz:

```json
{
  "id": "kisa-tireli-ad",
  "title": "Sayfanın 2-5 kelimelik adı",
  "project": "Proje adı",
  "date": "13 Aralık 2026",
  "context": "Ne yapıyoruz, 1-2 cümle.",
  "facts": ["Sabit karar 1", "Sabit karar 2"],
  "mockAccent": "#5e5ae1",
  "questions": [
    {
      "id": "buton-yeri",
      "group": "Tasarım",
      "short": "Buton yeri",
      "question": "Özetle butonu nerede dursun?",
      "why": "İsteğe bağlı tek cümle bağlam.",
      "multi": false,
      "options": [
        {"id": "ust", "label": "Üst çubukta", "recommended": true,
         "desc": "Tek cümle ne olduğu ve (önerildiyse) neden.",
         "pros": ["…"], "cons": ["…"],
         "mock": "<div class=\"phone\">…</div>"}
      ]
    }
  ]
}
```

`short` ölçekte görünen etikettir (≤24 karakter). `multi: true` yalnızca seçenekler birbirini dışlamıyorsa (ör. "ilk sürümde hangileri olsun").

```bash
python3 -I ~/.claude/skills/artifact-planner/scripts/build.py <scratchpad>/plan.json <scratchpad>/<id>.html
```

Hata verirse mesajdaki eksiği düzelt ve tekrar derle.

### 5. Yayınla

claude-artifacts sunucusuyla: bu oturumda ilk yayınsa önce `guide` (`topic: "pages"`) çağır, sonra `publish_files` ile `<id>.html`'i `index.html` olarak yayınla, `title` plan başlığı, `icon` "plan". Artifact private başlar; paylaşımı kullanıcı yapar. Sayfayı düzeltmen gerekirse aynı dosyayı yeniden derleyip `slug` ve `base_version` ile tekrar yayınla (aynı `id`'yi koru ki kullanıcının tarayıcıda kayıtlı seçimleri kaybolmasın).

Kullanıcıya: linki ver, bir cümleyle ne olduğunu söyle, kaç soru olduğunu ve seçim bitince alttaki "Promptu kopyala" butonuyla metni buraya yapıştırmasını iste. Soruları sohbette ayrıca listeleme; sayfa onun için var.

### 6. Seçimler geri gelince

Kullanıcı `/artifact-planner kararları: …` ile başlayan metni yapıştırır. Bu, onun kararlarıdır:

- Notlar seçenek açıklamasından önce gelir. "Kendi fikrim" satırı seçeneklerin yerine geçer.
- "Seçmedim (önerin: X; onunla ilerle)" satırını X seçilmiş say.
- Kararları 3-8 satırda özetle; çelişki ya da notta belirsizlik varsa sadece onları sor.
- Sonra kullanıcının istediği sonraki adıma geç (genelde `/plan_steps` ya da doğrudan uygulama). İstediği belli değilse bir cümleyle sor.
- Kararlar başka oturumlarda da lazım olacaksa (ör. bir plan dosyasına girecekse) oraya yaz.

## Metin üslubu

Türkçe, kısa, somut. Pazarlama dili yok ("sorunsuz", "güçlü", "kusursuz deneyim"), emoji yok, ünlem yok. Seçenek etiketi 2-5 kelime. Kullanıcı bu sayfayı telefonda da açabilir: uzun paragraf yazma.
