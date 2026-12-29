# VOYN API (Özet)

Base: `http://localhost:4000/api`

## Auth
- `POST /auth/register` — yetişkin kayıt (recoveryKey döner)
- `POST /auth/login` — giriş
- `POST /auth/refresh` — token yenileme
- `POST /auth/logout` — oturumu kapat
- `GET /auth/me` — mevcut kullanıcı
- `POST /auth/recovery-key/regenerate` — yeni kurtarma anahtarı
- `POST /auth/recover` — kurtarma anahtarı ile parola sıfırlama

## Users
- `GET /users/me/profile`
- `PATCH /users/me/profile`
- `POST /users/me/change-password`
- `GET /users/me/devices`
- `POST /users/me/devices/:id/revoke`
- `POST /users/me/devices/revoke-others`
- `PATCH /users/me/devices/:id`

## Guardian / Child
- `POST /guardian/children` — çocuk hesabı oluştur (ADULT/PARENT)
- `GET /guardian/children` — çocukları listele
- `POST /guardian/children/:childId/contacts` — çocuğa izinli kişi ekle
- `DELETE /guardian/children/:childId/contacts/:contactId` — izni kaldır
- `GET /guardian/children/:childId/devices`
- `POST /guardian/children/:childId/devices/:deviceId/revoke`
- `GET /guardian/child/allowed-contacts` — giriş yapan çocuğun izinli kişileri

## Conversations / Messages
- `GET /conversations`
- `POST /conversations/direct` `{ username }`
- `POST /conversations/group` `{ title, memberUsernames }`
- `GET /conversations/:id/messages?limit=&before=`
- `POST /conversations/:id/messages` `{ body, clientMessageId? }`
- `POST /conversations/:id/read`

## Uploads / Voice
- `POST /uploads/conversations/:id/voice` (multipart form: `audio`, `durationMs`, `clientMessageId`)
- `GET /uploads/voice/:file` (auth; audio playback için `?t=` token destekler)

## Push
- `POST /push/subscribe`
- `POST /push/unsubscribe`
- `GET /push/preferences`
- `PATCH /push/preferences`

## Socket.IO
Auth: `io(SOCKET_URL, { auth: { token } })`

Events:
- client -> server: `conversation:join`, `typing`
- server -> client: `message:new`, `conversation:read`, `presence:online`, `presence:offline`, `typing`
