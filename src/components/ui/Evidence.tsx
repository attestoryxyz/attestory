import { CHECKLIST, STATE_LABEL, tally, type ItemState, type States } from "@/lib/evidence/checklist";

export function StateBadge({ state, className = "" }: { state: ItemState; className?: string }) {
  return (
    <span className={`stage st-${state} ${className}`} data-state={state}>
      {STATE_LABEL[state]}
    </span>
  );
}

const N = CHECKLIST.length;
const at = (deg: number, r: number) => `${(50 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)} ${(50 - r * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`;
function slice(i: number) {
  const w = 360 / N;
  const mid = i * w + w / 2;
  // Each slice is pushed out a little so an even gap separates neighbours.
  const push = 4;
  const [cx, cy] = at(mid, push).split(" ").map(Number);
  const p = (deg: number, r: number) => `${(cx + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)} ${(cy - r * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`;
  return `M${cx.toFixed(2)} ${cy.toFixed(2)}L${p(i * w + 3, 43)}A43 43 0 0 1 ${p((i + 1) * w - 3, 43)}Z`;
}

export const pieWords = (states: States) => {
  const t = tally(states);
  return `${t.found} found, ${t.not_found} not found, ${t.mismatch} not matching, ${t.not_checked} not checked, of ${N} items`;
};

/** Nine slices, one per checklist item, always in the same order starting at the top. No total, no grade. */
export function Pie({ states, size = 24, labels = false }: { states: States; size?: number; labels?: boolean }) {
  return (
    <span className="relative inline-block align-middle" style={{ width: size, height: size }}>
      <svg className="pie" width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={pieWords(states)}>
        <title>{pieWords(states)}</title>
        {CHECKLIST.map((item, i) => (
          <path key={item.id} d={slice(i)} className={`slice slice-${states[item.id]}`} />
        ))}
      </svg>
      {labels
        ? CHECKLIST.map((item, i) => {
            const [x, y] = at((i + 0.5) * (360 / N), 72).split(" ");
            return (
              <span key={item.id} aria-hidden="true" className="absolute text-center text-[11px] font-bold uppercase leading-[12px]" style={{ left: `${x}%`, top: `${y}%`, transform: "translate(-50%,-50%)" }}>
                {item.short}
              </span>
            );
          })
        : null}
    </span>
  );
}

export function Legend() {
  const words: Record<ItemState, string> = {
    found: "the evidence was read and it checks out",
    not_found: "we looked in the place the card names, and it is not there",
    mismatch: "it is there, but it does not agree with what it should",
    not_checked: "nobody looked, or it could not be read this time",
  };
  return (
    <ul className="grid gap-3 text-[14px]">
      {(Object.keys(words) as ItemState[]).map((s) => (
        <li key={s} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StateBadge state={s} />
          <span className="text-muted">{words[s]}</span>
        </li>
      ))}
    </ul>
  );
}
