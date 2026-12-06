import React from "react";
import { cn } from "@/lib/utils";

export function HtuSeal({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <circle cx="40" cy="40" r="38" fill="#FFFFFF" stroke="#D9A404" strokeWidth="3" />
      <circle cx="40" cy="40" r="32" fill="#1E5631" />
      <circle cx="40" cy="40" r="24" fill="#FFFFFF" />
      <path
        d="M27 24h26v19c0 8.5-5.6 15.6-13 18.5C32.6 58.6 27 51.5 27 43V24z"
        fill="#991B1B"
        stroke="#D9A404"
        strokeWidth="2"
      />
      <path d="M40 24v37.5M27 39h26" stroke="#FACC15" strokeWidth="2.5" />
      <circle cx="40" cy="39" r="5.5" fill="#FFFFFF" stroke="#D9A404" strokeWidth="1.5" />
      <text
        x="40"
        y="17"
        textAnchor="middle"
        fontSize="6"
        fontWeight="700"
        fill="#FFFFFF"
        fontFamily="serif"
      >
        HTU • 1940
      </text>
      <text
        x="40"
        y="69"
        textAnchor="middle"
        fontSize="5"
        fontWeight="700"
        fill="#FFFFFF"
        fontFamily="sans-serif"
      >
        VERITAS
      </text>
    </svg>
  );
}

export function CnhsSeal({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <circle cx="40" cy="40" r="38" fill="#FFFFFF" stroke="#166534" strokeWidth="2.5" />
      <circle cx="40" cy="40" r="31" fill="#F0FDF4" stroke="#166534" strokeWidth="1.5" />
      <circle cx="40" cy="40" r="21" fill="#FFFFFF" stroke="#166534" strokeWidth="1.2" />
      {/* Caduceus staff */}
      <line x1="40" y1="22" x2="40" y2="58" stroke="#166534" strokeWidth="2.2" strokeLinecap="round" />
      {/* Wings */}
      <path
        d="M26 29c4-3 9-2 14 2 5-4 10-5 14-2-3 4-8 6-14 5-6 1-11-1-14-5z"
        fill="#166534"
      />
      {/* Twin serpents */}
      <path
        d="M34 36c6 2 12 6 12 10s-12 6-12 10"
        fill="none"
        stroke="#166534"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M46 36c-6 2-12 6-12 10s12 6 12 10"
        fill="none"
        stroke="#15803D"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <text
        x="40"
        y="15"
        textAnchor="middle"
        fontSize="5.2"
        fontWeight="700"
        fill="#166534"
        fontFamily="sans-serif"
      >
        CNHS
      </text>
      <text
        x="40"
        y="68"
        textAnchor="middle"
        fontSize="4.6"
        fontWeight="700"
        fill="#166534"
        fontFamily="sans-serif"
      >
        HOLY TRINITY
      </text>
    </svg>
  );
}
