import { Navigate, Route, Routes } from 'react-router-dom';
import { useSession } from './lib/session';
import AuthPage from './pages/AuthPage';
import ChatPage from './pages/ChatPage';
import GuardianPage from './pages/GuardianPage';
import SettingsPage from './pages/SettingsPage';

function Loading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#101525] text-[#F8FAFC]">
      <div className="text-center">
        <div className="mx-auto mb-4 h-14 w-14 rounded-2xl bg-[#8B5CF6]/20 flex items-center justify-center text-[#8B5CF6] text-2xl font-bold">V</div>
        <div className="text-lg font-semibold">VOYN</div>
        <div className="text-sm text-[#AAB4C8] mt-1">Yükleniyor...</div>
      </div>
    </div>
  );
}

export default function App() {
  const { user, loading } = useSession();
  if (loading) return <Loading />;

  if (!user) {
    return (
      <Routes>
        <Route path="/*" element={<AuthPage />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<ChatPage />} />
      <Route path="/guardian" element={user.role === 'CHILD' ? <Navigate to="/" /> : <GuardianPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}
