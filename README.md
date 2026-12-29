# VOYN

**Private conversations. Closer connections.**

VOYN, gerçek zamanlı ve güvenlik odaklı bir özel mesajlaşma MVP'sidir. Bu sürüm; yetişkin/ebeveyn/çocuk rolleri, ebeveyn kontrollü çocuk iletişimi, birebir ve grup sohbeti, Socket.IO ile anlık mesajlaşma, çoklu cihaz oturum yönetimi, sesli mesaj ve PWA temelini içerir.

> Not: Bu repo, önceki bozuk VOYN sürümünün yerine sıfırdan yeniden hazırlanmıştır.

## Özellikler (MVP)

- Yetişkin kayıt/giriş (kullanıcı adı + parola)
- Argon2id parola hashleme, JWT access + refresh token rotation
- Tek kullanımlık kurtarma anahtarı (gösterildikten sonra yalnızca hash saklanır)
- Cihaz/oturum yönetimi (cihazları listeleme, kapatma)
- Ebeveyn paneli: çocuk hesabı oluşturma, izinli kişi ekleme/çıkarma, çocuk cihazlarını kapatma
- Çocuk güvenliği: sunucu tarafında izin kontrolü (izinsiz kişi çocuğa mesaj gönderemez / çocuk mesaj atamaz)
- Birebir sohbet + grup sohbeti
- Gerçek zamanlı mesajlaşma (Socket.IO)
- Mesaj geçmişi (PostgreSQL/Prisma)
- Sesli mesaj kaydı ve gönderimi (MediaRecorder)
- Konuşarak yazma (tarayıcı SpeechRecognition desteği varsa)
- PWA manifest + service worker (temel shell cache + push event handler)

## Teknoloji

- Frontend: React + TypeScript + Vite + Tailwind CSS
- Backend: Node.js + TypeScript + Express + Socket.IO
- DB: PostgreSQL + Prisma
- Test: Vitest (altyapı)

## Gereksinimler

- Node.js 20+ (önerilen 22)
- npm
- PostgreSQL 16+ (veya Docker)

## Kurulum (yerel)

### 1) Bağımlılıkları kur

```bash
cd server
npm install
npx prisma generate

cd ../client
npm install
```

### 2) Ortam değişkenleri

`server/.env` dosyası örnek olarak oluşturuldu. Gerekirse düzenleyin:

```bash
# server/.env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/voyn?schema=public
JWT_ACCESS_SECRET=...
JWT_REFRESH_SECRET=...
CLIENT_ORIGIN=http://localhost:5173
```

İstemci için isterseniz `client/.env`:

```bash
VITE_API_URL=http://localhost:4000/api
VITE_SOCKET_URL=http://localhost:4000
```

### 3) Veritabanını başlat

Docker ile:

```bash
docker compose up -d db
```

### 4) Migration

```bash
cd server
npx prisma migrate dev --name init
```

### 5) Uygulamayı çalıştır

İki terminal:

```bash
cd server
npm run dev
```

```bash
cd client
npm run dev
```

- API: http://localhost:4000
- Web: http://localhost:5173

## Docker Compose (tam stack)

```bash
docker compose up --build
```

> Not: `server/.env` dosyası compose tarafından okunur.

## Temel kabul senaryosu (manuel)

1. Yetişkin kullanıcı webden kayıt olur.
2. Ebeveyn Paneli'nden çocuk hesabı oluşturur.
3. Aynı panelde çocuğun izinli kişilerine ebeveynin kendi kullanıcı adını ekler.
4. Çocuk hesabı başka bir cihaz/tarayıcıda giriş yapar.
5. Çocuk izinli kişiyi görür ve mesaj gönderir.
6. Ebeveyn mesajı anlık alır, cevap verir.
7. Çocuk cevabı anlık görür.
8. Aynı hesap başka cihazda açıldığında sohbet geçmişi yüklenir.
9. İzinli olmayan kullanıcı çocuğa mesaj göndermeye çalışırsa sunucu reddeder.

## Güvenlik notları

- Parolalar düz metin saklanmaz (Argon2id).
- Çocuk iletişim izni frontend'e değil sunucuya dayanır.
- Refresh token rotation ve oturum iptali vardır.
- VAPID/Web Push anahtarları `.env` ile yapılandırılır (gerçek anahtar repoya koyulmaz).
- Uçtan uca şifreleme (E2EE) bu MVP'de iddia edilmez; mimari ileride eklemeye uygundur.

## Dokümantasyon

- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [SECURITY.md](./SECURITY.md)
- [DATABASE.md](./DATABASE.md)
- [API.md](./API.md)
- [DEPLOYMENT.md](./DEPLOYMENT.md)
- [TESTING.md](./TESTING.md)
