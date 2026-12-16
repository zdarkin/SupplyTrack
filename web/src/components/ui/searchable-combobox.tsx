"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronsUpDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ComboboxOption {
  value: string;
  label: string;
  meta?: string;
  keywords?: string;
  disabled?: boolean;
  tone?: "default" | "warning" | "danger";
}

interface SearchableComboboxProps {
  id?: string;
  name?: string;
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  ariaLabel?: string;
  allowClear?: boolean;
}

export function SearchableCombobox({
  id,
  name,
  options,
  value,
  onChange,
  placeholder = "Select an option...",
  searchPlaceholder = "Search options...",
  emptyMessage = "No matching options.",
  disabled = false,
  className,
  triggerClassName,
  ariaLabel,
  allowClear = false,
}: SearchableComboboxProps) {
  const generatedId = useId();
  const triggerId = id ?? `combobox-${generatedId}`;
  const listboxId = `${triggerId}-listbox`;
  const searchInputId = `${triggerId}-search`;

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [openUpward, setOpenUpward] = useState(false);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const haystack = `${opt.label} ${opt.meta ?? ""} ${opt.keywords ?? ""}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [options, query]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setHighlightedIndex(0);
      return;
    }

    if (triggerRef.current && typeof window !== "undefined") {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 280 && rect.top > spaceBelow);
    }

    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function selectOption(opt: ComboboxOption) {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        filteredOptions.length === 0
          ? 0
          : (prev + 1) % filteredOptions.length
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        filteredOptions.length === 0
          ? 0
          : (prev - 1 + filteredOptions.length) % filteredOptions.length
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target && !target.disabled) {
        selectOption(target);
      }
    }
  }

  return (
    <div ref={containerRef} className={cn("relative w-full min-w-0", className)}>
      {name ? <input type="hidden" name={name} value={value} /> : null}

      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-left text-sm text-[#18181B] transition-colors hover:border-[#94A3B8] focus-visible:border-[#006CA7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]/30 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-60",
          triggerClassName
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {selectedOption?.tone === "danger" ? (
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-[#DC2626]"
            />
          ) : selectedOption?.tone === "warning" ? (
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-[#D97706]"
            />
          ) : null}
          <span
            className={cn(
              "truncate",
              selectedOption ? "font-medium text-[#18181B]" : "text-[#52525B]"
            )}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>

        <span className="flex shrink-0 items-center gap-1.5">
          {selectedOption?.meta ? (
            <span className="hidden text-xs text-[#52525B] tabular-nums sm:inline">
              {selectedOption.meta}
            </span>
          ) : null}
          <ChevronsUpDown
            className="h-4 w-4 text-[#52525B]"
            aria-hidden="true"
          />
        </span>
      </button>

      {open ? (
        <div
          className={cn(
            "absolute left-0 z-50 w-full min-w-[220px] overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-lg",
            openUpward ? "bottom-full mb-1.5" : "top-full mt-1.5"
          )}
        >
          <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-3 py-2">
            <Search
              className="h-4 w-4 shrink-0 text-[#52525B]"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              id={searchInputId}
              name={`${triggerId}-search`}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full bg-transparent text-sm text-[#18181B] placeholder:text-[#52525B] focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <ul
            id={listboxId}
            role="listbox"
            className="max-h-60 overflow-y-auto p-1"
          >
            {allowClear && value ? (
              <li role="presentation">
                <button
                  type="button"
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className="flex min-h-10 w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]"
                >
                  <span>Clear selection</span>
                </button>
              </li>
            ) : null}

            {filteredOptions.length === 0 ? (
              <li className="px-3 py-5 text-center text-xs text-[#52525B]">
                {emptyMessage}
              </li>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <li key={opt.value} role="presentation">
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => selectOption(opt)}
                      className={cn(
                        "flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                        isSelected
                          ? "bg-[#E7F2F8] font-semibold text-[#005C8A]"
                          : isHighlighted
                            ? "bg-[#F4F4F5] text-[#18181B]"
                            : "text-[#18181B] hover:bg-[#F4F4F5]"
                      )}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        {opt.tone === "danger" ? (
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-full bg-[#DC2626]"
                          />
                        ) : opt.tone === "warning" ? (
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-full bg-[#D97706]"
                          />
                        ) : null}
                        <span className="truncate">{opt.label}</span>
                      </span>

                      <span className="flex shrink-0 items-center gap-1.5">
                        {opt.meta ? (
                          <span className="text-xs font-normal text-[#52525B] tabular-nums">
                            {opt.meta}
                          </span>
                        ) : null}
                        {isSelected ? (
                          <Check
                            className="h-4 w-4 text-[#005C8A]"
                            aria-hidden="true"
                          />
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
