import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { io, Socket } from 'socket.io-client';
import { useSession } from '../lib/session';
import { api, API, getAccessToken } from '../lib/api';
import type { ConversationSummary, Message } from '../types';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (import.meta.env.PROD ? window.location.origin : 'http://localhost:4000');
const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:4000/api')).replace(/\/api$/, '');

export default function ChatPage() {
  const { user, logout } = useSession();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [error, setError] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newGroupTitle, setNewGroupTitle] = useState('');
  const [newGroupMembers, setNewGroupMembers] = useState('');
  const [busy, setBusy] = useState(false);
  const [allowedContacts, setAllowedContacts] = useState<any[]>([]);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [listening, setListening] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const recognitionRef = useRef<any>(null);

  const active = useMemo(() => conversations.find(c => c.id === activeId) || null, [conversations, activeId]);

  async function loadConversations(selectId?: string) {
    setLoadingConvs(true);
    try {
      const r = await api<{ conversations: ConversationSummary[] }>('/conversations');
      setConversations(r.conversations);
      const next = selectId || activeId || (r.conversations[0]?.id ?? null);
      setActiveId(next);
    } catch (e: any) { setError(e.message); }
    finally { setLoadingConvs(false); }
  }

  async function loadMessages(id: string) {
    setLoadingMsgs(true);
    try {
      const r = await api<{ messages: Message[] }>(`/conversations/${id}/messages?limit=100`);
      setMessages(r.messages);
      await api(`/conversations/${id}/read`, { method: 'POST' }).catch(() => {});
    } catch (e: any) { setError(e.message); }
    finally { setLoadingMsgs(false); }
  }

  async function loadAllowedContacts() {
    if (user?.role !== 'CHILD') return;
    try {
      const r = await api<{ contacts: any[] }>('/guardian/child/allowed-contacts');
      setAllowedContacts(r.contacts);
    } catch {}
  }

  useEffect(() => { loadConversations(); loadAllowedContacts(); }, []);

  useEffect(() => {
    if (!activeId) { setMessages([]); return; }
    loadMessages(activeId);
    socketRef.current?.emit('conversation:join', { conversationId: activeId });
  }, [activeId]);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    const s = io(SOCKET_URL, { auth: { token } });
    socketRef.current = s;
    s.on('message:new', (msg: Message) => {
      setConversations(prev => {
        const copy = [...prev];
        const idx = copy.findIndex(c => c.id === msg.conversationId);
        if (idx >= 0) {
          const conv = { ...copy[idx], lastMessage: { id: msg.id, body: msg.type === 'VOICE' ? '🎤 Sesli mesaj' : (msg.body || ''), senderId: msg.senderId, senderName: msg.senderName, createdAt: msg.createdAt, type: msg.type }, updatedAt: msg.createdAt };
          copy.splice(idx, 1);
          copy.unshift(conv);
          return copy;
        }
        loadConversations(msg.conversationId);
        return prev;
      });
      if (msg.conversationId === activeId) {
        setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
        api(`/conversations/${msg.conversationId}/read`, { method: 'POST' }).catch(() => {});
      }
    });
    return () => { s.disconnect(); socketRef.current = null; };
  }, [activeId]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || !activeId) return;
    setText('');
    try {
      const r = await api<{ message: Message }>(`/conversations/${activeId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, clientMessageId: `${Date.now()}-${Math.random().toString(36).slice(2)}` }),
      });
      setMessages(prev => prev.some(m => m.id === r.message.id) ? prev : [...prev, r.message]);
    } catch (e: any) { setError(e.message); setText(body); }
  }

  async function startDirect(username: string) {
    if (!username.trim()) return;
    setBusy(true); setError('');
    try {
      const r = await api<{ conversation: { id: string } }>('/conversations/direct', { method: 'POST', body: JSON.stringify({ username: username.trim() }) });
      setShowNew(false); setNewUsername('');
      await loadConversations(r.conversation.id);
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function createGroup() {
    if (!newGroupTitle.trim()) return;
    setBusy(true); setError('');
    try {
      const members = newGroupMembers.split(',').map(s => s.trim()).filter(Boolean);
      const r = await api<{ conversation: { id: string } }>('/conversations/group', { method: 'POST', body: JSON.stringify({ title: newGroupTitle.trim(), memberUsernames: members }) });
      setShowNew(false); setNewGroupTitle(''); setNewGroupMembers('');
      await loadConversations(r.conversation.id);
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function startRecording() {
    if (!activeId) return;
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => { if (ev.data.size > 0) chunksRef.current.push(ev.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        const fd = new FormData();
        fd.append('audio', blob, `voice-${Date.now()}.webm`);
        fd.append('durationMs', String(recSeconds * 1000));
        fd.append('clientMessageId', `${Date.now()}-${Math.random().toString(36).slice(2)}`);
        try {
          const res = await fetch(`${API}/uploads/conversations/${activeId}/voice`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${getAccessToken()}` },
            body: fd,
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data?.error?.message || 'Ses gönderilemedi.');
          if (data.message) setMessages(prev => prev.some(m => m.id === data.message.id) ? prev : [...prev, data.message]);
        } catch (e: any) { setError(e.message); }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
      setRecSeconds(0);
      recTimerRef.current = window.setInterval(() => setRecSeconds(s => s + 1), 1000);
    } catch (e: any) {
      setError('Mikrofon izni alınamadı veya desteklenmiyor.');
    }
  }

  function stopRecording() {
    if (recTimerRef.current) { window.clearInterval(recTimerRef.current); recTimerRef.current = null; }
    mediaRecorderRef.current?.stop();
    mediaRecorderRef.current = null;
    setRecording(false);
  }

  function toggleDictation() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { setError('Bu tarayıcıda konuşarak yazma desteklenmiyor. Cihaz klavyesinin mikrofon özelliğini kullanabilirsin.'); return; }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.lang = 'tr-TR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (event: any) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) transcript += event.results[i][0].transcript;
      setText(prev => (prev ? prev + ' ' : '') + transcript.trim());
    };
    rec.onerror = () => { setListening(false); setError('Konuşma tanıma hatası. Mikrofon iznini kontrol et.'); };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  }

  return (
    <div className="h-screen bg-[#101525] text-[#F8FAFC] flex">
      <aside className={`w-full md:w-[340px] border-r border-white/5 bg-[#141a2d] flex flex-col ${activeId ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-4 border-b border-white/5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#2DD4BF] flex items-center justify-center font-black">V</div>
              <div>
                <div className="font-semibold leading-tight">VOYN</div>
                <div className="text-xs text-[#AAB4C8]">{user?.displayName} · @{user?.username}</div>
              </div>
            </div>
            <button onClick={() => setShowNew(v => !v)} className="px-3 py-2 rounded-xl bg-[#8B5CF6] text-white text-sm font-medium hover:opacity-90">Yeni</button>
          </div>
          {user?.role === 'CHILD' && (
            <div className="mt-3 text-xs text-[#2DD4BF] bg-[#2DD4BF]/10 border border-[#2DD4BF]/20 rounded-xl px-3 py-2">
              Çocuk hesabı: sadece izinli kişilerle sohbet edebilirsin.
            </div>
          )}
        </div>

        {showNew && (
          <div className="p-4 border-b border-white/5 space-y-3 bg-[#18203a]">
            <div>
              <div className="text-sm font-medium mb-2">Kişiyle sohbet başlat</div>
              <div className="flex gap-2">
                <input value={newUsername} onChange={e=>setNewUsername(e.target.value)} placeholder="kullanıcı adı" className="input flex-1" />
                <button disabled={busy} onClick={()=>startDirect(newUsername)} className="px-3 py-2 rounded-xl bg-[#2DD4BF] text-[#101525] font-semibold text-sm">Aç</button>
              </div>
            </div>
            {user?.role !== 'CHILD' && (
              <div>
                <div className="text-sm font-medium mb-2">Grup oluştur</div>
                <input value={newGroupTitle} onChange={e=>setNewGroupTitle(e.target.value)} placeholder="Grup adı" className="input mb-2" />
                <input value={newGroupMembers} onChange={e=>setNewGroupMembers(e.target.value)} placeholder="üyeler (virgülle kullanıcı adları)" className="input mb-2" />
                <button disabled={busy} onClick={createGroup} className="w-full px-3 py-2 rounded-xl bg-[#1C2540] hover:bg-[#263055] text-sm">Grup oluştur</button>
              </div>
            )}
          </div>
        )}

        {user?.role === 'CHILD' && allowedContacts.length > 0 && (
          <div className="p-3 border-b border-white/5">
            <div className="text-xs text-[#AAB4C8] mb-2 px-1">İzinli kişiler</div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {allowedContacts.map(c => (
                <button key={c.id} onClick={() => startDirect(c.username)} className="shrink-0 px-3 py-2 rounded-xl bg-[#202A45] hover:bg-[#2a365a] border border-white/5 text-sm">
                  <span className="text-[#2DD4BF] mr-1">●</span>{c.displayName || c.username}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {loadingConvs && <div className="p-4 text-sm text-[#AAB4C8]">Sohbetler yükleniyor...</div>}
          {!loadingConvs && conversations.length === 0 && (
            <div className="p-6 text-center text-[#AAB4C8] text-sm">
              <div className="text-3xl mb-2">💬</div>
              Henüz sohbet yok. {user?.role === 'CHILD' ? 'İzinli bir kişiye dokunarak başlayabilirsin.' : '“Yeni” ile bir sohbet başlat.'}
            </div>
          )}
          {conversations.map(c => (
            <button key={c.id} onClick={() => setActiveId(c.id)} className={`w-full text-left p-4 border-b border-white/5 hover:bg-white/5 transition ${activeId === c.id ? 'bg-[#202A45]' : ''}`}>
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-[#1C2540] flex items-center justify-center text-[#8B5CF6] font-semibold shrink-0">
                  {c.title.slice(0,1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium truncate">{c.title}</div>
                    <div className="text-[11px] text-[#AAB4C8] shrink-0">{c.lastMessage ? timeLabel(c.lastMessage.createdAt) : ''}</div>
                  </div>
                  <div className="text-sm text-[#AAB4C8] truncate">{c.lastMessage ? `${c.lastMessage.senderId === user?.id ? 'Sen: ' : ''}${c.lastMessage.body}` : 'Henüz mesaj yok'}</div>
                </div>
              </div>
            </button>
          ))}
        </div>

        <div className="p-3 border-t border-white/5 flex items-center gap-2">
          {user?.role !== 'CHILD' && <Link to="/guardian" className="flex-1 text-center py-2 rounded-xl bg-[#1C2540] hover:bg-[#263055] text-sm">Ebeveyn</Link>}
          <Link to="/settings" className="flex-1 text-center py-2 rounded-xl bg-[#1C2540] hover:bg-[#263055] text-sm">Ayarlar</Link>
          <button onClick={logout} className="px-3 py-2 rounded-xl text-[#F87171] hover:bg-[#F87171]/10 text-sm">Çıkış</button>
        </div>
      </aside>

      <main className={`flex-1 flex flex-col min-w-0 ${!activeId ? 'hidden md:flex' : 'flex'}`}>
        {!active ? (
          <div className="flex-1 flex items-center justify-center text-center p-8">
            <div>
              <div className="w-16 h-16 rounded-2xl bg-[#8B5CF6]/15 text-[#8B5CF6] flex items-center justify-center text-2xl font-bold mx-auto mb-4">V</div>
              <h2 className="text-2xl font-semibold">VOYN</h2>
              <p className="text-[#AAB4C8] mt-2">Güvenli bir sohbet seç veya yeni bir sohbet başlat.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="h-16 px-4 border-b border-white/5 flex items-center gap-3 bg-[#141a2d]">
              <button onClick={() => setActiveId(null)} className="md:hidden px-2 py-2 rounded-lg hover:bg-white/5">←</button>
              <div className="w-10 h-10 rounded-full bg-[#202A45] flex items-center justify-center text-[#8B5CF6] font-semibold">{active.title.slice(0,1).toUpperCase()}</div>
              <div className="min-w-0">
                <div className="font-semibold truncate">{active.title}</div>
                <div className="text-xs text-[#AAB4C8] truncate">{active.type === 'GROUP' ? `${active.members.length} üye` : 'Özel sohbet'}</div>
              </div>
            </div>

            {error && <div className="px-4 py-2 bg-[#F87171]/10 text-[#F87171] text-sm">{error}</div>}

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingMsgs && <div className="text-sm text-[#AAB4C8]">Mesajlar yükleniyor...</div>}
              {!loadingMsgs && messages.length === 0 && <div className="text-sm text-[#AAB4C8]">Henüz mesaj yok. İlk mesajı sen gönder.</div>}
              {messages.map(m => {
                const mine = m.senderId === user?.id;
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] md:max-w-[70%] rounded-2xl px-4 py-2.5 ${mine ? 'bg-[#8B5CF6] text-white rounded-br-md' : 'bg-[#202A45] text-[#F8FAFC] rounded-bl-md'}`}>
                      {!mine && active.type === 'GROUP' && <div className="text-xs text-[#2DD4BF] mb-1">{m.senderName}</div>}
                      {m.type === 'VOICE' && m.voice ? (
                        <div>
                          <div className="text-sm mb-1">🎤 Sesli mesaj</div>
                          <audio controls src={`${API_BASE}${m.voice.url}?t=${encodeURIComponent(getAccessToken() || '')}`} className="max-w-full" />
                          <div className="text-[11px] opacity-70 mt-1">Not: ses dosyası oturumla korunur.</div>
                        </div>
                      ) : (
                        <div className="whitespace-pre-wrap break-words">{m.body}</div>
                      )}
                      <div className={`text-[11px] mt-1 ${mine ? 'text-white/70' : 'text-[#AAB4C8]'}`}>{timeLabel(m.createdAt)}</div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <div className="p-3 md:p-4 border-t border-white/5 bg-[#141a2d]">
              {recording && <div className="mb-2 text-sm text-[#2DD4BF]">Kayıt yapılıyor... {recSeconds}s</div>}
              <form onSubmit={sendMessage} className="flex gap-2 items-center">
                <button type="button" onClick={toggleDictation} className={`px-3 py-3 rounded-xl text-sm ${listening ? 'bg-[#2DD4BF] text-[#101525]' : 'bg-[#1C2540] text-[#F8FAFC]'}`} title="Konuşarak yaz">
                  {listening ? 'Dinliyor' : '🎙️'}
                </button>
                <button type="button" onClick={recording ? stopRecording : startRecording} className={`px-3 py-3 rounded-xl text-sm ${recording ? 'bg-[#F87171] text-white' : 'bg-[#1C2540] text-[#F8FAFC]'}`} title="Sesli mesaj">
                  {recording ? 'Durdur' : '🎤'}
                </button>
                <input value={text} onChange={e=>setText(e.target.value)} placeholder="Mesaj yaz..." className="input flex-1" />
                <button type="submit" className="px-4 py-3 rounded-xl bg-[#8B5CF6] text-white font-semibold hover:opacity-90">Gönder</button>
              </form>
            </div>
          </>
        )}
      </main>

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
