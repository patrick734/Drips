import { SITE } from "@/config/site";

/** The Drip mark: a drop (teal) over three rising bars (pink), one buy at a time. Drawn on a 64 grid. */
export const DROP = "M32 4c-7 10-11 16-11 21a11 11 0 0 0 22 0c0-5-4-11-11-21z";
export const BARS = "M14 58v-8M32 58V44M50 58V38";

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(45,212,191,0.45))" } : undefined}>
      <path d={DROP} fill="#2DD4BF" />
      <path d={BARS} stroke="#F472B6" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

/** The brand name as a logo, in teal. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
