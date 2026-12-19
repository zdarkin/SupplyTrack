"use client";

import React, { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

interface QuantityStepperInputProps {
  value: number;
  min?: number;
  max: number;
  onChange: (nextValue: number) => void;
  itemLabel: string;
  disabled?: boolean;
  incrementDisabled?: boolean;
  decrementDisabled?: boolean;
  size?: "sm" | "md" | "touch";
  plusVariant?: "outline" | "primary";
  inputAriaLabel?: string;
  className?: string;
}

export function QuantityStepperInput({
  value,
  min = 1,
  max,
  onChange,
  itemLabel,
  disabled = false,
  incrementDisabled = false,
  decrementDisabled = false,
  size = "md",
  plusVariant = "outline",
  inputAriaLabel,
  className,
}: QuantityStepperInputProps) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const effectiveMax = Math.max(min, max);
  const canDecrement = !disabled && !decrementDisabled && value > min;
  const canIncrement = !disabled && !incrementDisabled && value < max;

  const sizeClass =
    size === "sm"
      ? "h-8 w-8"
      : size === "touch"
        ? "min-h-11 min-w-11"
        : "h-10 w-10";

  const inputSizeClass =
    size === "sm"
      ? "h-8 w-12 text-xs"
      : size === "touch"
        ? "min-h-11 w-14 text-sm"
        : "h-10 w-12 text-sm";

  function commitValue(rawText: string) {
    const cleaned = rawText.replace(/\D/g, "");
    if (!cleaned) {
      setDraft(String(min));
      onChange(min);
      return;
    }
    const parsed = Number.parseInt(cleaned, 10);
    if (Number.isNaN(parsed)) {
      setDraft(String(min));
      onChange(min);
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    onChange(clamped);
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    const digitsOnly = raw.replace(/\D/g, "");
    if (digitsOnly === "") {
      setDraft("");
      return;
    }
    const parsed = Number.parseInt(digitsOnly, 10);
    if (Number.isNaN(parsed)) {
      setDraft("");
      return;
    }
    if (max <= 0) {
      const zeroOrMin = Math.max(0, min);
      setDraft(String(zeroOrMin));
      onChange(zeroOrMin);
      return;
    }
    if (parsed > effectiveMax) {
      setDraft(String(effectiveMax));
      onChange(effectiveMax);
      return;
    }
    setDraft(String(parsed));
    if (parsed >= min) {
      onChange(parsed);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (canIncrement) {
        onChange(Math.min(max, value + 1));
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (canDecrement) {
        onChange(Math.max(min, value - 1));
      }
    } else if (e.key === "Enter") {
      e.currentTarget.blur();
    }
  }

  function handleBlur() {
    commitValue(draft);
  }

  return (
    <div className={cn("flex shrink-0 items-center gap-1", className)}>
      <button
        type="button"
        aria-label={`Decrease ${itemLabel}`}
        disabled={!canDecrement && value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        className={cn(
          "flex items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#18181B] transition-colors hover:bg-[#F4F4F5] disabled:cursor-not-allowed disabled:opacity-40",
          sizeClass
        )}
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={inputAriaLabel ?? `Quantity for ${itemLabel}`}
        disabled={disabled}
        value={draft}
        onFocus={(e) => e.currentTarget.select()}
        onChange={handleInputChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={cn(
          "rounded-lg border border-[#CBD5E1] bg-white px-1 text-center font-bold text-[#18181B] tabular-nums focus-visible:border-[#006CA7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]/30 disabled:cursor-not-allowed disabled:opacity-50",
          inputSizeClass
        )}
      />

      <button
        type="button"
        aria-label={`Increase ${itemLabel}`}
        disabled={!canIncrement}
        onClick={() => onChange(Math.min(max, value + 1))}
        className={cn(
          "flex items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-40",
          plusVariant === "primary"
            ? "bg-[#0070A8] text-white hover:bg-[#005C8A]"
            : "border border-[#CBD5E1] bg-white text-[#18181B] hover:bg-[#F4F4F5]",
          sizeClass
        )}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
