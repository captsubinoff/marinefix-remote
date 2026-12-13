import type { Attachment } from '../lib/types';
import { useFileUrl } from '../offline/hooks';

const label = (a: Attachment) =>
  a.kind === 'report' ? 'Trouble report' : a.kind === 'final' ? 'Final report' : a.kind === 'invoice' ? `Invoice ${a.name}` : a.kind === 'audio' ? 'Voice note' : a.name || 'File';

/** Numbered attachment tile. Numbers are high-contrast so crew can say "see no. 4". */
export function AttTile({ a, inline, onOpen }: { a: Attachment; inline?: boolean; onOpen?: (a: Attachment) => void }) {
  const url = useFileUrl(a.storage_path && ['img', 'video', 'audio'].includes(a.kind) ? a.storage_path : null);
  const n = a.n || '…';
  if (a.kind === 'audio' && inline) {
    return <div className="att" style={{ width: 300 }}><span className="num">{n}</span><div className="aud">{url ? <audio controls preload="metadata" src={url} /> : <span className="sm">Loading voice note…</span>}</div></div>;
  }
  return (
    <button type="button" className="att" onClick={() => onOpen?.(a)}>
      <span className="num">{n}</span>
      {a.kind === 'img' && url ? <img src={url} alt={`Attachment ${n}`} />
        : a.kind === 'video' && url ? <><video src={url + '#t=0.5'} muted preload="metadata" /><span className="play">Video</span></>
        : <div className="fi">{label(a)}</div>}
    </button>
  );
}

/** Full-size viewer with download. */
export function AttViewer({ a, onClose }: { a: Attachment; onClose: () => void }) {
  const url = useFileUrl(a.storage_path);
  return (
    <div className="viewer" onClick={onClose} role="dialog" aria-label={`Attachment ${a.n}`}>
      <div className="vbar" onClick={(e) => e.stopPropagation()}>
        <b>No. {a.n} · {label(a)}</b>
        {url && <a className="btn sm b2" href={url} download={a.name || `attachment-${a.n}`}>Download</a>}
        <button className="x" onClick={onClose} aria-label="Close">×</button>
      </div>
      <div className="vbody" onClick={(e) => e.stopPropagation()}>
        {!url ? <p style={{ color: '#fff' }}>{a.storage_path ? 'Loading…' : 'Nothing to show for this item.'}</p>
          : a.kind === 'img' ? <img src={url} alt={`Attachment ${a.n}`} />
          : a.kind === 'video' ? <video src={url} controls autoPlay />
          : a.kind === 'audio' ? <audio src={url} controls autoPlay />
          : a.mime === 'application/pdf' ? <iframe src={url} title={a.name} />
          : <p style={{ color: '#fff' }}>Use Download to open this file.</p>}
      </div>
    </div>
  );
}
