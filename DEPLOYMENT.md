# VOYN Dağıtım

## Geliştirme

1. PostgreSQL'i başlat (Docker önerilir).
2. `server/.env` ayarla.
3. `server`: `npm install && npx prisma generate && npx prisma migrate dev`
4. `server`: `npm run dev`
5. `client`: `npm install && npm run dev`

## Docker Compose

```bash
docker compose up --build
```

Servisler:
- db: PostgreSQL (5432)
- server: API + Socket.IO (4000)
- client: Vite dev server (5173)

## Üretim notları

- API ve client aynı domain altında servis edilebilir (client build'i server static olarak sunabilir).
- HTTPS zorunlu.
- JWT secret'ları güçlü ve gizli olmalı.
- VAPID anahtarları push için gerekli.
- Ses dosyaları için kalıcı disk/object storage.
- PostgreSQL yedekleme planı oluşturulmalı.
- Rate limit / WAF / gözlemleme (logs, metrics) eklenmeli.
