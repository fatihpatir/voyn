import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, authApi } from '../lib/api';
import { useSession } from '../lib/session';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export default function SettingsPage() {
  const { user, refreshMe } = useSession();
  const [devices, setDevices] = useState<any[]>([]);
  const [prefs, setPrefs] = useState<any>(null);
  const [displayName, setDisplayName] = useState('');
  const [statusText, setStatusText] = useState('');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function load() {
    try {
      const p = await api<any>('/users/me/profile');
      setDisplayName(p.user.profile?.displayName || '');
      setStatusText(p.user.profile?.statusText || '');
      setPrefs(p.user.notificationPreference);
      const d = await api<any>('/users/me/devices');
      setDevices(d.devices);
    } catch (e: any) { setErr(e.message); }
  }
  useEffect(() => { load(); }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      await api('/users/me/profile', { method: 'PATCH', body: JSON.stringify({ displayName, statusText }) });
      setMsg('Profil güncellendi.');
      await refreshMe();
      await load();
    } catch (e: any) { setErr(e.message); }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      await api('/users/me/change-password', { method: 'POST', body: JSON.stringify(pw) });
      setPw({ currentPassword: '', newPassword: '' });
      setMsg('Parola güncellendi.');
    } catch (e: any) { setErr(e.message); }
  }

  async function revokeDevice(id: string) {
    setErr(''); setMsg('');
    try { await api(`/users/me/devices/${id}/revoke`, { method: 'POST' }); setMsg('Cihaz oturumu kapatıldı.'); await load(); }
    catch (e: any) { setErr(e.message); }
  }

  async function revokeOthers() {
    setErr(''); setMsg('');
    try { const r = await api<any>('/users/me/devices/revoke-others', { method: 'POST' }); setMsg(`Diğer cihazlar kapatıldı (${r.revokedCount}).`); await load(); }
    catch (e: any) { setErr(e.message); }
  }

  async function regenRecovery(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      const r = await authApi.regenerateRecovery({ password: recoveryPassword });
      setNewRecoveryKey(r.recoveryKey);
      setRecoveryPassword('');
      setMsg('Yeni kurtarma anahtarı oluşturuldu. Güvenli bir yere kaydet.');
    } catch (e: any) { setErr(e.message); }
  }

  async function savePrefs(next: any) {
    setErr(''); setMsg('');
    try { const r = await api<any>('/push/preferences', { method: 'PATCH', body: JSON.stringify(next) }); setPrefs(r.preferences); setMsg('Bildirim ayarları güncellendi.'); }
    catch (e: any) { setErr(e.message); }
  }

  return (
    <div className="min-h-screen bg-[#101525] text-[#F8FAFC]">
      <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link to="/" className="px-3 py-2 rounded-xl bg-[#1C2540] hover:bg-[#263055]">← Sohbetler</Link>
            <div>
              <h1 className="text-2xl font-bold">Ayarlar</h1>
              <p className="text-sm text-[#AAB4C8]">Profil, güvenlik, cihazlar ve bildirimler.</p>
            </div>
          </div>
          <div className="text-sm text-[#AAB4C8]">@{user?.username} · {user?.role}</div>
        </div>

        {err && <div className="p-3 rounded-xl bg-[#F87171]/10 text-[#F87171] border border-[#F87171]/20">{err}</div>}
        {msg && <div className="p-3 rounded-xl bg-[#34D399]/10 text-[#34D399] border border-[#34D399]/20">{msg}</div>}

        <div className="grid md:grid-cols-2 gap-6">
          <Card title="Profil">
            <form onSubmit={saveProfile} className="space-y-3">
              <Field label="Görünen ad"><input className="input" value={displayName} onChange={e=>setDisplayName(e.target.value)} /></Field>
              <Field label="Durum"><input className="input" value={statusText} onChange={e=>setStatusText(e.target.value)} /></Field>
              <button className="btn-primary">Kaydet</button>
            </form>
          </Card>

          <Card title="Parola değiştir">
            <form onSubmit={changePassword} className="space-y-3">
              <Field label="Mevcut parola"><input type="password" className="input" value={pw.currentPassword} onChange={e=>setPw(p=>({...p,currentPassword:e.target.value}))} /></Field>
              <Field label="Yeni parola"><input type="password" className="input" value={pw.newPassword} onChange={e=>setPw(p=>({...p,newPassword:e.target.value}))} /></Field>
              <button className="btn-primary">Parolayı güncelle</button>
            </form>
          </Card>

          <Card title="Cihazlar">
            <div className="space-y-2 mb-3">
              {devices.map(d => (
                <div key={d.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#101525] border border-white/5">
                  <div>
                    <div className="text-sm">{d.deviceName} {d.isCurrent && <span className="text-[#2DD4BF]">(Bu cihaz)</span>}</div>
                    <div className="text-xs text-[#AAB4C8]">{d.platform} · Son aktif: {new Date(d.lastActiveAt).toLocaleString('tr-TR')}</div>
                  </div>
                  {!d.isCurrent && !d.revokedAt && <button onClick={()=>revokeDevice(d.id)} className="text-sm text-[#F87171] hover:underline">Kapat</button>}
                  {d.revokedAt && <span className="text-xs text-[#AAB4C8]">Kapatıldı</span>}
                </div>
              ))}
            </div>
            <button onClick={revokeOthers} className="px-4 py-2 rounded-xl bg-[#1C2540] hover:bg-[#263055] text-sm">Diğer tüm cihazlardan çıkış yap</button>
          </Card>

          <Card title="Bildirimler">
            <div className="space-y-3">
              <div className="text-sm text-[#AAB4C8]">Durum: {typeof Notification !== 'undefined' ? Notification.permission : 'desteklenmiyor'}</div>
              <button onClick={async () => {
                try {
                  if (!('serviceWorker' in navigator) || !('PushManager' in window)) { alert('Bu cihaz/tarayıcı push bildirim desteklemiyor.'); return; }
                  const perm = await Notification.requestPermission();
                  if (perm !== 'granted') { alert('Bildirim izni verilmedi.'); return; }
                  const reg = await navigator.serviceWorker.ready;
                  const vapid = (import.meta as any).env?.VITE_VAPID_PUBLIC_KEY || 'BOICbH6tcykFtOY2gbpOmld3BZwTL1aGrxNNiUoC_KQPqdWN4AgDuouoSlumbVRGm4M0HUAfwkgFhWaCtbOcSNI';
                  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid) });
                  const json = sub.toJSON() as any;
                  await api('/push/subscribe', { method: 'POST', body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }) });
                  alert('Bildirimler açıldı.');
                } catch (e:any) { alert('Hata: ' + (e?.message || e)); }
              }} className="btn-primary">Bildirimleri aç</button>
              <p className="text-xs text-[#AAB4C8]">iPhone’da ana ekrana ekleyip oradan açman gerekir.</p>
            </div>
          </Card>

      <Card title="Bildirim ayarları">
            {prefs ? (
              <div className="space-y-3">
                <Toggle label="Push bildirimleri" checked={!!prefs.pushEnabled} onChange={v=>savePrefs({pushEnabled:v})} />
                <Toggle label="Bildirim sesi" checked={!!prefs.soundEnabled} onChange={v=>savePrefs({soundEnabled:v})} />
                <Toggle label="Mesaj önizlemesi" checked={!!prefs.showPreview} onChange={v=>savePrefs({showPreview:v})} />
                <Toggle label="Tümünü sessize al" checked={!!prefs.muteAll} onChange={v=>savePrefs({muteAll:v})} />
                <p className="text-xs text-[#AAB4C8]">Tarayıcı/işletim sistemi izinleri ayrıca gereklidir. iOS için PWA Ana Ekran'a eklenmelidir.</p>
              </div>
            ) : <div className="text-[#AAB4C8] text-sm">Yükleniyor...</div>}
          </Card>

          <Card title="Kurtarma anahtarı">
            <p className="text-sm text-[#AAB4C8] mb-3">Yeni kurtarma anahtarı oluşturmak için mevcut parolanı doğrula. Eski anahtar geçersiz olur.</p>
            <form onSubmit={regenRecovery} className="space-y-3">
              <Field label="Mevcut parola"><input type="password" className="input" value={recoveryPassword} onChange={e=>setRecoveryPassword(e.target.value)} /></Field>
              <button className="btn-primary">Yeni kurtarma anahtarı oluştur</button>
            </form>
            {newRecoveryKey && (
              <div className="mt-3 p-3 rounded-xl bg-[#101525] border border-[#2DD4BF]/20">
                <div className="text-xs text-[#AAB4C8] mb-1">Yeni anahtar (tek seferlik):</div>
                <div className="font-mono text-[#2DD4BF] break-all">{newRecoveryKey}</div>
              </div>
            )}
          </Card>

          <Card title="Gizlilik ve güvenlik">
            <ul className="text-sm text-[#AAB4C8] space-y-2">
              <li>• Parolalar Argon2id ile hashlenir.</li>
              <li>• Oturumlar iptal edilebilir ve refresh token rotation kullanılır.</li>
              <li>• Çocuk iletişim izinleri sunucu tarafında zorunlu kontrol edilir.</li>
              <li>• Herkese açık kullanıcı arama yoktur.</li>
              <li>• Üretimde HTTPS zorunludur.</li>
            </ul>
          </Card>
        </div>
      </div>

      <style>{`
        .input { width:100%; padding:0.85rem 1rem; border-radius:0.9rem; background:#101525; border:1px solid rgba(255,255,255,0.08); color:#F8FAFC; outline:none; }
        .input:focus { border-color:#8B5CF6; box-shadow:0 0 0 3px rgba(139,92,246,0.15); }
        .btn-primary { padding:0.75rem 1rem; border-radius:0.9rem; background:#8B5CF6; color:white; font-weight:600; }
      `}</style>
    </div>
  );
}

function Card({ title, children }: { title: string; children: any }) {
  return <div className="bg-[#202A45] border border-white/5 rounded-3xl p-5"><h2 className="text-lg font-semibold mb-4">{title}</h2>{children}</div>;
}
function Field({ label, children }: { label: string; children: any }) {
  return <label className="block"><div className="text-sm text-[#AAB4C8] mb-1.5">{label}</div>{children}</label>;
}
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <span className="text-sm">{label}</span>
      <button type="button" onClick={() => onChange(!checked)} className={`w-11 h-6 rounded-full transition ${checked ? 'bg-[#8B5CF6]' : 'bg-[#3a4568]'} relative`}>
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition ${checked ? 'left-5' : 'left-0.5'}`} />
      </button>
    </label>
  );
}
