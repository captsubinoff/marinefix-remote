import { useEffect, useState } from 'react';
import { dismiss, install, isIOSOtherBrowser, isIPad, markInstalled, useInstall } from '../lib/install';
import { toast } from './ui';

const svg = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const ShareIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-label="Share" style={{ verticalAlign: '-3px', ...svg }}>
    <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg>
);
const AddIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ verticalAlign: '-3px', ...svg }}>
    <rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 8v8M8 12h8" /></svg>
);

/** Where the Share button is on this device. */
const shareAtTop = isIPad || isIOSOtherBrowser;
const wherePlace = isIPad ? 'at the top right, next to the address bar' : isIOSOtherBrowser ? 'in the address bar at the top' : 'in the middle of the bar at the bottom of the screen';

/** Full-screen, picture-style guide for iPhone and iPad, with an arrow to the Share button. */
function IosGuide({ onClose }: { onClose: () => void }) {
  return (
    <div className="iosg" role="dialog" aria-label="Add to Home Screen" onClick={onClose}>
      <div className={`iosg-arrow ${shareAtTop ? 'top' : 'bottom'}`} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="56" height="56" {...svg} strokeWidth={2.6}><path d={shareAtTop ? 'M12 21V4M5 11l7-7 7 7' : 'M12 3v17M5 13l7 7 7-7'} /></svg>
      </div>
      <div className="iosg-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <img src="/icon-192.png" alt="" width={52} height={52} style={{ borderRadius: 12 }} />
          <div><b style={{ fontSize: 19 }}>Add MarineFix to your Home Screen</b><div className="sm mute">3 quick taps. Then open it from its icon like any app.</div></div>
        </div>
        <ol className="iosg-steps">
          <li><span className="n">1</span><span className="ic"><ShareIcon size={30} /></span>
            <span>Tap the <b>Share</b> button {wherePlace}.{shareAtTop ? ' The arrow above points to it.' : ' The arrow below points to it.'}<span className="sm mute" style={{ display: 'block' }}>Don't see it? Tap <b>⋯</b> first, then <b>Share</b>.</span></span></li>
          <li><span className="n">2</span><span className="ic"><AddIcon size={30} /></span>
            <span>Scroll down the list and tap <b>Add to Home Screen</b>.<span className="mock"><span>Add to Home Screen</span><AddIcon /></span></span></li>
          <li><span className="n">3</span><span className="ic" style={{ fontWeight: 800, fontSize: 15 }}>Add</span>
            <span>Tap <b>Add</b> at the top right. The MarineFix icon appears on your Home Screen.</span></li>
        </ol>
        {isIOSOtherBrowser && <p className="sm" style={{ margin: '0 0 10px' }}>If you don't see <b>Add to Home Screen</b>, open this page in <b>Safari</b> and try again.</p>}
        <div className="row">
          <button className="btn" onClick={() => { markInstalled(); onClose(); }}>Done, it's added</button>
          <button className="btn gh" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

async function doInstall() {
  if (await install()) toast('Installed. Open MarineFix Remote from its icon.');
}

/** One-time popup offering to add the app icon. Never shows again once installed or dismissed. */
export function InstallBanner() {
  const { state, dismissed } = useInstall();
  const [guide, setGuide] = useState(false);
  const [hash, setHash] = useState(location.hash);
  useEffect(() => { const f = () => setHash(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  if (guide) return <IosGuide onClose={() => setGuide(false)} />;
  if (hash.startsWith('#/welcome')) return null;   // don't cover an expert's first-time setup
  if (dismissed || (state !== 'prompt' && state !== 'ios')) return null;
  return (
    <div className="install" role="dialog" aria-label="Install the app">
      <img src="/icon-192.png" alt="" width={44} height={44} />
      <div style={{ flex: 1 }}>
        <b>Add MarineFix Remote to your {state === 'ios' ? 'home screen' : 'device'}</b>
        <p style={{ margin: '2px 0 0' }}>Open it from an icon like any other app. Works offline too.</p>
        <div className="row" style={{ marginTop: 8 }}>
          {state === 'prompt' ? <button className="btn sm" onClick={doInstall}>Install app</button>
            : <button className="btn sm" onClick={() => setGuide(true)}>Show me how</button>}
          <button className="btn gh sm" onClick={dismiss}>Not now</button>
        </div>
      </div>
    </div>
  );
}

/** Card for the Account page, always available until installed. */
export function InstallCard() {
  const { state } = useInstall();
  const [guide, setGuide] = useState(false);
  return (
    <div className="card"><h3>App icon</h3>
      {guide && <IosGuide onClose={() => setGuide(false)} />}
      {state === 'installed' && <p className="sm" style={{ margin: '4px 0 0' }}>MarineFix Remote is installed on this device. Open it from its icon.</p>}
      {state === 'prompt' && <><p className="sm" style={{ margin: '4px 0 8px' }}>Put MarineFix Remote on this device as an app with its own icon.</p><button className="btn b2" onClick={doInstall}>Install app</button></>}
      {state === 'ios' && <><p className="sm" style={{ margin: '4px 0 8px' }}>Put MarineFix Remote on your Home Screen with its own icon.</p><button className="btn b2" onClick={() => setGuide(true)}>Show me how</button></>}
      {state === 'unavailable' && <p className="sm" style={{ margin: '4px 0 0' }}>To install, open this site in Chrome or Edge (or Safari on iPhone/iPad) and use the browser menu: <b>Install app</b> or <b>Add to Home Screen</b>.</p>}
    </div>
  );
}
