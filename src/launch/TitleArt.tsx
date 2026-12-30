import { memo, type CSSProperties } from 'react';
import { TITLE, cardTiming } from './sequence';

const letters: Record<string, string> = {
  A: 'M-23 21V20Q-19 19 -16 12L-2 -22H1L16 13Q19 20 23 20V21H2V20Q10 19 7 13L5 8H-11L-13 14Q-15 20 -8 20V21ZM-10 5H4L-3 -12Z',
  E: 'M-17 -21H15L16 -10H15Q13 -18 4 -18H-3V-2H2Q9 -2 9 -9H10V8H9Q8 1 2 1H-3V14Q-3 18 2 18H4Q13 18 17 9H18L15 21H-17V20Q-11 20 -11 14V-14Q-11 -20 -17 -20Z',
  T: 'M-18 -21H18L19 -9H18Q16 -18 6 -18H4V14Q4 20 11 20V21H-11V20Q-4 20 -4 14V-18H-6Q-16 -18 -18 -9H-19Z',
  H: 'M-22 -21H-2V-20Q-8 -20 -8 -14V-2H8V-14Q8 -20 2 -20V-21H22V-20Q16 -20 16 -14V14Q16 20 22 20V21H2V20Q8 20 8 14V1H-8V14Q-8 20 -2 20V21H-22V20Q-16 20 -16 14V-14Q-16 -20 -22 -20Z',
  R: 'M-19 -21H0Q16 -21 16 -10Q16 -1 5 1Q17 20 22 20V21H10Q7 21 4 15L-4 2H-5V14Q-5 20 1 20V21H-19V20Q-13 20 -13 14V-14Q-13 -20 -19 -20ZM-5 -18V-1Q7 0 7 -10Q7 -19 -5 -18Z',
  I: 'M-12 -21H12V-20Q4 -20 4 -14V14Q4 20 12 20V21H-12V20Q-4 20 -4 14V-14Q-4 -20 -12 -20Z',
};

const suits = {
  red: { tint: '#ab2536', base: '#380a1a', light: '#ff7355', shape: 'M0 -11 3 -5 2 3 9 0 5 5 1.6 5 1.6 10 -1.6 10 -1.6 5 -5 5 -9 0 -2 3 -3 -5Z' },
  green: { tint: '#068464', base: '#062125', light: '#5affbf', shape: 'M1 8V1L10 -8 8 0ZM-1 8V1L-10 -8 -8 0ZM0 -11L3 -6 0 -2 -3 -6ZM0 12L-9 5 -5 10H5L9 5Z' },
  blue: { tint: '#215bb8', base: '#0b173c', light: '#65d2ff', shape: 'M0 -12 3 -3 10 0 3 3 0 12 -3 3 -10 0 -3 -3ZM0 -4 1.7 0 0 4 -1.7 0ZM-7 -8L-4 -7 -6 -5ZM7 -8L4 -7 6 -5ZM-7 8L-4 7 -6 5ZM7 8L4 7 6 5Z' },
};
type Suit = keyof typeof suits;
const hand: Suit[] = ['red', 'red', 'red', 'green', 'green', 'blue', 'blue', 'blue'];

function Engraving() {
  return (
    <defs>
      <linearGradient id="foil" x2="0" y2="1">
        <stop stopColor="#fff7c4" /><stop offset=".28" stopColor="#efb057" />
        <stop offset=".5" stopColor="#fff1b9" /><stop offset=".8" stopColor="#b9702f" /><stop offset="1" stopColor="#ffd976" />
      </linearGradient>
      <linearGradient id="ivory" x2=".2" y2="1">
        <stop stopColor="#fff" /><stop offset=".6" stopColor="#fff4c4" /><stop offset="1" stopColor="#ffda86" />
      </linearGradient>
      {Object.entries(suits).map(([color, suit]) => (
        <linearGradient key={color} id={`enamel-${color}`} x2=".3" y2="1">
          <stop stopColor={suit.tint} /><stop offset="1" stopColor={suit.base} />
        </linearGradient>
      ))}
      <path id="facet" d="M0 -7 5 0 0 7 -5 0Z" stroke="#ffdb82" strokeWidth="1.2" />
      <path id="gleam" d="M0 -15 2 -2 16 0 2 2 0 15 -2 2 -16 0 -2 -2Z" />
      <g id="corners" fill="#ffda83">
        <path d="M31 43 35 49 30 53 26 49ZM7 42 25 36 18 42ZM-31 43 -35 49 -30 53 -26 49ZM-7 42 -25 36 -18 42Z" />
      </g>
      <g id="border" fill="none">
        <path d="M-31 -57H31L39 -49V49L31 57H-31L-39 49V-49Z" stroke="url(#foil)" strokeWidth="2.6" />
        <path d="M-25 -51H25Q25 -43 33 -42V42Q25 43 25 51H-25Q-25 43 -33 42V-42Q-25 -43 -25 -51Z" stroke="#f6cc78" strokeOpacity=".85" strokeWidth="1.3" />
        <use href="#corners" /><use href="#corners" transform="scale(1 -1)" />
      </g>
    </defs>
  );
}

function TitleCard({ index, letter }: { index: number; letter: string }) {
  const color = hand[index];
  const suit = suits[color];
  const angle = (index - 3.5) * 4.3;
  const style = { '--tilt': `${angle}deg`, '--turn': cardTiming(index) } as CSSProperties;

  return (
    <g className="title-card" style={style}>
      <g className="title-flip">
        <path d="M-31 -57H31L39 -49V49L31 57H-31L-39 49V-49Z" fill={`url(#enamel-${color})`} />
        <use href="#border" />
        <g className="title-back">
          <path d="M0 -39 27 0 0 39 -27 0Z M0 -30 21 0 0 30 -21 0Z" fill="none" stroke="url(#foil)" strokeWidth="1.5" />
          <path d={suit.shape} fillRule="evenodd" transform="scale(1.65)" fill="#fff0be" />
        </g>
        <g className="title-face">
          <path d={suit.shape} fillRule="evenodd" transform="translate(0 -39) scale(.85)" fill="#ffe7a1" />
          <use href="#facet" y="40" fill={suit.light} />
          <g transform="translate(0 1) scale(1.19)" fillRule="evenodd">
            <path d={letters[letter]} transform="translate(0 2)" fill="#160b19" />
            <path d={letters[letter]} fill="url(#ivory)" />
          </g>
        </g>
      </g>
    </g>
  );
}

function Crest() {
  return (
    <g transform="translate(0 -82)">
      <g className="title-crest">
        {[-1, 1].map(side => (
          <g key={side} transform={`scale(${side} 1)`}>
            <path d="M25 -1C60 -36 102 2 152 -34C118 8 74 -19 25 -1ZM35 5C62 -8 93 8 120 -4C97 22 67 4 35 5ZM38 12Q71 12 94 28Q64 25 38 12Z" fill="url(#foil)" />
            <path d="M51 -22Q77 -30 112 -24 M104 16H139" stroke="#d1a55e" strokeWidth="1.4" fill="none" />
            <use href="#facet" x="130" y="16" fill={side < 0 ? suits.red.light : suits.blue.light} />
          </g>
        ))}
        <path d="M0 -54 12 -22 41 -7 14 10 0 42 -14 10 -41 -7 -12 -22Z" fill="url(#foil)" />
        <path d="M0 -44 14 -12 33 -7 13 -3 0 33 -13 -3 -33 -7 -14 -12Z" fill="#481f20" />
        <path d="M0 -38 15 -7 0 27 -15 -7Z" fill="#f67c1a" />
        <path d="M0 -38 15 -7 0 0 -15 -7Z" fill="#ffd873" />
        <path d="M0 -38 0 0 -15 -7Z" fill="#fff9d7" /><path d="M0 27 15 -7 0 0Z" fill="#a72a16" />
        <use href="#gleam" x="-7" y="-17" fill="white" className="title-glint" />
      </g>
    </g>
  );
}

export const TitleArt = memo(function TitleArt() {
  return (
    <svg className="title-art" viewBox="-380 -154 760 300" aria-hidden="true">
      <Engraving />
      <g className="title-hand">
        {[...TITLE].map((letter, index) => <TitleCard key={index} letter={letter} index={index} />)}
        <g className="title-scan">
          <path d="M-67 0H67" stroke="#bafffc" strokeWidth="2" />
          <use href="#gleam" x="-57" fill="#edffff" /><use href="#gleam" x="57" fill="#edffff" />
        </g>
      </g>
      <g className="title-resonance" fill="none" strokeWidth="3" strokeLinecap="round" strokeDasharray=".16 1">
        <path pathLength="1" d="M-224 -10Q-174 -132 0 -82" stroke={suits.red.light} />
        <path pathLength="1" d="M0 -25V-82" stroke={suits.green.light} />
        <path pathLength="1" d="M224 -10Q174 -132 0 -82" stroke={suits.blue.light} />
      </g>
      <Crest />
    </svg>
  );
});
