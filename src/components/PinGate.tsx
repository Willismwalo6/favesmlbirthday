import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { configured, device, formatCode, inviteLink, rpc, session, type Reply } from '../lib/space';
import Ambience from './Ambience';
import HeartBuddy from './mascots/HeartBuddy';

type Screen = 'loading' | 'setup' | 'offline' | 'create' | 'join' | 'unlock' | 'invite' | 'open';

const TOKEN = 'faves-device-token';
const OPEN = 'faves-unlocked-code';
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];

function message(reply: Reply) {
  switch (reply.error) {
    case 'wrong_pin': return `That isn’t our PIN, love. ${reply.tries_left} tries left.`;
    case 'locked': return `Too many tries. Rest your heart for ${Math.ceil((reply.retry_after ?? 60) / 60)} min ♡`;
    case 'bad_invite': return 'That invitation code doesn’t match.';
    case 'full': return 'Both places are taken. Use the exact name you joined with.';
    case 'space_exists': return 'Our space already exists. Join it with the invitation.';
    default: return 'Something went wrong. Please try again.';
  }
}

export default function PinGate({ children }: { children: ReactNode }) {
  const [screen, setScreen] = useState<Screen>('loading');
  const [name, setName] = useState('');
  const [code, setCode] = useState(() => new URLSearchParams(window.location.search).get('invite') ?? '');
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  const [space, setSpace] = useState(() => session.get(OPEN) ?? '');
  const [sharing, setSharing] = useState(false);

  const start = useCallback(async () => {
    if (!configured) return setScreen('setup');
    if (session.get(OPEN)) return setScreen('open');
    setScreen('loading');
    try {
      const { exists } = await rpc('space_status');
      if (!exists) device.set(TOKEN, null);
      setScreen(!exists ? 'create' : device.get(TOKEN) ? 'unlock' : 'join');
    } catch {
      setScreen('offline');
    }
  }, []);

  useEffect(() => { void start(); }, [start]);

  useEffect(() => {
    const share = () => setSharing(true);
    const lock = () => { session.set(OPEN, null); window.location.reload(); };
    window.addEventListener('faves:invite', share);
    window.addEventListener('faves:lock', lock);
    return () => {
      window.removeEventListener('faves:invite', share);
      window.removeEventListener('faves:lock', lock);
    };
  }, []);

  const enter = () => {
    session.set(OPEN, space);
    window.history.replaceState(null, '', window.location.pathname);
    window.scrollTo(0, 0);
    setScreen('open');
  };

  const submit = async (value: string) => {
    if (screen !== 'unlock' && !name.trim()) { setPin(''); return setError('Tell me your name first ♡'); }
    if (screen === 'join' && !code.trim()) { setPin(''); return setError('Add the invitation code first ♡'); }
    if (screen === 'create' && firstPin === null) { setFirstPin(value); setPin(''); return; }
    if (screen === 'create' && firstPin !== value) {
      setFirstPin(null); setPin('');
      return setError('Those PINs didn’t match. Choose again.');
    }
    setBusy(true);
    try {
      const reply =
        screen === 'create' ? await rpc('create_space', { p_name: name, p_pin: value })
        : screen === 'join' ? await rpc('join_space', { p_code: code, p_name: name, p_pin: value })
        : await rpc('unlock_space', { p_token: device.get(TOKEN) ?? '', p_pin: value });
      if (reply.ok) {
        device.set(TOKEN, reply.token!);
        setSpace(reply.code!);
        session.set(OPEN, reply.code!);
        window.history.replaceState(null, '', window.location.pathname);
        window.scrollTo(0, 0);
        setScreen(screen === 'create' || (reply.members ?? 2) < 2 ? 'invite' : 'open');
      } else if (reply.error === 'unknown_device') {
        device.set(TOKEN, null); setScreen('join'); setError('Please join again with your invitation.');
      } else {
        setError(message(reply));
        if (reply.error === 'space_exists') { setFirstPin(null); setScreen('join'); }
      }
    } catch {
      setError('Couldn’t reach our space. Check your internet.');
    } finally {
      setPin('');
      setBusy(false);
    }
  };

  const press = (key: string) => {
    if (busy || !key) return;
    setError('');
    if (key === '⌫') return setPin((p) => p.slice(0, -1));
    if (pin.length >= 4) return;
    const next = pin + key;
    setPin(next);
    if (next.length === 4) window.setTimeout(() => void submit(next), 180);
  };

  const entering = screen === 'create' || screen === 'join' || screen === 'unlock';

  useEffect(() => {
    if (!entering) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return;
      if (/^\d$/.test(event.key)) press(event.key);
      if (event.key === 'Backspace') press('⌫');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const copy = async (label: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); }
    catch { window.prompt('Copy this:', text); }
  };

  const inviteCard = (done: () => void, label: string) => (
    <>
      <h1 className="gate__title">Invite your person ♡</h1>
      <p className="gate__text">Share this link. Tell them our PIN yourself, separately.</p>
      <p className="gate__code">{formatCode(space)}</p>
      <p className="gate__link">{inviteLink(space)}</p>
      <a
        className="btn btn--primary gate__wa"
        target="_blank"
        rel="noreferrer"
        href={`https://wa.me/?text=${encodeURIComponent(`I made a private little space for us ♡ Join me here: ${inviteLink(space)}`)}`}
      >
        Share on WhatsApp ♡
      </a>
      <div className="gate__row">
        <button type="button" className="btn btn--ghost" onClick={() => void copy('link', inviteLink(space))}>
          {copied === 'link' ? 'Link copied ✓' : 'Copy link'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => void copy('code', formatCode(space))}>
          {copied === 'code' ? 'Code copied ✓' : 'Copy code'}
        </button>
      </div>
      <button type="button" className="gate__switch" onClick={done}>{label}</button>
    </>
  );

  if (screen === 'open') {
    return (
      <>
        {children}
        {sharing && (
          <div className="gate gate--overlay" role="dialog" aria-modal="true" aria-label="Invite your partner">
            <div className="gate__card">{inviteCard(() => setSharing(false), 'Close')}</div>
          </div>
        )}
      </>
    );
  }

  return (
    <main className="gate">
      <Ambience variant="mixed" count={22} seed={7} />
      <div className="gate__card">
        <HeartBuddy mood={error ? 'think' : pin ? 'cheer' : 'wave'} size={96} decorative />
        {screen === 'loading' && <p className="gate__text">Opening our little world…</p>}
        {screen === 'setup' && (
          <p className="gate__text">Our private space isn’t set up yet. Add the Supabase environment variables and redeploy.</p>
        )}
        {screen === 'offline' && (
          <>
            <p className="gate__text">Couldn’t reach our space.</p>
            <button type="button" className="btn btn--primary" onClick={() => void start()}>Try again ♡</button>
          </>
        )}
        {screen === 'invite' && inviteCard(enter, 'Enter our space →')}
        {entering && (
          <>
            <h1 className="gate__title">
              {screen === 'create' ? 'Create our private space' : screen === 'join' ? 'You’re invited, love' : 'Welcome back, love'}
            </h1>
            <p className="gate__text">
              {screen === 'create'
                ? firstPin === null ? 'Choose a 4 digit PIN for the two of us.' : 'Enter the same PIN once more.'
                : 'Enter our shared 4 digit PIN.'}
            </p>
            {screen !== 'unlock' && (
              <input className="gate__input" value={name} maxLength={30} placeholder="Your name" aria-label="Your name"
                onChange={(e) => { setName(e.target.value); setError(''); }} />
            )}
            {screen === 'join' && (
              <input className="gate__input" value={code} placeholder="Invitation code" aria-label="Invitation code"
                autoCapitalize="characters" onChange={(e) => { setCode(e.target.value); setError(''); }} />
            )}
            <div className={`gate__dots ${error ? 'is-wrong' : ''}`} aria-label={`${pin.length} of 4 digits entered`}>
              {[0, 1, 2, 3].map((i) => <span key={i} className={i < pin.length ? 'is-on' : ''}>♥</span>)}
            </div>
            <p className="gate__error" role="alert">{busy ? 'Unlocking…' : error}</p>
            <div className="gate__pad">
              {KEYS.map((key, i) => key
                ? <button key={i} type="button" disabled={busy} onClick={() => press(key)}
                    aria-label={key === '⌫' ? 'Delete' : key}>{key}</button>
                : <span key={i} />)}
            </div>
            {screen === 'unlock' && (
              <button type="button" className="gate__switch" onClick={() => { setPin(''); setError(''); setScreen('join'); }}>
                Use an invitation code instead
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
}
