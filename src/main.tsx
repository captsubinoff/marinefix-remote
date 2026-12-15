import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './lib/install'; // listen for the browser's install offer as early as possible
import App from './App';
import './styles.css';

// Installable app + works offline: the service worker keeps the app itself on the device.
registerSW({ immediate: true });

/** Clears the saved app copy and loads the latest version from the server. */
async function hardReload() {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
    if (window.caches) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } finally { location.reload(); }
}

/** If any screen crashes, show a message with a Reload button instead of a blank page. */
class Crash extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error(error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ padding: 16 }}><div className="card" style={{ maxWidth: 520, margin: '15vh auto', textAlign: 'center' }}>
        <h2>Something went wrong</h2>
        <p>Tap Reload to fetch the latest version of the app.</p>
        <button className="btn" onClick={hardReload}>Reload app</button>
        <p style={{ fontSize: 12, opacity: .6, marginTop: 12, wordBreak: 'break-word' }}>{this.state.error.message}</p>
      </div></div>
    );
  }
}

createRoot(document.getElementById('root')!).render(<StrictMode><Crash><App /></Crash></StrictMode>);
