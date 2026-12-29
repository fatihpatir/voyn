# VOYN Test Notları

## Otomatik testler

Bu MVP iskeletinde Vitest yapılandırması server tarafında mevcuttur. Kapsamlı birim/e2e testleri için ek senaryolar yazılmalıdır.

Çalıştırma:

```bash
cd server
npm test
```

## Manuel kabul testi (çekirdek senaryo)

1. **Kayıt:** Yetişkin kullanıcı kayıt olur, kurtarma anahtarı gösterilir.
2. **Çocuk oluşturma:** Ebeveyn panelinden çocuk hesabı oluşturulur.
3. **İzin verme:** Çocuğun izinli kişilerine ebeveyn kendi kullanıcı adını ekler.
4. **Çocuk girişi:** Çocuk başka cihaz/tarayıcıda giriş yapar.
5. **İzinli liste:** Çocuk ana ekranda izinli kişiyi görür.
6. **Mesaj:** Çocuk ebeveyne mesaj gönderir.
7. **Anlık teslim:** Ebeveyn mesajı anında görür; cevap verir.
8. **Senkron:** Çocuk cevabı görür; aynı hesap başka cihazda açıldığında geçmiş gelir.
9. **Yetkisiz engel:** İzinli olmayan kullanıcı çocuğa direct mesaj/sohbet açamaz (API 403).

## Güvenlik kontrol listesi

- Aynı kullanıcı adı (case-insensitive) tekrar alınamıyor.
- Yanlış parola kilitleme/ret davranışı.
- Çocuk için izinsiz mesaj gönderimi sunucuda engelleniyor.
- İzin kaldırıldıktan sonra mesajlaşma engelleniyor.
- Oturum kapatılan cihaz erişemiyor.
