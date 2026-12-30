/** A string of beads such as the Indus craftsmen made: long carnelian, gold and blue faience. */
export function Rings() {
  const carnelian = (x: number, half: number) => (
    <g key={x}>
      <path d={`M${x - half} 8Q${x} 1.4 ${x + half} 8Q${x} 14.6 ${x - half} 8Z`} fill="#9c3214" />
      <path d={`M${x - half * 0.7} 7Q${x} 2.6 ${x + half * 0.7} 7Q${x} 5.4 ${x - half * 0.7} 7Z`} fill="#f0905c" opacity="0.75" />
    </g>
  );
  const round = (x: number, r: number, dark: string, light: string) => (
    <g key={x}><circle cx={x} cy="8" r={r} fill={dark} /><circle cx={x - r * 0.25} cy={8 - r * 0.35} r={r * 0.45} fill={light} opacity="0.8" /></g>
  );
  return (
    <svg className="rings" viewBox="0 0 200 16" aria-hidden>
      <path d="M4 8H196" stroke="#5c3a1e" strokeWidth="1.2" />
      {[100, 60, 140].map((x) => carnelian(x, x === 100 ? 17 : 13))}
      {[80, 120, 43, 157].map((x) => round(x, 3.6, '#a8752a', '#ffe3a0'))}
      {[74.8, 125.2, 36, 164].map((x) => round(x, 2.6, '#1c6664', '#8fd6cc'))}
      {[28, 172].map((x) => carnelian(x, 6))}
      {[19, 181].map((x) => round(x, 2.2, '#a8752a', '#ffe3a0'))}
    </svg>
  );
}
