/* eslint-disable @next/next/no-img-element */
"use client";

import { useState } from "react";

/** A coin's image from its metadata, or its ticker in a circle. */
export function CoinArt({ src, symbol, size = 48 }: { src?: string | null; symbol?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken)
    return (
      <img
        src={src}
        alt={symbol ?? "coin"}
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="flex-none rounded-full border border-line-2 bg-panel-2 object-cover"
        style={{ width: size, height: size }}
      />
    );
  return (
    <span
      className="num flex flex-none items-center justify-center rounded-full border border-line-2 bg-panel-2 text-gold"
      style={{ width: size, height: size, fontSize: size / 3.4 }}
    >
      {(symbol ?? "?").slice(0, 4)}
    </span>
  );
}
