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
  useEffect(() => { loadAll(); setupPush(); if (user?.id) setAliases(loadAliases(user.id)); }, []);
  useEffect(() => { if (activeId) loadMessages(activeId); else setMessages([]); }, [activeId]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    const s = io(SOCKET_URL, { auth: { token } });
    socketRef.current = s;
    function playVoyn(){ try{ const u=new SpeechSynthesisUtterance('Voooyn'); u.lang='tr-TR'; u.rate=0.85; u.pitch=1.05; window.speechSynthesis?.cancel(); window.speechSynthesis?.speak(u);}catch{} }
    s.on('message:new', (msg: Message) => {
      if (msg.senderId !== user?.id) playVoyn();
      setConversations(prev => {
        const copy = [...prev];
        const idx = copy.findIndex(c => c.id === msg.conversationId);
        if (idx >= 0) {
          const conv = { ...copy[idx], lastMessage: { id: msg.id, body: msg.type === 'VOICE' ? '🎤 Sesli mesaj' : (msg.body || ''), senderId: msg.senderId, senderName: msg.senderName, createdAt: msg.createdAt, type: msg.type }, updatedAt: msg.createdAt };
          copy.splice(idx, 1); copy.unshift(conv); return copy;
        }
        loadAll(msg.conversationId); return prev;
      });
      if (msg.conversationId === activeId) {
        setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
        api(`/conversations/${msg.conversationId}/read`, { method: 'POST' }).catch(() => {});
      }
    });
    s.on('message:deleted', ({ conversationId, messageId }: any) => {
      if (conversationId === activeId) setMessages(prev => prev.map(m => m.id === messageId ? { ...m, body: null, type: 'TEXT' } : m));
      loadAll();
    });
    s.on('conversation:cleared', ({ conversationId }: any) => {
      if (conversationId === activeId) setMessages([]);
      loadAll();
    });
    s.on('contact:request', () => { try{ const u=new SpeechSynthesisUtterance('Voooyn'); u.lang='tr-TR'; u.rate=0.85; u.pitch=1.05; window.speechSynthesis?.cancel(); window.speechSynthesis?.speak(u);}catch{} loadAll(); setNotice('Yeni voyn isteği geldi.'); });
    s.on('contact:accepted', () => { loadAll(); });
    return () => { s.disconnect(); socketRef.current = null; };
  }, [activeId]);

  async function sendRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!addName.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const r = await api<any>('/contacts/requests', { method: 'POST', body: JSON.stringify({ username: addName.trim() }) });
      setNotice(r.accepted ? 'Eşleşme tamam! Sohbet açıldı.' : r.alreadyAccepted ? 'Zaten ekli.' : 'Voyn isteği gönderildi.');
      setAddName(''); setShowAdd(false);
      await loadAll();
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function acceptRequest(id: string) {
    setBusy(true); setError('');
    try {
      const r = await api<any>(`/contacts/requests/${id}/accept`, { method: 'POST' });
      await loadAll(r.conversationId);
      setTab('sohbetler');
      setNotice('İstek kabul edildi. Artık konuşabilirsiniz.');
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function declineRequest(id: string) {
    try { await api(`/contacts/requests/${id}/decline`, { method: 'POST' }); await loadAll(); } catch (e: any) { setError(e.message); }
  }

  async function openContact(c: Contact) {
    setError(''); setNotice('');
    if (c.conversationId) { setActiveId(c.conversationId); return; }
    // create/open direct (will work if accepted)
    try {
      const r = await api<{ conversation: { id: string } }>('/conversations/direct', { method: 'POST', body: JSON.stringify({ username: c.username }) });
      await loadAll(r.conversation.id);
    } catch (e: any) { setError(e.message); }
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
    try {
      await api(`/conversations/${activeId}/messages/${messageId}`, { method: 'DELETE' });
      setMessages(prev => prev.map(m => m.id === messageId ? { ...m, body: null } : m));
    } catch (e: any) { setError(e.message); }
  }

  async function clearConversation() {
    if (!activeId) return;
    if (!confirm('Bu sohbetin tüm mesajları silinsin mi?')) return;
    try {
      await api(`/conversations/${activeId}/messages`, { method: 'DELETE' });
      setMessages([]);
      await loadAll(activeId);
    } catch (e: any) { setError(e.message); }
  }

  return (
    <div className="h-screen bg-[#101525] text-[#F8FAFC] flex">
      <aside className={`w-full md:w-[360px] border-r border-white/5 bg-[#141a2d] flex flex-col ${activeId ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-4 border-b border-white/5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#2DD4BF] flex items-center justify-center font-black">V</div>
              <div>
                <div className="font-semibold leading-tight">VOYN</div>
                <div className="text-xs text-[#AAB4C8]">@{user?.username}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 relative">
              <button onClick={() => setShowTheme(v=>!v)} className="px-2 py-2 rounded-xl bg-[#1C2540] text-sm" title="Tema">◐</button>
              <button onClick={() => setShowInfo(true)} className="px-2 py-2 rounded-xl bg-[#1C2540] text-sm" title="Bilgi">i</button>
              <Link to="/settings" className="px-2 py-2 rounded-xl bg-[#1C2540] text-sm" title="Ayarlar">⚙</Link>
              <button onClick={() => setShowAdd(v => !v)} className="px-3 py-2 rounded-xl bg-[#8B5CF6] text-white text-sm font-medium">+ Ekle</button>
              {showTheme && (
                <div className="absolute right-0 top-12 z-20 bg-[#202A45] border border-white/10 rounded-2xl p-2 shadow-xl w-40">
                  {[['dark','Koyu'],['light','Açık'],['pink','Pembe'],['blue','Mavi'],['gold','Altın'],['black','Siyah']].map(([k,label]) => (
                    <button key={k} onClick={() => applyTheme(k)} className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/5 text-sm">{label}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {error && <div className="mt-3 text-xs text-[#F87171] bg-[#F87171]/10 rounded-lg px-3 py-2">{error}</div>}
          {notice && <div className="mt-3 text-xs text-[#34D399] bg-[#34D399]/10 rounded-lg px-3 py-2">{notice}</div>}
        </div>

        {showAdd && (
          <form onSubmit={sendRequest} className="p-4 border-b border-white/5 space-y-2 bg-[#18203a]">
            <div className="text-sm font-medium">Voyn isteği gönder</div>
            <div className="text-xs text-[#AAB4C8]">Kullanıcı adını yaz. Karşı taraf onaylayınca sohbet açılır.</div>
            <div className="flex gap-2">
              <input value={addName} onChange={e => setAddName(e.target.value)} placeholder="kullanıcı adı" className="input flex-1" />
              <button disabled={busy} className="px-3 py-2 rounded-xl bg-[#2DD4BF] text-[#101525] font-semibold text-sm">Gönder</button>
            </div>
          </form>
        )}

        <div className="flex border-b border-white/5">
          <button onClick={() => setTab('sohbetler')} className={`flex-1 py-3 text-sm ${tab==='sohbetler' ? 'text-[#8B5CF6] border-b-2 border-[#8B5CF6]' : 'text-[#AAB4C8]'}`}>Sohbetler</button>
          <button onClick={() => setTab('istekler')} className={`flex-1 py-3 text-sm ${tab==='istekler' ? 'text-[#8B5CF6] border-b-2 border-[#8B5CF6]' : 'text-[#AAB4C8]'}`}>
            İstekler {incoming.length > 0 && <span className="ml-1 px-1.5 py-0.5 rounded-full bg-[#F87171] text-white text-[10px]">{incoming.length}</span>}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {tab === 'istekler' ? (
            <div className="p-2">
              {incoming.length === 0 && <div className="p-6 text-center text-[#AAB4C8] text-sm">Bekleyen istek yok.</div>}
              {incoming.map(r => (
                <div key={r.id} className="p-3 m-2 rounded-2xl bg-[#202A45] border border-white/5">
                  <div className="font-medium">{r.displayName || r.username}</div>
                  <div className="text-xs text-[#AAB4C8] mb-3">@{r.username} seninle voynlamak istiyor.</div>
                  <div className="flex gap-2">
                    <button onClick={() => acceptRequest(r.id)} className="flex-1 py-2 rounded-xl bg-[#34D399] text-[#101525] font-semibold text-sm">Onayla</button>
                    <button onClick={() => declineRequest(r.id)} className="flex-1 py-2 rounded-xl bg-[#1C2540] text-[#F8FAFC] text-sm">Reddet</button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div>
              {contacts.length === 0 && conversations.length === 0 && (
                <div className="p-6 text-center text-[#AAB4C8] text-sm">
                  <div className="text-3xl mb-2">👋</div>
                  Henüz kimse yok. “+ Ekle” ile kullanıcı adı yazıp voyn isteği gönder.
                </div>
              )}
              {contacts.map(c => (
                <button key={c.userId} onClick={() => openContact(c)} className={`w-full text-left p-4 border-b border-white/5 hover:bg-white/5 ${activeId && c.conversationId === activeId ? 'bg-[#202A45]' : ''}`}>
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-[#1C2540] flex items-center justify-center text-[#8B5CF6] font-semibold shrink-0">{(aliases[c.userId] || c.displayName || c.username).slice(0,1).toUpperCase()}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-medium truncate">{aliases[c.userId] || c.displayName || c.username}</div>
                        <div className="text-[11px] text-[#AAB4C8] shrink-0">{c.lastMessageAt ? timeLabel(c.lastMessageAt) : ''}</div>
                      </div>
                      <div className="text-sm text-[#AAB4C8] truncate">@{c.username}{c.lastMessage ? ` · ${c.lastMessage}` : ''}</div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="p-3 border-t border-white/5 flex items-center gap-2">
          <div className="flex-1 text-xs text-[#AAB4C8] px-2">Giriş: @{user?.username}</div>
          <button onClick={logout} className="px-3 py-2 rounded-xl text-[#F87171] hover:bg-[#F87171]/10 text-sm">Çıkış</button>
        </div>
      </aside>

      <main className={`flex-1 flex flex-col min-w-0 ${!activeId ? 'hidden md:flex' : 'flex'}`}>
        {!active ? (
          <div className="flex-1 flex items-center justify-center text-center p-8">
            <div>
              <div className="w-16 h-16 rounded-2xl bg-[#8B5CF6]/15 text-[#8B5CF6] flex items-center justify-center text-2xl font-bold mx-auto mb-4">V</div>
              <h2 className="text-2xl font-semibold">VOYN</h2>
              <p className="text-[#AAB4C8] mt-2">Bir kişi seç veya “+ Ekle” ile voyn isteği gönder.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="h-16 px-4 border-b border-white/5 flex items-center gap-3 bg-[#141a2d]">
              <button onClick={() => setActiveId(null)} className="md:hidden px-2 py-2 rounded-lg hover:bg-white/5">←</button>
              {(() => { const c = contacts.find(x => x.conversationId === activeId); const shown = c ? (aliases[c.userId] || c.displayName || c.username) : active.title; return (<>
              <div className="w-10 h-10 rounded-full bg-[#202A45] flex items-center justify-center text-[#8B5CF6] font-semibold">{shown.slice(0,1).toUpperCase()}</div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold truncate">{shown}</div>
                <div className="text-xs text-[#AAB4C8] truncate">{c ? '@'+c.username : 'özel sohbet'}</div>
              </div>
              {c && <button onClick={() => { const v = prompt('Bu kişi için isim (boş = varsayılan)', aliases[c.userId] || c.displayName || c.username); if (v===null) return; const next = { ...aliases }; const t=v.trim(); if(t) next[c.userId]=t; else delete next[c.userId]; setAliases(next); if(user?.id) saveAliases(user.id,next); }} className="px-2 py-2 rounded-xl bg-[#1C2540] hover:bg-[#263055] text-xs">İsim</button>}
              </>); })()}
              <button onClick={clearConversation} className="px-3 py-2 rounded-xl bg-[#1C2540] hover:bg-[#263055] text-xs text-[#F87171]">Temizle</button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 && <div className="text-sm text-[#AAB4C8]">Henüz mesaj yok. Selam ver 👋</div>}
              {messages.map(m => {
                const mine = m.senderId === user?.id;
                const deleted = !m.body && m.type !== 'VOICE';
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] md:max-w-[70%] rounded-2xl px-4 py-2.5 ${mine ? 'bg-[#8B5CF6] text-white rounded-br-md' : 'bg-[#202A45] text-[#F8FAFC] rounded-bl-md'}`}>
                      {deleted ? (
                        <div className={`italic text-sm ${mine ? 'text-white/70' : 'text-[#AAB4C8]'}`}>Bu mesaj silindi</div>
                      ) : m.type === 'VOICE' && m.voice ? (
                        <div>
                          <div className="text-sm mb-1">🎤 Sesli mesaj</div>
                          <audio controls src={`${API_BASE}${m.voice.url}?t=${encodeURIComponent(getAccessToken() || '')}`} className="max-w-full" />
                        </div>
                      ) : (
                        <div className="whitespace-pre-wrap break-words">{m.body}</div>
                      )}
                      <div className={`flex items-center gap-2 mt-1 ${mine ? 'justify-end' : 'justify-start'}`}>
                        <span className={`text-[11px] ${mine ? 'text-white/70' : 'text-[#AAB4C8]'}`}>{timeLabel(m.createdAt)}</span>
                        {mine && !deleted && <button onClick={() => deleteMessage(m.id)} className={`text-[11px] ${mine ? 'text-white/70 hover:text-white' : 'text-[#AAB4C8]'}`}>sil</button>}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <form onSubmit={sendMessage} className="p-3 md:p-4 border-t border-white/5 bg-[#141a2d] flex gap-2">
              <input value={text} onChange={e=>setText(e.target.value)} placeholder="Mesaj yaz..." className="input flex-1" />
              <button type="submit" className="px-4 py-3 rounded-xl bg-[#8B5CF6] text-white font-semibold hover:opacity-90">Gönder</button>
            </form>
          </>
        )}
      </main>

      {showInfo && (
        <div className="fixed inset-0 z-30 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowInfo(false)}>
          <div className="w-full max-w-sm bg-[#202A45] border border-white/10 rounded-3xl p-6 text-center" onClick={e=>e.stopPropagation()}>
            <div className="mx-auto mb-4 w-16 h-16 rounded-2xl bg-gradient-to-br from-[#8B5CF6] to-[#2DD4BF] flex items-center justify-center text-2xl font-black">V</div>
            <div className="text-2xl font-bold">VOYN</div>
            <div className="text-[#AAB4C8] mt-1">Naber Voyn?</div>
            <p className="text-sm text-[#AAB4C8] mt-4">Basit, hızlı ve özel mesajlaşma.</p>
            <div className="mt-6 pt-4 border-t border-white/10">
              <a href="https://fatihpatir.github.io/web/" target="_blank" rel="noreferrer" className="text-[#2DD4BF] font-medium hover:underline">Fatih PATIR</a>
            </div>
            <button onClick={() => setShowInfo(false)} className="mt-5 w-full py-3 rounded-xl bg-[#1C2540] hover:bg-[#263055]">Kapat</button>
          </div>
        </div>
      )}

      <style>{`
        .input { width:100%; padding:0.85rem 1rem; border-radius:0.9rem; background:#101525; border:1px solid rgba(255,255,255,0.08); color:#F8FAFC; outline:none; }
        .input:focus { border-color:#8B5CF6; box-shadow:0 0 0 3px rgba(139,92,246,0.15); }
      `}</style>
    </div>
  );
}

function timeLabel(iso: string) {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
}
