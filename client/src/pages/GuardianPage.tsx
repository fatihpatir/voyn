import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useSession } from '../lib/session';

export default function GuardianPage() {
  const { user } = useSession();
  const [children, setChildren] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [childForm, setChildForm] = useState({ username: '', password: '', displayName: '' });
  const [createdRecoveryKey, setCreatedRecoveryKey] = useState<string | null>(null);
  const [contactInputs, setContactInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const r = await api<{ children: any[] }>('/guardian/children');
      setChildren(r.children);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function createChild(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setInfo('');
    try {
      const r = await api<any>('/guardian/children', { method: 'POST', body: JSON.stringify(childForm) });
      setCreatedRecoveryKey(r.recoveryKey);
      setInfo(`Çocuk hesabı oluşturuldu: ${r.child.username}`);
      setChildForm({ username: '', password: '', displayName: '' });
      await load();
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function addContact(childId: string) {
    const username = (contactInputs[childId] || '').trim();
    if (!username) return;
    setBusy(true); setError(''); setInfo('');
    try {
      await api(`/guardian/children/${childId}/contacts`, { method: 'POST', body: JSON.stringify({ username }) });
      setContactInputs(p => ({ ...p, [childId]: '' }));
      setInfo('Kişi izni eklendi.');
      await load();
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function removeContact(childId: string, contactId: string) {
    setBusy(true); setError('');
    try {
      await api(`/guardian/children/${childId}/contacts/${contactId}`, { method: 'DELETE' });
      await load();
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function revokeDevice(childId: string, deviceId: string) {
    setBusy(true); setError('');
    try {
      await api(`/guardian/children/${childId}/devices/${deviceId}/revoke`, { method: 'POST' });
      await load();
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen bg-[#101525] text-[#F8FAFC]">
      <div className="max-w-6xl mx-auto p-4 md:p-6">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <Link to="/" className="px-3 py-2 rounded-xl bg-[#1C2540] hover:bg-[#263055]">← Sohbetler</Link>
            <div>
              <h1 className="text-2xl font-bold">Ebeveyn Paneli</h1>
              <p className="text-sm text-[#AAB4C8]">Çocuk hesaplarını ve izinli kişileri yönet.</p>
            </div>
          </div>
          <div className="text-sm text-[#AAB4C8]">{user?.displayName} (@{user?.username})</div>
        </div>

        {error && <div className="mb-4 p-3 rounded-xl bg-[#F87171]/10 text-[#F87171] border border-[#F87171]/20">{error}</div>}
        {info && <div className="mb-4 p-3 rounded-xl bg-[#34D399]/10 text-[#34D399] border border-[#34D399]/20">{info}</div>}

        <div className="grid lg:grid-cols-[380px_1fr] gap-6">
          <div className="bg-[#202A45] border border-white/5 rounded-3xl p-5">
            <h2 className="text-lg font-semibold mb-1">Çocuk hesabı oluştur</h2>
            <p className="text-sm text-[#AAB4C8] mb-4">Çocuk için kullanıcı adı ve parola belirle. Kurtarma anahtarını güvenli sakla.</p>
            <form onSubmit={createChild} className="space-y-3">
              <Input label="Çocuğun görünen adı" value={childForm.displayName} onChange={v=>setChildForm(f=>({...f, displayName:v}))} placeholder="Örn. Ali" />
              <Input label="Kullanıcı adı" value={childForm.username} onChange={v=>setChildForm(f=>({...f, username:v}))} placeholder="örn. ali" />
              <Input label="Parola" type="password" value={childForm.password} onChange={v=>setChildForm(f=>({...f, password:v}))} placeholder="Güçlü parola" />
              <button disabled={busy} className="w-full py-3 rounded-xl bg-[#8B5CF6] text-white font-semibold hover:opacity-90 disabled:opacity-60">Çocuk hesabı oluştur</button>
            </form>

            {createdRecoveryKey && (
              <div className="mt-4 p-4 rounded-2xl bg-[#101525] border border-[#2DD4BF]/20">
                <div className="text-sm text-[#AAB4C8] mb-2">Çocuk hesabı kurtarma anahtarı (tek seferlik):</div>
                <div className="font-mono text-[#2DD4BF] break-all">{createdRecoveryKey}</div>
                <button onClick={() => navigator.clipboard?.writeText(createdRecoveryKey)} className="mt-2 text-sm text-[#8B5CF6] hover:underline">Kopyala</button>
              </div>
            )}

            <div className="mt-6 p-4 rounded-2xl bg-[#101525] border border-white/5 text-sm text-[#AAB4C8]">
              <div className="font-medium text-[#F8FAFC] mb-2">Hızlı senaryo</div>
              <ol className="list-decimal list-inside space-y-1">
                <li>Çocuk hesabı oluştur.</li>
                <li>Aşağıdan çocuğa izinli kişi olarak <span className="text-[#2DD4BF]">@{user?.username}</span> ekle.</li>
                <li>İstersen “Anne” gibi başka yetişkin hesabı da ekle.</li>
                <li>Çocuk giriş yaptığında izinli kişiler görünür.</li>
              </ol>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Çocuk hesapları</h2>
              <button onClick={load} className="px-3 py-2 rounded-xl bg-[#1C2540] hover:bg-[#263055] text-sm">Yenile</button>
            </div>
            {loading && <div className="text-[#AAB4C8]">Yükleniyor...</div>}
            {!loading && children.length === 0 && (
              <div className="bg-[#202A45] border border-white/5 rounded-3xl p-6 text-[#AAB4C8]">Henüz çocuk hesabı yok.</div>
            )}
            {children.map(child => (
              <div key={child.id} className="bg-[#202A45] border border-white/5 rounded-3xl p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-lg font-semibold">{child.displayName || child.username}</div>
                    <div className="text-sm text-[#AAB4C8]">@{child.username} · Çocuk hesabı</div>
                  </div>
                  <div className="text-xs px-2 py-1 rounded-lg bg-[#2DD4BF]/10 text-[#2DD4BF] border border-[#2DD4BF]/20">Aktif</div>
                </div>

                <div className="mt-4">
                  <div className="text-sm font-medium mb-2">İzinli kişiler</div>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {child.allowedContacts?.length ? child.allowedContacts.map((c: any) => (
                      <span key={c.permissionId} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#101525] border border-white/5 text-sm">
                        <span>{c.displayName || c.username}</span>
                        <span className="text-[#AAB4C8]">@{c.username}</span>
                        <button onClick={() => removeContact(child.id, c.userId)} className="text-[#F87171] hover:opacity-80">×</button>
                      </span>
                    )) : <span className="text-sm text-[#AAB4C8]">Henüz izinli kişi yok.</span>}
                  </div>
                  <div className="flex gap-2">
                    <input value={contactInputs[child.id] || ''} onChange={e => setContactInputs(p => ({ ...p, [child.id]: e.target.value }))} placeholder="Kullanıcı adı ekle (örn. baba)" className="input flex-1" />
                    <button disabled={busy} onClick={() => addContact(child.id)} className="px-4 py-2 rounded-xl bg-[#2DD4BF] text-[#101525] font-semibold">İzin ver</button>
                  </div>
                  <p className="text-xs text-[#AAB4C8] mt-2">Not: İzin eklemek sunucu tarafında kontrol edilir. İzni kaldırılan kişi çocuğa mesaj gönderemez.</p>
                </div>

                <div className="mt-4">
                  <div className="text-sm font-medium mb-2">Cihazlar</div>
                  <div className="space-y-2">
                    {child.devices?.length ? child.devices.map((d: any) => (
                      <div key={d.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#101525] border border-white/5">
                        <div>
                          <div className="text-sm">{d.deviceName} <span className="text-[#AAB4C8]">({d.platform})</span></div>
                          <div className="text-xs text-[#AAB4C8]">Son aktif: {new Date(d.lastActiveAt).toLocaleString('tr-TR')}</div>
                        </div>
                        <button onClick={() => revokeDevice(child.id, d.id)} className="text-sm text-[#F87171] hover:underline">Oturumu kapat</button>
                      </div>
                    )) : <div className="text-sm text-[#AAB4C8]">Henüz cihaz yok.</div>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <style>{`
        .input { width:100%; padding:0.85rem 1rem; border-radius:0.9rem; background:#101525; border:1px solid rgba(255,255,255,0.08); color:#F8FAFC; outline:none; }
        .input:focus { border-color:#8B5CF6; box-shadow:0 0 0 3px rgba(139,92,246,0.15); }
      `}</style>
    </div>
  );
}

function Input({ label, value, onChange, placeholder, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <label className="block">
      <div className="text-sm text-[#AAB4C8] mb-1.5">{label}</div>
      <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className="input" />
    </label>
  );
}
