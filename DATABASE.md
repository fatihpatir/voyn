# VOYN Veritabanı

Veritabanı: PostgreSQL
ORM: Prisma (`server/prisma/schema.prisma`)

## Ana tablolar

- `User`: hesap kimliği, kullanıcı adı, rol
- `UserProfile`: görünen ad, durum, gizlilik tercihleri
- `UserCredential`: parola hash, başarısız deneme/lock
- `RecoveryKey`: kurtarma anahtarı hash
- `Device`: cihaz kaydı
- `Session`: refresh token hash, süre, revoke
- `GuardianRelationship`: ebeveyn-çocuk bağı
- `ContactPermission`: çocuğun izinli kişileri
- `Conversation`: direct/group sohbet
- `ConversationMember`: üyelik, rol, okuma zamanı
- `Message`: mesaj içeriği, tür, clientMessageId
- `MessageReceipt`: iletildi/okundu
- `Group`: grup meta
- `VoiceAttachment`: ses dosyası meta
- `PushSubscription`: web push aboneliği
- `NotificationPreference`: bildirim ayarları
- `AuditLog`: güvenlik olayı kaydı

## Önemli kurallar

- `User.usernameNorm` unique (case-insensitive benzersizlik için normalize edilmiş alan)
- `Message (senderId, clientMessageId)` unique (idempotency)
- `ConversationMember (conversationId, userId)` unique
- `GuardianRelationship (guardianId, childId)` unique

## Migration

```bash
cd server
npx prisma migrate dev --name init
```

Üretim:

```bash
npx prisma migrate deploy
```
