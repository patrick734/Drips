"use client";

import type { Asset } from "@/lib/asset";
import { amount } from "@/lib/format";

/** "What are you sending": HYPE or a token address, with what the wallet holds. */
export function AssetField({ label = "Asset", value, onChange, asset }: { label?: string; value: string; onChange: (v: string) => void; asset: Asset }) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label">{label}</span>
        <span className="flex gap-1.5">
          <button type="button" onClick={() => onChange("")} className={`chip ${asset.isHype ? "border-gold/60 text-gold" : "text-muted"}`}>
            HYPE
          </button>
          <button type="button" onClick={() => onChange(asset.isHype ? "0x" : value)} className={`chip ${!asset.isHype ? "border-gold/60 text-gold" : "text-muted"}`}>
            Token
          </button>
        </span>
      </div>
      {!asset.isHype && (
        <input
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          placeholder="token address 0x…"
          spellCheck={false}
          className="num mt-2 h-11 w-full border border-line bg-panel-2 px-3 text-[13px] outline-none focus:border-gold/60"
        />
      )}
      <p className="num mt-1.5 text-[11.5px] text-muted">
        {asset.isHype ? (
          `HYPE${asset.balance != null ? ` · you hold ${amount(asset.balance)}` : ""}`
        ) : asset.ready ? (
          `${asset.symbol} · ${asset.decimals} decimals${asset.balance != null ? ` · you hold ${amount(asset.balance, asset.decimals)}` : ""}`
        ) : asset.invalid && value.length > 2 ? (
          <span className="text-amber">That isn&apos;t a token on Elysium.</span>
        ) : (
          "Paste the token's address."
        )}
      </p>
    </div>
  );
}

export function ListField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const load = (f: File | undefined) => {
    if (!f) return;
    void f.text().then(onChange);
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="label">Recipients · one &ldquo;address, total amount&rdquo; per line</span>
        <label className="chip cursor-pointer text-sea">
          Upload CSV
          <input type="file" accept=".csv,.txt" className="hidden" onChange={(e) => load(e.target.files?.[0])} />
        </label>
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "0x1234…abcd, 100\n0x5678…ef01, 250"}
        spellCheck={false}
        rows={8}
        className="num mt-2 w-full resize-y border border-line bg-panel-2 p-3 text-[12.5px] leading-relaxed outline-none focus:border-gold/60"
      />
    </div>
  );
}

export function Problems({ errors }: { errors: string[] }) {
  if (!errors.length) return null;
  return (
    <ul className="num mt-2 space-y-0.5 text-[11.5px] text-amber">
      {errors.slice(0, 6).map((e) => (
        <li key={e}>{e}</li>
      ))}
      {errors.length > 6 && <li>…and {errors.length - 6} more.</li>}
    </ul>
  );
}
