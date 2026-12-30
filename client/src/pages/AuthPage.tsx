import { useState } from 'react';
import { useSession } from '../lib/session';
import { authApi } from '../lib/api';

type Mode = 'welcome' | 'login' | 'register' | 'recover';

export default function AuthPage() {
  const { login, register } = useSession();
  const [mode, setMode] = useState<Mode>('welcome');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);

  async function onLogin(e: React.FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try { await login(username.trim(), password); }
    catch (err: any) { setError(err.message || 'Giriş başarısız.'); }
    finally { setBusy(false); }
  }
  async function onRegister(e: React.FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const r = await register({ username: username.trim(), password, displayName: displayName.trim() || undefined });
      setRecoveryKey(r.recoveryKey || null);
    } catch (err: any) { setError(err.message || 'Kayıt başarısız.'); }
    finally { setBusy(false); }
  }
  async function onRecover(e: React.FormEvent) {
    e.preventDefault(); setError(''); setInfo(''); setBusy(true);
    try {
      const r = await authApi.recover({ username: username.trim(), recoveryKey: recoveryKeyInput.trim(), newPassword });
      setInfo(r.message || 'Parola güncellendi.');
      setMode('login');
      setPassword('');
      setNewPassword('');
      setRecoveryKeyInput('');
    } catch (err: any) { setError(err.message || 'Kurtarma başarısız.'); }
    finally { setBusy(false); }
  }

  if (recoveryKey) {
    return (
      <div className="min-h-screen bg-[#101525] text-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#202A45] border border-white/5 rounded-3xl p-6 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-[#8B5CF6]/20 text-[#8B5CF6] flex items-center justify-center text-2xl font-bold mb-4">V</div>
          <h1 className="text-2xl font-bold mb-2">Kurtarma anahtarın</h1>
          <p className="text-[#AAB4C8] text-sm mb-4">Bu anahtar sadece bir kez gösterilir. Güvenli bir yere not et. Parolanı unutursan hesabını bununla kurtarabilirsin.</p>
          <div className="bg-[#101525] border border-[#8B5CF6]/30 rounded-2xl p-4 font-mono text-center text-lg tracking-wider text-[#2DD4BF] select-all">
            {recoveryKey}
          </div>
          <button onClick={() => { navigator.clipboard?.writeText(recoveryKey); }} className="mt-3 w-full py-3 rounded-xl bg-[#1C2540] text-[#F8FAFC] hover:bg-[#263055] transition">Kopyala</button>
          <button onClick={() => setRecoveryKey(null)} className="mt-3 w-full py-3 rounded-xl bg-[#8B5CF6] text-white font-semibold hover:opacity-90 transition">Anahtarı sakladım, devam et</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#101525] text-[#F8FAFC] flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid md:grid-cols-2 gap-6 items-center">
        <div className="p-4 md:p-8">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#8B5CF6] to-[#2DD4BF] flex items-center justify-center text-2xl font-black mb-6 shadow-lg shadow-[#8B5CF6]/20">V</div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight">VOYN</h1>
          <p className="mt-3 text-lg text-[#AAB4C8] max-w-md">Private conversations. Closer connections.</p>
          <div className="mt-8 space-y-3 text-sm text-[#AAB4C8]">
            <div className="flex items-center gap-3"><span className="w-2 h-2 rounded-full bg-[#2DD4BF]" />Gerçek zamanlı güvenli mesajlaşma</div>
            <div className="flex items-center gap-3"><span className="w-2 h-2 rounded-full bg-[#8B5CF6]" />Ebeveyn kontrollü çocuk hesapları</div>
            <div className="flex items-center gap-3"><span className="w-2 h-2 rounded-full bg-[#34D399]" />Çoklu cihaz desteği</div>
          </div>
        </div>

        <div className="bg-[#202A45] border border-white/5 rounded-3xl p-6 md:p-8 shadow-2xl">
          {mode === 'welcome' && (
            <div>
              <h2 className="text-2xl font-semibold mb-2">Hoş geldin</h2>
              <p className="text-[#AAB4C8] mb-6">Güvenli sohbetin için giriş yap veya hesap oluştur.</p>
              <div className="space-y-3">
                <button onClick={() => setMode('login')} className="w-full py-3 rounded-xl bg-[#8B5CF6] text-white font-semibold hover:opacity-90 transition">Giriş yap</button>
                <button onClick={() => setMode('register')} className="w-full py-3 rounded-xl bg-[#1C2540] text-[#F8FAFC] hover:bg-[#263055] transition">Hesap oluştur</button>
                <button onClick={() => setMode('recover')} className="w-full py-3 rounded-xl text-[#AAB4C8] hover:text-[#F8FAFC] transition">Hesap kurtarma</button>
              </div>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={onLogin} className="space-y-4">
              <div>
                <h2 className="text-2xl font-semibold">Giriş yap</h2>
                <p className="text-[#AAB4C8] text-sm mt-1">Kullanıcı adın ve parolanla devam et.</p>
              </div>
              <Field label="Kullanıcı adı"><input value={username} onChange={e=>setUsername(e.target.value)} className="input" autoComplete="username" required /></Field>
              <Field label="PIN / Şifre"><input type="password" inputMode="numeric" value={password} onChange={e=>setPassword(e.target.value)} className="input" autoComplete="current-password" required /></Field>
              {error && <p className="text-[#F87171] text-sm">{error}</p>}
              {info && <p className="text-[#34D399] text-sm">{info}</p>}
              <button disabled={busy} className="w-full py-3 rounded-xl bg-[#8B5CF6] text-white font-semibold hover:opacity-90 transition disabled:opacity-60">{busy ? 'Giriş yapılıyor...' : 'Giriş yap'}</button>
              <button type="button" onClick={()=>{setMode('welcome'); setError('');}} className="w-full py-2 text-[#AAB4C8] hover:text-[#F8FAFC]">Geri</button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={onRegister} className="space-y-4">
              <div>
                <h2 className="text-2xl font-semibold">Hesap oluştur</h2>
                <p className="text-[#AAB4C8] text-sm mt-1">Yetişkin hesabı oluştur. Çocuk hesapları giriş sonrası ebeveyn panelinden eklenir.</p>
              </div>
              <Field label="Görünen ad"><input value={displayName} onChange={e=>setDisplayName(e.target.value)} className="input" placeholder="Örn. Fatih" /></Field>
              <Field label="Kullanıcı adı"><input value={username} onChange={e=>setUsername(e.target.value)} className="input" placeholder="örn. fatih" autoComplete="username" required /></Field>
              <Field label="PIN (6 hane)"><input type="password" inputMode="numeric" maxLength={6} value={password} onChange={e=>setPassword(e.target.value.replace(/\D/g,'').slice(0,6))} className="input" autoComplete="new-password" required /></Field>
              <p className="text-xs text-[#AAB4C8]">6 haneli PIN yeterli (sadece rakam).</p>
              {error && <p className="text-[#F87171] text-sm">{error}</p>}
              <button disabled={busy} className="w-full py-3 rounded-xl bg-[#8B5CF6] text-white font-semibold hover:opacity-90 transition disabled:opacity-60">{busy ? 'Oluşturuluyor...' : 'Hesap oluştur'}</button>
              <button type="button" onClick={()=>{setMode('welcome'); setError('');}} className="w-full py-2 text-[#AAB4C8] hover:text-[#F8FAFC]">Geri</button>
            </form>
          )}

          {mode === 'recover' && (
            <form onSubmit={onRecover} className="space-y-4">
              <div>
                <h2 className="text-2xl font-semibold">Hesap kurtarma</h2>
                <p className="text-[#AAB4C8] text-sm mt-1">Kurtarma anahtarınla yeni parola belirle.</p>
              </div>
              <Field label="Kullanıcı adı"><input value={username} onChange={e=>setUsername(e.target.value)} className="input" required /></Field>
              <Field label="Kurtarma anahtarı"><input value={recoveryKeyInput} onChange={e=>setRecoveryKeyInput(e.target.value)} className="input font-mono" placeholder="XXXX-XXXX-..." required /></Field>
              <Field label="Yeni PIN (6 hane)"><input type="password" inputMode="numeric" maxLength={6} value={newPassword} onChange={e=>setNewPassword(e.target.value.replace(/\D/g,'').slice(0,6))} className="input" required /></Field>
              {error && <p className="text-[#F87171] text-sm">{error}</p>}
              {info && <p className="text-[#34D399] text-sm">{info}</p>}
              <button disabled={busy} className="w-full py-3 rounded-xl bg-[#8B5CF6] text-white font-semibold hover:opacity-90 transition disabled:opacity-60">{busy ? 'Kontrol ediliyor...' : 'PIN’i sıfırla'}</button>
              <button type="button" onClick={()=>{setMode('welcome'); setError('');}} className="w-full py-2 text-[#AAB4C8] hover:text-[#F8FAFC]">Geri</button>
            </form>
          )}
        </div>
      </div>
      <style>{`
        .input { width:100%; padding:0.85rem 1rem; border-radius:0.9rem; background:#101525; border:1px solid rgba(255,255,255,0.08); color:#F8FAFC; outline:none; }
        .input:focus { border-color:#8B5CF6; box-shadow:0 0 0 3px rgba(139,92,246,0.15); }
      `}</style>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><div className="text-sm text-[#AAB4C8] mb-1.5">{label}</div>{children}</label>;
}
