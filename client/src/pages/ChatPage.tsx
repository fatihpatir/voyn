import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { io, Socket } from 'socket.io-client';
import { useSession } from '../lib/session';
import { api, getAccessToken } from '../lib/api';
import type { ConversationSummary, Message } from '../types';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (import.meta.env.PROD ? window.location.origin : 'http://localhost:4000');
const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:4000/api')).replace(/\/api$/, '');

type Contact = { userId: string; username: string; displayName: string; conversationId: string | null; lastMessageAt: string; lastMessage: string | null };
type ReqItem = { id: string; userId: string; username: string; displayName?: string; createdAt: string };

function loadAliases(myId?: string) {
  try { return JSON.parse(localStorage.getItem('voyn_aliases_' + (myId||'')) || '{}') as Record<string,string>; } catch { return {}; }
}
function saveAliases(myId: string, data: Record<string,string>) {
  localStorage.setItem('voyn_aliases_' + myId, JSON.stringify(data));
}
function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}
function playVoyn() {
  try {
    const u = new SpeechSynthesisUtterance('Voooyn');
    u.lang = 'tr-TR'; u.rate = 0.85; u.pitch = 1.05;
    window.speechSynthesis?.cancel();
    window.speechSynthesis?.speak(u);
  } catch {}
}

export default function ChatPage() {
  const { user, logout } = useSession();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [incoming, setIncoming] = useState<ReqItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [addName, setAddName] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [tab, setTab] = useState<'sohbetler' | 'istekler'>('sohbetler');
  const [aliases, setAliases] = useState<Record<string,string>>({});
  const [showInfo, setShowInfo] = useState(false);
  const [showTheme, setShowTheme] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const active = useMemo(() => conversations.find(c => c.id === activeId) || null, [conversations, activeId]);
  const activeContact = useMemo(() => contacts.find(c => c.conversationId === activeId) || null, [contacts, activeId]);

  async function loadAll(selectId?: string) {
    try {
      const [cRes, kRes, rRes] = await Promise.all([
        api<{ conversations: ConversationSummary[] }>('/conversations'),
        api<{ contacts: Contact[] }>('/contacts'),
        api<{ incoming: ReqItem[]; outgoing: ReqItem[] }>('/contacts/requests'),
      ]);
      setConversations(cRes.conversations);
      setContacts(kRes.contacts);
      setIncoming(rRes.incoming);
      if (selectId) setActiveId(selectId);
    } catch (e: any) { setError(e.message); }
  }
  async function loadMessages(id: string) {
    try {
      const r = await api<{ messages: Message[] }>(`/conversations/${id}/messages?limit=100`);
      setMessages(r.messages);
      await api(`/conversations/${id}/read`, { method: 'POST' }).catch(() => {});
    } catch (e: any) { setError(e.message); }
  }
  async function setupPush() {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
      const reg = await navigator.serviceWorker.ready;
      const vapid = import.meta.env.VITE_VAPID_PUBLIC_KEY || 'BOICbH6tcykFtOY2gbpOmld3BZwTL1aGrxNNiUoC_KQPqdWN4AgDuouoSlumbVRGm4M0HUAfwkgFhWaCtbOcSNI';
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid) });
      const json = sub.toJSON() as any;
      await api('/push/subscribe', { method: 'POST', body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }) });
    } catch {}
  }
  function applyTheme(t: string) { document.documentElement.dataset.theme = t; localStorage.setItem('voyn_theme', t); setShowTheme(false); }
  function nameFor(contact?: Contact | null) {
    if (!contact) return '';
    return aliases[contact.userId] || contact.displayName || contact.username;
  }

  useEffect(() => { loadAll(); setupPush(); if (user?.id) setAliases(loadAliases(user.id)); }, []);
  useEffect(() => { if (activeId) loadMessages(activeId); else setMessages([]); }, [activeId]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    const s = io(SOCKET_URL, { auth: { token } });
    socketRef.current = s;
    s.on('message:new', (msg: Message) => {
      if (msg.senderId !== user?.id) playVoyn();
      setConversations(prev => {
        const copy = [...prev];
        const idx = copy.findIndex(c => c.id === msg.conversationId);
        if (idx >= 0) {
          const conv = { ...copy[idx], lastMessage: { id: msg.id, body: msg.type === 'VOICE' ? 'Sesli mesaj' : (msg.body || ''), senderId: msg.senderId, senderName: msg.senderName, createdAt: msg.createdAt, type: msg.type }, updatedAt: msg.createdAt };
          copy.splice(idx, 1); copy.unshift(conv); return copy;
        }
        loadAll(msg.conversationId); return prev;
      });
      if (msg.conversationId === activeId) {
        setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
        api(`/conversations/${msg.conversationId}/read`, { method: 'POST' }).catch(() => {});
      }
    });
    s.on('message:deleted', ({ conversationId, messageId }: any) => { if (conversationId === activeId) setMessages(prev => prev.map(m => m.id === messageId ? { ...m, body: null, type: 'TEXT' } : m)); loadAll(); });
    s.on('conversation:cleared', ({ conversationId }: any) => { if (conversationId === activeId) setMessages([]); loadAll(); });
    s.on('contact:request', () => { playVoyn(); loadAll(); setNotice('Yeni voyn isteği var.'); setTab('istekler'); });
    s.on('contact:accepted', () => { loadAll(); });
    return () => { s.disconnect(); socketRef.current = null; };
  }, [activeId, user?.id]);

  async function sendRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!addName.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const r = await api<any>('/contacts/requests', { method: 'POST', body: JSON.stringify({ username: addName.trim() }) });
      setNotice(r.accepted ? 'Kabul edildi, sohbet hazır.' : r.alreadyAccepted ? 'Bu kişi zaten ekli.' : 'İstek gönderildi.');
      setAddName(''); setShowAdd(false); await loadAll();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  async function acceptRequest(id: string) {
    setBusy(true); setError('');
    try { const r = await api<any>(`/contacts/requests/${id}/accept`, { method: 'POST' }); await loadAll(r.conversationId); setTab('sohbetler'); }
    catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  async function declineRequest(id: string) { try { await api(`/contacts/requests/${id}/decline`, { method: 'POST' }); await loadAll(); } catch (e: any) { setError(e.message); } }
  async function openContact(c: Contact) {
    setError(''); setNotice('');
    if (c.conversationId) { setActiveId(c.conversationId); return; }
    try { const r = await api<{ conversation: { id: string } }>('/conversations/direct', { method: 'POST', body: JSON.stringify({ username: c.username }) }); await loadAll(r.conversation.id); }
    catch (e: any) { setError(e.message); }
  }
  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || !activeId) return;
    setText('');
    try {
      const r = await api<{ message: Message }>(`/conversations/${activeId}/messages`, { method: 'POST', body: JSON.stringify({ body, clientMessageId: `${Date.now()}-${Math.random().toString(36).slice(2)}` }) });
      setMessages(prev => prev.some(m => m.id === r.message.id) ? prev : [...prev, r.message]);
    } catch (e: any) { setError(e.message); setText(body); }
  }
  async function deleteMessage(messageId: string) {
    if (!activeId) return;
    try { await api(`/conversations/${activeId}/messages/${messageId}`, { method: 'DELETE' }); setMessages(prev => prev.map(m => m.id === messageId ? { ...m, body: null } : m)); }
    catch (e: any) { setError(e.message); }
  }
  async function clearConversation() {
    if (!activeId) return;
    if (!confirm('Bu sohbet temizlensin mi?')) return;
    try { await api(`/conversations/${activeId}/messages`, { method: 'DELETE' }); setMessages([]); await loadAll(activeId); }
    catch (e: any) { setError(e.message); }
  }
  function renameContact(c: Contact) {
    const v = prompt('Bu kişi için isim (boş bırakırsan varsayılan kalır):', aliases[c.userId] || c.displayName || c.username);
    if (v === null) return;
    const next = { ...aliases };
    const t = v.trim();
    if (t) next[c.userId] = t; else delete next[c.userId];
    setAliases(next);
    if (user?.id) saveAliases(user.id, next);
  }

  const headerName = activeContact ? nameFor(activeContact) : (active?.title || '');

  return (
    <div className="h-screen flex" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
      <aside className={`w-full md:w-[340px] flex flex-col ${activeId ? 'hidden md:flex' : 'flex'}`} style={{ borderRight: '1px solid var(--line)', background: 'var(--bg2)' }}>
        <div className="px-4 py-4" style={{ borderBottom: '1px solid var(--line)' }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-lg font-semibold tracking-tight">VOYN</div>
              <div className="text-xs" style={{ color: 'var(--muted)' }}>@{user?.username}</div>
            </div>
            <div className="flex items-center gap-1.5 relative">
              <button onClick={() => setShowTheme(v=>!v)} className="w-9 h-9 rounded-lg text-sm" style={{ border: '1px solid var(--line)', background: 'var(--bg)' }} title="Tema">◐</button>
              <button onClick={() => setShowInfo(true)} className="w-9 h-9 rounded-lg text-sm" style={{ border: '1px solid var(--line)', background: 'var(--bg)' }} title="Bilgi">i</button>
              <Link to="/settings" className="w-9 h-9 rounded-lg text-sm flex items-center justify-center" style={{ border: '1px solid var(--line)', background: 'var(--bg)' }} title="Ayarlar">⚙</Link>
              <button onClick={() => { setShowAdd(v=>!v); setError(''); setNotice(''); }} className="h-9 px-3 rounded-lg text-sm font-medium text-white" style={{ background: 'var(--accent)' }}>+ Ekle</button>
              {showTheme && (
                <div className="absolute right-0 top-11 z-20 rounded-xl p-1.5 shadow-lg w-40" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}>
                  {[['dark','Koyu'],['light','Açık'],['pink','Pembe'],['blue','Mavi'],['gold','Altın'],['black','Siyah']].map(([k,label]) => (
                    <button key={k} onClick={() => applyTheme(k)} className="w-full text-left px-3 py-2 rounded-lg text-sm hover:opacity-80" style={{ color: 'var(--text)' }}>{label}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {error && <div className="mt-3 text-sm px-3 py-2 rounded-lg" style={{ color: 'var(--danger)', background: 'rgba(224,122,122,0.08)' }}>{error}</div>}
          {notice && <div className="mt-3 text-sm px-3 py-2 rounded-lg" style={{ color: 'var(--success)', background: 'rgba(95,191,143,0.08)' }}>{notice}</div>}
        </div>

        {showAdd && (
          <form onSubmit={sendRequest} className="p-4 space-y-2" style={{ borderBottom: '1px solid var(--line)' }}>
            <div className="text-sm font-medium">Kişi ekle</div>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>Kullanıcı adını yaz. Karşı taraf onaylayınca sohbet başlar.</p>
            <div className="flex gap-2">
              <input value={addName} onChange={e => setAddName(e.target.value)} placeholder="kullanıcı adı" className="input flex-1" />
              <button disabled={busy} className="px-3 rounded-lg text-sm font-medium" style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}>Gönder</button>
            </div>
          </form>
        )}

        <div className="flex" style={{ borderBottom: '1px solid var(--line)' }}>
          <button onClick={() => setTab('sohbetler')} className="flex-1 py-3 text-sm" style={{ color: tab==='sohbetler' ? 'var(--text)' : 'var(--muted)', borderBottom: tab==='sohbetler' ? '2px solid var(--accent)' : '2px solid transparent' }}>Sohbetler</button>
          <button onClick={() => setTab('istekler')} className="flex-1 py-3 text-sm" style={{ color: tab==='istekler' ? 'var(--text)' : 'var(--muted)', borderBottom: tab==='istekler' ? '2px solid var(--accent)' : '2px solid transparent' }}>
            İstekler {incoming.length > 0 && <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] text-white" style={{ background: 'var(--danger)' }}>{incoming.length}</span>}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {tab === 'istekler' ? (
            <div className="p-3 space-y-2">
              {incoming.length === 0 && <div className="p-6 text-center text-sm" style={{ color: 'var(--muted)' }}>Bekleyen istek yok.</div>}
              {incoming.map(r => (
                <div key={r.id} className="p-3 rounded-xl" style={{ background: 'var(--bg)', border: '1px solid var(--line)' }}>
                  <div className="font-medium">{r.displayName || r.username}</div>
                  <div className="text-sm mt-0.5" style={{ color: 'var(--muted)' }}>@{r.username} seninle voynlamak istiyor.</div>
                  <div className="flex gap-2 mt-3">
                    <button onClick={() => acceptRequest(r.id)} className="flex-1 py-2 rounded-lg text-sm font-medium text-white" style={{ background: 'var(--accent)' }}>Onayla</button>
                    <button onClick={() => declineRequest(r.id)} className="flex-1 py-2 rounded-lg text-sm" style={{ border: '1px solid var(--line)' }}>Reddet</button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div>
              {contacts.length === 0 && (
                <div className="p-8 text-center text-sm" style={{ color: 'var(--muted)' }}>
                  Henüz kimse yok.<br />“+ Ekle” ile birini ekle.
                </div>
              )}
              {contacts.map(c => {
                const shown = nameFor(c);
                const activeRow = activeId && c.conversationId === activeId;
                return (
                  <button key={c.userId} onClick={() => openContact(c)} className="w-full text-left px-4 py-3 flex items-center gap-3" style={{ borderBottom: '1px solid var(--line)', background: activeRow ? 'rgba(124,108,240,0.08)' : 'transparent' }}>
                    <div className="w-10 h-10 rounded-full flex items-center justify-center font-medium shrink-0" style={{ background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--accent)' }}>
                      {shown.slice(0,1).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-medium truncate text-[15px]">{shown}</div>
                        <div className="text-[11px] shrink-0" style={{ color: 'var(--muted)' }}>{c.lastMessageAt ? timeLabel(c.lastMessageAt) : ''}</div>
                      </div>
                      <div className="text-sm truncate" style={{ color: 'var(--muted)' }}>{c.lastMessage ? c.lastMessage : '@' + c.username}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-3 flex items-center justify-between" style={{ borderTop: '1px solid var(--line)' }}>
          <span className="text-xs" style={{ color: 'var(--muted)' }}>VOYN</span>
          <button onClick={logout} className="text-sm" style={{ color: 'var(--muted)' }}>Çıkış</button>
        </div>
      </aside>

      <main className={`flex-1 flex flex-col min-w-0 ${!activeId ? 'hidden md:flex' : 'flex'}`}>
        {!active ? (
          <div className="flex-1 flex items-center justify-center p-8 text-center">
            <div>
              <div className="text-2xl font-semibold">VOYN</div>
              <p className="mt-2 text-sm" style={{ color: 'var(--muted)' }}>Bir sohbet seç ya da yeni kişi ekle.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="h-16 px-4 flex items-center gap-3" style={{ borderBottom: '1px solid var(--line)', background: 'var(--bg2)' }}>
              <button onClick={() => setActiveId(null)} className="md:hidden w-9 h-9 rounded-lg" style={{ border: '1px solid var(--line)' }}>←</button>
              <div className="w-9 h-9 rounded-full flex items-center justify-center font-medium shrink-0" style={{ background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--accent)' }}>
                {(headerName || '?').slice(0,1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-medium truncate">{headerName}</div>
                <div className="text-xs truncate" style={{ color: 'var(--muted)' }}>{activeContact ? '@' + activeContact.username : 'özel sohbet'}</div>
              </div>
              {activeContact && <button onClick={() => renameContact(activeContact)} className="px-3 py-2 rounded-lg text-xs" style={{ border: '1px solid var(--line)' }}>İsim</button>}
              <button onClick={clearConversation} className="px-3 py-2 rounded-lg text-xs" style={{ border: '1px solid var(--line)', color: 'var(--danger)' }}>Temizle</button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 && <div className="text-sm" style={{ color: 'var(--muted)' }}>Henüz mesaj yok.</div>}
              {messages.map(m => {
                const mine = m.senderId === user?.id;
                const deleted = !m.body && m.type !== 'VOICE';
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div className="max-w-[85%] md:max-w-[68%] rounded-2xl px-4 py-2.5" style={mine ? { background: 'var(--accent)', color: '#fff', borderBottomRightRadius: 6 } : { background: 'var(--card)', border: '1px solid var(--line)', borderBottomLeftRadius: 6 }}>
                      {deleted ? (
                        <div className="italic text-sm" style={{ opacity: 0.75 }}>Bu mesaj silindi</div>
                      ) : m.type === 'VOICE' && m.voice ? (
                        <div>
                          <div className="text-sm mb-1">Sesli mesaj</div>
                          <audio controls src={`${API_BASE}${m.voice.url}?t=${encodeURIComponent(getAccessToken() || '')}`} className="max-w-full" />
                        </div>
                      ) : (
                        <div className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{m.body}</div>
                      )}
                      <div className={`flex items-center gap-3 mt-1 ${mine ? 'justify-end' : 'justify-start'}`}>
                        <span className="text-[11px]" style={{ opacity: 0.75 }}>{timeLabel(m.createdAt)}</span>
                        {mine && !deleted && <button onClick={() => deleteMessage(m.id)} className="text-[11px] underline underline-offset-2" style={{ opacity: 0.75 }}>sil</button>}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <form onSubmit={sendMessage} className="p-3 md:p-4 flex gap-2" style={{ borderTop: '1px solid var(--line)', background: 'var(--bg2)' }}>
              <input value={text} onChange={e=>setText(e.target.value)} placeholder="Mesaj yaz..." className="input flex-1" />
              <button type="submit" className="px-4 rounded-xl font-medium text-white" style={{ background: 'var(--accent)' }}>Gönder</button>
            </form>
          </>
        )}
      </main>

      {showInfo && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={() => setShowInfo(false)}>
          <div className="w-full max-w-sm rounded-2xl p-6 text-center" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} onClick={e=>e.stopPropagation()}>
            <div className="mx-auto mb-4 w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--accent)' }}>
              <svg width="28" height="28" viewBox="0 0 512 512" aria-hidden="true">
                <path d="M145 165 L210 350 L256 245 L302 350 L367 165" fill="none" stroke="currentColor" strokeWidth="34" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="text-2xl font-semibold">VOYN</div>
            <div className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>Naber Voyn?</div>
            <p className="text-sm mt-4" style={{ color: 'var(--muted)' }}>Basit ve özel mesajlaşma.</p>
            <div className="mt-6 pt-4" style={{ borderTop: '1px solid var(--line)' }}>
              <a href="https://fatihpatir.github.io/web/" target="_blank" rel="noreferrer" className="font-medium hover:underline" style={{ color: 'var(--accent2)' }}>Fatih PATIR</a>
            </div>
            <button onClick={() => setShowInfo(false)} className="mt-5 w-full py-3 rounded-xl" style={{ border: '1px solid var(--line)', background: 'var(--bg)' }}>Kapat</button>
          </div>
        </div>
      )}
    </div>
  );
}

function timeLabel(iso: string) {
  try { return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; }
}
