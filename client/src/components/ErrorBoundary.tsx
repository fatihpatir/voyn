import React from 'react';

type State = { hasError: boolean };

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    // auto-reload once to recover from stale update/chunk errors
    const key = 'voyn_reload_once';
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      window.location.reload();
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#111522', color: '#f3f4f6', padding: 24, fontFamily: 'system-ui' }}>
          <div style={{ textAlign: 'center', maxWidth: 360 }}>
            <div style={{ fontSize: 22, fontWeight: 600, marginBottom: 8 }}>VOYN</div>
            <div style={{ opacity: 0.8, marginBottom: 16 }}>Bir sorun oldu. Uygulama yeniden açılıyor.</div>
            <button onClick={() => { sessionStorage.removeItem('voyn_reload_once'); window.location.reload(); }} style={{ padding: '12px 16px', borderRadius: 10, border: 0, background: '#7c6cf0', color: '#fff', fontWeight: 600 }}>
              Yeniden aç
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
