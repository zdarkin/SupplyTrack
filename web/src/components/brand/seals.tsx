import React from "react";
import { cn } from "@/lib/utils";

interface SealProps {
  className?: string;
  priority?: boolean;
}

export function HtuSeal({ className, priority = false }: SealProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/htu-seal.png"
      alt="Holy Trinity University seal"
      width={128}
      height={128}
      decoding="async"
      fetchPriority={priority ? "high" : undefined}
      draggable={false}
      className={cn("shrink-0 rounded-full object-contain select-none", className)}
    />
  );
}

export function CnhsSeal({ className, priority = false }: SealProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/cnhs-seal.png"
      alt="College of Nursing and Health Sciences seal"
      width={128}
      height={128}
      decoding="async"
      fetchPriority={priority ? "high" : undefined}
      draggable={false}
      className={cn("shrink-0 rounded-full object-contain select-none", className)}
    />
  );
}
