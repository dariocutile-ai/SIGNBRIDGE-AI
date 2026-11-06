import { Component } from 'react';

class AppErrorBoundary extends Component {
  state = { error: null, errorInfo: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('SignBridge no pudo renderizar la aplicación:', error, errorInfo);
    this.setState({ errorInfo });
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <main
        role="alert"
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: '24px',
          background: '#020617',
          color: '#e2e8f0',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <section style={{ width: 'min(100%, 720px)', padding: '28px', border: '1px solid #334155', borderRadius: '18px', background: '#0f172a' }}>
          <h1 style={{ margin: '0 0 12px', color: '#fda4af', fontSize: '1.4rem' }}>La aplicación encontró un error</h1>
          <p style={{ margin: '0 0 18px', lineHeight: 1.6 }}>
            Copia este mensaje para identificar qué parte falló:
          </p>
          <pre style={{ overflowX: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', padding: '14px', borderRadius: '10px', background: '#020617', color: '#f8fafc', fontSize: '0.85rem' }}>
            {this.state.error?.stack || this.state.error?.message || String(this.state.error)}
            {this.state.errorInfo?.componentStack ? '\n\nComponent Stack:' + this.state.errorInfo.componentStack : ''}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ marginTop: '10px', padding: '10px 16px', border: 0, borderRadius: '10px', background: '#0ea5e9', color: '#082f49', fontWeight: 700, cursor: 'pointer' }}
          >
            Recargar aplicación
          </button>
        </section>
      </main>
    );
  }
}

export default AppErrorBoundary;
