import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import Confetti from './Confetti';
import HeartBuddy from './mascots/HeartBuddy';
import BunnyBuddy from './mascots/BunnyBuddy';
import StrawberryBuddy from './mascots/StrawberryBuddy';
import CupidBuddy from './mascots/CupidBuddy';

const LINES: Record<string, string[]> = {
  heart: ['Hehe, that tickles! ♡', 'I love you, Faves!', 'Mwah! 💋'],
  bunny: ['Boing boing! 🐰', 'Hop hop, birthday girl!', 'You found me!'],
  strawberry: ['You’re the sweetest! 🍓', 'Berry happy birthday!', 'Yay, a tap!'],
  cupid: ['Love delivery! 💌', 'Got you right in the heart!', 'Someone adores you ♡'],
};
const TRICKS = ['spin', 'jump', 'wiggle'];
const FRIENDS = ['bunny', 'heart', 'cupid', 'strawberry'] as const;
const BALLOONS = [0, 1, 2, 3, 4, 5];

type Pop = { id: number; x: number; y: number; text: string };

function Friend({ kind }: { kind: (typeof FRIENDS)[number] }) {
  if (kind === 'bunny') return <BunnyBuddy mood="cheer" size={72} decorative />;
  if (kind === 'cupid') return <CupidBuddy mood="fly" size={84} decorative />;
  if (kind === 'strawberry') return <StrawberryBuddy mood="cheer" size={72} decorative />;
  return <HeartBuddy mood="cheer" size={72} decorative />;
}

/** Tap reactions, wandering friends, poppable balloons and extra confetti. */
export default function PlayLayer() {
  const reduce = useReducedMotion();
  const [burst, setBurst] = useState(1);
  const [pop, setPop] = useState<Pop | null>(null);
  const [trip, setTrip] = useState(0);
  const [lives, setLives] = useState(BALLOONS.map(() => 0));
  const count = useRef(0);

  const celebrate = (x: number, y: number, text: string) => {
    count.current += 1;
    setBurst((b) => b + 1);
    setPop({ id: count.current, x: Math.min(Math.max(x, 110), window.innerWidth - 110), y: Math.max(y, 90), text });
  };

  // One listener covers every character on the site, including the wandering ones.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const mascot = (event.target as Element).closest?.('.mascot');
      if (!mascot || mascot.closest('.gate')) return;
      const kind = Object.keys(LINES).find((k) => mascot.classList.contains(`mascot--${k}`)) ?? 'heart';
      mascot.classList.remove(...TRICKS.map((t) => `do-${t}`));
      void (mascot as HTMLElement).offsetWidth; // restart the animation
      mascot.classList.add(`do-${TRICKS[Math.floor(Math.random() * TRICKS.length)]}`);
      const box = mascot.getBoundingClientRect();
      const lines = LINES[kind];
      // The corner companion already speaks for itself.
      const text = mascot.closest('.companion') ? '' : lines[Math.floor(Math.random() * lines.length)];
      celebrate(box.left + box.width / 2, box.top, text);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  useEffect(() => {
    if (!pop) return;
    const timer = window.setTimeout(() => setPop(null), 1800);
    return () => window.clearTimeout(timer);
  }, [pop]);

  const renew = (index: number) => setLives((all) => all.map((n, i) => (i === index ? n + 1 : n)));

  if (reduce) return null;
  const kind = FRIENDS[trip % FRIENDS.length];

  return (
    <div className="play" aria-hidden="true">
      <Confetti burst={burst} pieces={30} fromTop={burst === 1} />

      <div
        key={trip}
        className={`friend friend--${kind} ${trip % 2 ? 'friend--back' : ''}`}
        onAnimationEnd={(e) => { if (e.target === e.currentTarget) setTrip((t) => t + 1); }}
      >
        <Friend kind={kind} />
      </div>

      {BALLOONS.map((i) => (
        <button
          key={`${i}-${lives[i]}`}
          type="button"
          tabIndex={-1}
          className={`floaty floaty--${i % 3}`}
          style={{ left: `${4 + i * 17}%`, animationDelay: `${i * 3.5}s`, animationDuration: `${17 + (i % 3) * 4}s` }}
          onAnimationEnd={() => renew(i)}
          onClick={(e) => { celebrate(e.clientX, e.clientY, 'Pop! 🎉'); renew(i); }}
        />
      ))}

      {pop?.text && <p key={pop.id} className="play__say" style={{ left: pop.x, top: pop.y }}>{pop.text}</p>}
    </div>
  );
}
