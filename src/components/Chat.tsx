import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { stepIdx } from '../lib/constants';
import { fmtTime, hms } from '../lib/format';
import { kindOf, recordVoice, shrinkImage } from '../lib/media';
import type { Attachment, Case, Message, Profile } from '../lib/types';
import { db } from '../offline/db';
import { useTimerMs } from '../offline/hooks';
import { attachFile, rpc, sendMessage } from '../offline/sync';
import { AttTile, AttViewer } from './Attachment';
import { Suggest } from './Suggest';
import { Icon, toast } from './ui';

const I = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  cam: '<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  exit: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
};

function channelsFor(role: Profile['role']): Message['channel'][] {
  return role === 'ship' ? ['main', 'mgr', 'sa'] : role === 'manager' ? ['main', 'mgr'] : role === 'sa' ? ['main', 'sa'] : ['main'];
}

/** Sender label. Experts only ever see roles, never names of ship or company people. */
function who(m: Message, me: Profile, c: Case, profiles: Profile[]) {
  if (me.role === 'expert') return m.sender_role === 'ship' ? 'Ship' : m.sender_role === 'manager' ? 'Company superintendent' : m.sender_role === 'sa' ? 'MarineFix Control' : 'You';
  if (m.sender_role === 'expert') return me.role === 'sa' ? profiles.find((p) => p.id === m.sender_id)?.full_name || 'Expert' : `MarineFix ${c.category} expert`;
  if (m.sender_role === 'sa') return 'MarineFix Control';
  return profiles.find((p) => p.id === m.sender_id)?.full_name || (m.sender_role === 'manager' ? 'Company' : 'Ship');
}

export function Chat({ c, me, atts, profiles, vesselName, onReport }: {
  c: Case; me: Profile; atts: Attachment[]; profiles: Profile[]; vesselName: string; onReport: () => void;
}) {
  const msgs = useLiveQuery(() => db.messages.where('case_id').equals(c.id).sortBy('created_at'), [c.id]) || [];
  const [text, setText] = useState('');
  const [full, setFull] = useState(false);
  const [strip, setStrip] = useState(false);
  const [pvt, setPvt] = useState<Message['channel'] | null>(null);
  const [omenu, setOmenu] = useState(false);
  const [view, setView] = useState<Attachment | null>(null);
  const [rec, setRec] = useState<Awaited<ReturnType<typeof recordVoice>> | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const cam = useRef<HTMLInputElement>(null), pick = useRef<HTMLInputElement>(null);
  const ms = useTimerMs(c);
  const open = c.status === 'In chat' || c.status === 'Resolved';
  const chs = channelsFor(me.role);
  const main = msgs.filter((m) => m.channel === 'main');
  const attByN = (n: number | null) => (n ? atts.find((a) => a.n === n) : undefined);

  useEffect(() => { const b = box.current; if (b) b.scrollTop = b.scrollHeight; }, [main.length]);
  useEffect(() => { document.body.style.overflow = full ? 'hidden' : ''; return () => { document.body.style.overflow = ''; }; }, [full]);

  const send = async (channel: Message['channel'], body: string) => {
    if (!body.trim()) return;
    await sendMessage(me, c.id, channel, body.trim());
  };
  const upload = async (list: FileList | null, channel: Message['channel'] = 'main') => {
    for (const f of Array.from(list || [])) {
      const blob = await shrinkImage(f);
      await attachFile(me, c.id, blob, f.name || 'photo.jpg', kindOf(blob.type), '', channel);
    }
  };
  const mic = async () => {
    if (rec) {
      const blob = await rec.stop(); setRec(null);
      if (blob.size > 0) await attachFile(me, c.id, blob, `voice-${Date.now()}.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`, 'audio');
      return;
    }
    try { setRec(await recordVoice()); toast('Recording. Tap the microphone again to send.'); }
    catch { toast('Microphone not available. Allow microphone access in the browser settings.'); }
  };
  const step = async (fn: string, label: string, ok: string) => { const r = await rpc(fn, { p_case: c.id }, label); toast(r.ok ? ok : r.error); setOmenu(false); };

  const bubble = (m: Message) => {
    const mine = m.sender_id === me.id;
    if (m.kind === 'sys') return <div key={m.id} className="m sys">{m.body}</div>;
    if (m.kind === 'fb') return <Feedback key={m.id} c={c} me={me} />;
    const a = attByN(m.attachment_n);
    if (m.attachment_n && !a) return null;               // e.g. invoice hidden from experts
    const comment = m.channel === 'main' && (m.sender_role === 'manager' || m.sender_role === 'sa');
    return (
      <div key={m.id} className={`m ${mine ? 'me' : ''} ${comment && !mine ? 'cm' : ''} ${m._pending ? 'q' : ''}`}>
        {!mine && <div className="who">{who(m, me, c, profiles)}{comment ? ' · comment' : ''}</div>}
        {a && <AttTile a={a} inline onOpen={setView} />}
        {m.body}
        <time>{fmtTime(m.created_at)}{m._pending ? ' · waiting to send' : ''}</time>
      </div>
    );
  };

  return (
    <div className={`chatbox ${full ? 'full' : ''}`}>
      <div className="ch">
        <div className="ti"><b>#{c.no} {c.category}</b><small>{vesselName} · {me.role === 'expert' ? 'Ship' : me.role === 'sa' ? profiles.find((p) => p.id === c.expert_id)?.full_name : 'MarineFix expert'}</small></div>
        <span className={`timer ${c.timer_started_at ? 'run' : ''}`}>{hms(ms)}</span>
        {(me.role === 'expert' || me.role === 'sa') && c.status === 'In chat' && (
          <button className="btn sm gh" style={{ color: '#fff', borderColor: '#fff' }} onClick={() => rpc('set_timer', { p_case: c.id, p_run: !c.timer_started_at }, 'Timer')}>{c.timer_started_at ? 'Pause' : 'Start'}</button>
        )}
        <button className="iconb" onClick={() => setFull(!full)} aria-label={full ? 'Exit full screen' : 'Full screen'}><Icon d={full ? I.exit : I.full} size={22} /></button>
      </div>
      {chs.length > 1 && <button className="fab" onClick={() => setPvt(pvt ? null : chs[1])}>Private chat</button>}
      <div className="msgs" ref={box}>
        <div className="m sys">Trouble report</div>
        <div className="m" style={{ maxWidth: 'min(90%,560px)' }}>
          <AttTile a={atts.find((a) => a.n === 1) || ({ n: 1, kind: 'report', name: 'Trouble report' } as Attachment)} />
          <b>{c.equipment}</b> · {c.eq_type}<br />{c.description}
        </div>
        {main.map(bubble)}
      </div>
      {open ? (
        <>
          <Suggest value={text} cat={c.category} onPick={setText} />
          <form className="comp" onSubmit={(e) => { e.preventDefault(); void send('main', text); setText(''); }}>
            <button type="button" className="cb" aria-label="Attach a file" onClick={() => pick.current?.click()}><Icon d={I.plus} /></button>
            <button type="button" className="cb" aria-label="Camera" onClick={() => cam.current?.click()}><Icon d={I.cam} /></button>
            <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={me.role === 'manager' || me.role === 'sa' ? 'Add a comment' : 'Message'} aria-label="Message"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send('main', text); setText(''); } }} />
            <button type="button" className={`cb ${rec ? 'live' : ''}`} aria-label={rec ? 'Stop and send voice note' : 'Record voice note'} onClick={mic}><Icon d={I.mic} /></button>
            <button className="cb go" aria-label="Send"><Icon d={I.send} /></button>
          </form>
          <input ref={cam} type="file" accept="image/*,video/*" capture="environment" hidden onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} />
          <input ref={pick} type="file" multiple hidden onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} />
        </>
      ) : <p className="sm mute" style={{ padding: '8px 12px', margin: 0 }}>Chat closed.</p>}
      <button className="mfab" onClick={() => setStrip(!strip)} aria-label="Shared media" title="All shared media">M<span>{atts.length}</span></button>
      {(me.role === 'expert' || me.role === 'sa') && stepIdx(c.status) >= stepIdx('In chat') && (
        <button className="ofab" onClick={() => setOmenu(!omenu)} aria-label="Case options" title="Resolved, feedback, final report">O</button>
      )}
      {omenu && (
        <div className="opop">
          {c.status === 'In chat' && <button onClick={() => step('resolve_case', 'Resolve', 'Marked resolved')}><b>R</b> Mark resolved</button>}
          {stepIdx(c.status) >= stepIdx('Resolved') && !c.feedback_asked && <button onClick={() => step('ask_feedback', 'Feedback', 'Feedback form sent to the ship')}><b>F</b> Send feedback form</button>}
          {stepIdx(c.status) >= stepIdx('Resolved') && <button onClick={() => { setOmenu(false); onReport(); }}><b>F.R</b> {c.report ? 'Edit final report' : 'Final report'}</button>}
          {c.status === 'In chat' && <p className="sm mute" style={{ margin: 6 }}>Feedback and final report open once the case is resolved.</p>}
        </div>
      )}
      {strip && (
        <div className="strip">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}><b>Shared media ({atts.length})</b><button className="x" onClick={() => setStrip(false)} aria-label="Close media" style={{ width: 36, height: 36 }}>×</button></div>
          <div className="sc">{atts.map((a) => <AttTile key={a.id} a={a} onOpen={setView} />)}</div>
        </div>
      )}
      {pvt && <Private c={c} me={me} chs={chs.slice(1)} ch={pvt} setCh={setPvt} msgs={msgs.filter((m) => m.channel === pvt)} send={send} who={(m) => who(m, me, c, profiles)} />}
      {view && <AttViewer a={view} onClose={() => setView(null)} />}
    </div>
  );
}

function Private({ me, chs, ch, setCh, msgs, send, who }: {
  c: Case; me: Profile; chs: Message['channel'][]; ch: Message['channel']; setCh: (c: Message['channel'] | null) => void;
  msgs: Message[]; send: (ch: Message['channel'], body: string) => Promise<void>; who: (m: Message) => string;
}) {
  const [t, setT] = useState('');
  const lab = (x: Message['channel']) => (x === 'mgr' ? (me.role === 'manager' ? 'With the ship' : 'With manager') : me.role === 'sa' ? 'With the ship' : 'With MarineFix Control');
  return (
    <div className="pvt">
      <div className="row" style={{ padding: 8, borderBottom: '1px solid var(--line)' }}>
        {chs.map((x) => <button key={x} className={`btn sm ${x === ch ? 'b2' : 'gh'}`} onClick={() => setCh(x)}>{lab(x)}</button>)}
        <button className="x" onClick={() => setCh(null)} aria-label="Close private chat" style={{ marginInlineStart: 'auto', width: 36, height: 36 }}>×</button>
      </div>
      <div className="msgs">
        {msgs.length ? msgs.map((m) => (
          <div key={m.id} className={`m ${m.sender_id === me.id ? 'me' : ''} ${m._pending ? 'q' : ''}`}>
            {m.sender_id !== me.id && <div className="who">{who(m)}</div>}{m.body}<time>{fmtTime(m.created_at)}{m._pending ? ' · waiting to send' : ''}</time>
          </div>
        )) : <div className="m sys">Private. The expert cannot see this.</div>}
      </div>
      <form className="comp" onSubmit={(e) => { e.preventDefault(); void send(ch, t); setT(''); }}>
        <textarea rows={1} value={t} onChange={(e) => setT(e.target.value)} placeholder="Private message" aria-label="Private message" />
        <button className="cb go" aria-label="Send"><Icon d={I.send} /></button>
      </form>
    </div>
  );
}

function Feedback({ c, me }: { c: Case; me: Profile }) {
  const [stars, setStars] = useState(0);
  const [t, setT] = useState('');
  const done = c.feedback;
  const submit = async () => {
    if (!stars) return toast('Choose 1 to 5 stars');
    const r = await rpc('submit_feedback', { p_case: c.id, p_stars: stars, p_text: t }, 'Feedback');
    toast(r.ok ? 'Thank you for your feedback' : r.error);
  };
  return (
    <div className="m cm"><b>Feedback form</b><br />
      {done ? <>Rated {'★'.repeat(done.stars)}{'☆'.repeat(5 - done.stars)}<br />{done.text}</>
        : me.role === 'ship' ? <>
          <div className="stars">{[1, 2, 3, 4, 5].map((i) => <button key={i} type="button" onClick={() => setStars(i)} aria-label={`${i} stars`}>{i <= stars ? '★' : '☆'}</button>)}</div>
          <textarea value={t} onChange={(e) => setT(e.target.value)} placeholder="Your comments" style={{ minHeight: 70 }} />
          <button className="btn sm" style={{ marginTop: 6 }} onClick={submit}>Send feedback</button>
        </> : "Waiting for the ship's feedback."}
    </div>
  );
}
