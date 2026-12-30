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
      setInfo((r as any).message || 'Parola güncellendi.');
      setMode('login');
      setPassword('');
      setNewPassword('');
      setRecoveryKeyInput('');
    } catch (err: any) { setError(err.message || 'Kurtarma başarısız.'); }
    finally { setBusy(false); }
  }

  if (recoveryKey) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
        <div className="w-full max-w-md rounded-2xl p-6" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}>
          <div className="text-sm font-medium" style={{ color: 'var(--muted)' }}>VOYN</div>
          <h1 className="text-2xl font-semibold mt-2 mb-2">Kurtarma anahtarın</h1>
          <p className="text-sm mb-4" style={{ color: 'var(--muted)' }}>Bu anahtar bir kez gösterilir. Güvenli bir yere not et.</p>
          <div className="rounded-xl p-4 font-mono text-center text-base tracking-wider select-all" style={{ background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--accent2)' }}>
            {recoveryKey}
          </div>
          <button onClick={() => { navigator.clipboard?.writeText(recoveryKey); }} className="mt-3 w-full py-3 rounded-xl" style={{ background: 'var(--bg2)', border: '1px solid var(--line)' }}>Kopyala</button>
          <button onClick={() => setRecoveryKey(null)} className="mt-3 w-full py-3 rounded-xl font-medium text-white" style={{ background: 'var(--accent)' }}>Devam et</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl mb-4" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}>
            <svg width="28" height="28" viewBox="0 0 512 512" aria-hidden="true">
              <path d="M145 165 L210 350 L256 245 L302 350 L367 165" fill="none" stroke="currentColor" strokeWidth="34" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--accent)' }} />
            </svg>
          </div>
          <h1 className="text-4xl font-semibold tracking-tight">VOYN</h1>
          <p className="mt-2 text-base" style={{ color: 'var(--muted)' }}>Naber Voyn?</p>
        </div>

        <div className="rounded-2xl p-6" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}>
          {mode === 'welcome' && (
            <div className="space-y-3">
              <p className="text-sm mb-4" style={{ color: 'var(--muted)' }}>Giriş yap ya da yeni hesap aç.</p>
              <button onClick={() => setMode('login')} className="w-full py-3 rounded-xl font-medium text-white" style={{ background: 'var(--accent)' }}>Giriş yap</button>
              <button onClick={() => setMode('register')} className="w-full py-3 rounded-xl" style={{ background: 'transparent', border: '1px solid var(--line)' }}>Hesap oluştur</button>
              <button onClick={() => setMode('recover')} className="w-full py-2 text-sm" style={{ color: 'var(--muted)' }}>Şifremi / PIN’imi unuttum</button>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={onLogin} className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold">Giriş yap</h2>
              </div>
              <Field label="Kullanıcı adı">
                <input value={username} onChange={e=>setUsername(e.target.value)} className="input" autoComplete="username" placeholder="kullanıcı adın" required />
              </Field>
              <Field label="PIN">
                <input type="password" inputMode="numeric" value={password} onChange={e=>setPassword(e.target.value)} className="input" autoComplete="current-password" placeholder="6 haneli PIN" required />
              </Field>
              {error && <p className="text-sm" style={{ color: 'var(--danger)' }}>{error}</p>}
              {info && <p className="text-sm" style={{ color: 'var(--success)' }}>{info}</p>}
              <button disabled={busy} className="w-full py-3 rounded-xl font-medium text-white disabled:opacity-60" style={{ background: 'var(--accent)' }}>{busy ? 'Giriş yapılıyor...' : 'Giriş yap'}</button>
              <button type="button" onClick={()=>{setMode('welcome'); setError('');}} className="w-full py-2 text-sm" style={{ color: 'var(--muted)' }}>Geri</button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={onRegister} className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold">Hesap oluştur</h2>
                <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>Kullanıcı adı ve 6 haneli PIN yeterli.</p>
              </div>
              <Field label="Kullanıcı adı">
                <input value={username} onChange={e=>setUsername(e.target.value)} className="input" placeholder="örn. fatih" autoComplete="username" required />
              </Field>
              <Field label="Görünen ad (isteğe bağlı)">
                <input value={displayName} onChange={e=>setDisplayName(e.target.value)} className="input" placeholder="Adın" />
              </Field>
              <Field label="PIN (6 hane)">
                <input type="password" inputMode="numeric" maxLength={6} value={password} onChange={e=>setPassword(e.target.value.replace(/\D/g,'').slice(0,6))} className="input" autoComplete="new-password" placeholder="••••••" required />
              </Field>
              {error && <p className="text-sm" style={{ color: 'var(--danger)' }}>{error}</p>}
              <button disabled={busy} className="w-full py-3 rounded-xl font-medium text-white disabled:opacity-60" style={{ background: 'var(--accent)' }}>{busy ? 'Oluşturuluyor...' : 'Hesap oluştur'}</button>
              <button type="button" onClick={()=>{setMode('welcome'); setError('');}} className="w-full py-2 text-sm" style={{ color: 'var(--muted)' }}>Geri</button>
            </form>
          )}

          {mode === 'recover' && (
            <form onSubmit={onRecover} className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold">Hesabı kurtar</h2>
                <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>Kurtarma anahtarınla yeni PIN belirle.</p>
              </div>
              <Field label="Kullanıcı adı">
                <input value={username} onChange={e=>setUsername(e.target.value)} className="input" required />
              </Field>
              <Field label="Kurtarma anahtarı">
                <input value={recoveryKeyInput} onChange={e=>setRecoveryKeyInput(e.target.value)} className="input font-mono" placeholder="XXXX-XXXX-..." required />
              </Field>
              <Field label="Yeni PIN (6 hane)">
                <input type="password" inputMode="numeric" maxLength={6} value={newPassword} onChange={e=>setNewPassword(e.target.value.replace(/\D/g,'').slice(0,6))} className="input" required />
              </Field>
              {error && <p className="text-sm" style={{ color: 'var(--danger)' }}>{error}</p>}
              {info && <p className="text-sm" style={{ color: 'var(--success)' }}>{info}</p>}
              <button disabled={busy} className="w-full py-3 rounded-xl font-medium text-white disabled:opacity-60" style={{ background: 'var(--accent)' }}>{busy ? 'Kontrol ediliyor...' : 'PIN’i sıfırla'}</button>
              <button type="button" onClick={()=>{setMode('welcome'); setError('');}} className="w-full py-2 text-sm" style={{ color: 'var(--muted)' }}>Geri</button>
            </form>
          )}
        </div>

        <p className="text-center text-xs mt-5" style={{ color: 'var(--muted)' }}>Özel sohbetler, yakın insanlar.</p>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><div className="text-sm mb-1.5" style={{ color: 'var(--muted)' }}>{label}</div>{children}</label>;
}
