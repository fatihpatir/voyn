# VOYN Güvenlik

## Uygulanan önlemler

- **Parola hashleme:** Argon2id
- **Parola politikası:** min 8 karakter, büyük/küçük harf ve rakam
- **Oturum:** JWT access + refresh, refresh token DB'de hashli saklanır, rotation uygulanır
- **Oturum iptali:** cihaz/oturum revoke
- **Rate limit:** login/register/recover endpointlerinde
- **Input doğrulama:** Zod ile istek doğrulama
- **Güvenlik başlıkları:** Helmet
- **CORS:** yapılandırılmış origin
- **Yetki kontrolü:** sohbet üyeliği ve çocuk izinleri sunucu tarafında
- **Ses dosyası erişimi:** auth + sohbet üyeliği kontrolü
- **Kurtarma anahtarı:** sadece bir kez gösterilir, sunucuda hash saklanır

## Çocuk güvenliği modeli

- Çocuk hesabı `CHILD` rolündedir.
- Guardian-child ilişkisi `GuardianRelationship` tablosundadır.
- İzinli kişi `ContactPermission` ile tutulur.
- Mesaj gönderme ve direct sohbet açma sırasında sunucu izin kontrolü yapar.
- Frontend gizlemesi güvenlik sınırı değildir.

## Bilinen sınırlar / sonraki adımlar

- E2EE (uçtan uca şifreleme) bu MVP'de uygulanmadı.
- Push gönderimi için VAPID anahtarları yapılandırılmalıdır; yoksa push sessizce devre dışı kalabilir.
- Üretimde HTTPS, güvenli secret yönetimi ve log/izleme zorunludur.
- Dosya depolama yerel disktedir; üretimde S3/uyumlu obje depolama önerilir.
- CSRF riski cookie tabanlı oturum kullanılmadığı için sınırlıdır (Bearer token kullanılıyor); yine de üretimde origin/HTTPS sıkılaştırılmalı.
