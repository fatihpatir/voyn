# VOYN Mimari

## Genel

VOYN iki ana parçadan oluşur:

- `client/`: React + TypeScript + Vite PWA istemcisi
- `server/`: Express + Socket.IO + Prisma API

İletişim:
- REST API: `/api/*`
- Gerçek zamanlı: Socket.IO (JWT access token ile kimlik doğrulama)

## Modüller (server)

- `routes/auth.ts`: kayıt, giriş, refresh, logout, kurtarma
- `routes/users.ts`: profil, parola, cihaz yönetimi
- `routes/guardian.ts`: çocuk hesabı, izinli kişiler, çocuk cihazları
- `routes/conversations.ts`: sohbet listesi, direct/group oluşturma, mesajlar, okundu
- `routes/uploads.ts`: sesli mesaj yükleme ve korumalı dosya servisi
- `routes/push.ts`: push aboneliği ve bildirim tercihleri
- `socket.ts`: Socket.IO auth, oda yönetimi, presence, typing
- `middleware/`: auth ve hata yönetimi

## Kimlik modeli

- Kullanıcı rolleri: `ADULT`, `PARENT`, `CHILD`
- `usernameNorm` (lowercase) ile case-insensitive benzersizlik
- Oturum: access token (kısa ömür) + refresh token (dönen, hash'li saklama)
- Cihaz: her girişte cihaz kaydı, `DEVICE_LIMIT` ile sınır

## Çocuk güvenliği

Sunucu tarafı zorunlu kontroller:
- Çocuk için direct sohbet oluşturma/gönderme öncesi `ContactPermission` kontrolü
- Çocuk başka bir kullanıcıyla izinsiz konuşamaz
- Çocuk gruba yalnızca yetkili ebeveyn tarafından eklenebilir (MVP kuralı)
- İzin kaldırılınca sonraki mesaj/gönderim denemeleri sunucuda reddedilir

## Mesajlaşma

- `Conversation` + `ConversationMember` + `Message` modeli
- Direct sohbetler iki üyeli
- Grup sohbetlerinde `Group` kaydı
- Mesaj gönderiminde üyelik + çocuk izin kontrolü
- `clientMessageId` ile idempotency (aynı istemci mesajının tekrar kaydı engellenir)
- Socket olayı: `message:new`, `conversation:read`, `presence:*`, `typing`

## Medya

- Sesli mesajlar `server/uploads/voices` altında saklanır
- Dosya erişimi auth kontrollüdür (sohbet üyesi olma şartı)
- Dosya boyutu sınırı `MAX_VOICE_BYTES`

## PWA

- `manifest.webmanifest`
- `sw.js` temel shell cache + push notification handler
- iOS kısıtları dokümantasyonda belirtilmiştir
