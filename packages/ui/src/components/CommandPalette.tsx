'use client';

import { Command } from 'cmdk';
import * as React from 'react';
import { useEffect, useState } from 'react';
import { ArrowRight, CornerDownLeft, Search, X } from 'lucide-react';
import { cn } from '../lib/cn';

export interface CommandPaletteItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
  keywords?: string[];
  icon?: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  items: CommandPaletteItem[];
  placeholder?: string;
  emptyActionLabel?: (query: string) => string;
  onSearchSubmit?: (query: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function CommandPalette({
  items,
  placeholder = 'Jump to a screen, or type a niche / @channel…',
  emptyActionLabel,
  onSearchSubmit,
  open: controlledOpen,
  onOpenChange,
}: CommandPaletteProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [query, setQuery] = useState('');

  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) {
      onOpenChange(next);
    } else {
      setUncontrolledOpen(next);
    }
    if (!next) {
      setQuery('');
    }
  };

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const grouped = items.reduce<Record<string, CommandPaletteItem[]>>(
    (acc, item) => {
      const list = acc[item.group] ?? [];
      list.push(item);
      acc[item.group] = list;
      return acc;
    },
    {},
  );

  const trimmed = query.trim();

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[14vh] backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          setOpen(false);
        }
      }}
    >
      <Command
        label="Command palette"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-cl-border-strong bg-cl-surface text-cl-ink shadow-2xl overscroll-contain"
        loop
      >
        <div className="flex items-center gap-2.5 border-b border-cl-border px-3.5">
          <Search
            className="h-4 w-4 shrink-0 text-cl-ink-muted"
            aria-hidden="true"
          />
          <Command.Input
            value={query}
            onValueChange={setQuery}
            autoFocus
            placeholder={placeholder}
            className="h-12 w-full bg-transparent text-sm text-cl-ink placeholder:text-cl-ink-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close command palette"
            className="rounded-lg p-1 text-cl-ink-muted transition-colors hover:bg-cl-surface-subtle hover:text-cl-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <Command.List className="max-h-80 overflow-y-auto p-2">
          {trimmed && onSearchSubmit ? (
            <Command.Group
              heading="Quick Search"
              className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-cl-ink-muted"
            >
              <Command.Item
                value={`__search__ ${trimmed}`}
                onSelect={() => {
                  onSearchSubmit(trimmed);
                  setOpen(false);
                }}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 text-xs font-medium text-cl-ink aria-selected:bg-cl-accent-soft aria-selected:text-cl-accent-ink"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-cl-accent"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {emptyActionLabel
                      ? emptyActionLabel(trimmed)
                      : `Run search for “${trimmed}”`}
                  </span>
                </span>
                <kbd className="inline-flex items-center gap-0.5 rounded border border-cl-border bg-cl-surface px-1.5 py-0.5 font-mono text-[10px] text-cl-ink-muted">
                  <CornerDownLeft className="h-2.5 w-2.5" aria-hidden="true" />
                </kbd>
              </Command.Item>
            </Command.Group>
          ) : null}

          <Command.Empty className="px-3 py-8 text-center text-xs text-cl-ink-muted">
            No matching commands.
          </Command.Empty>

          {Object.entries(grouped).map(([groupName, groupItems]) => (
            <Command.Group
              key={groupName}
              heading={groupName}
              className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-cl-ink-muted"
            >
              {groupItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Command.Item
                    key={item.id}
                    value={`${item.label} ${item.hint ?? ''} ${(item.keywords ?? []).join(' ')}`}
                    onSelect={() => {
                      item.onSelect();
                      setOpen(false);
                    }}
                    className={cn(
                      'flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-cl-ink-secondary aria-selected:bg-cl-surface-subtle aria-selected:text-cl-ink',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      {Icon ? (
                        <Icon
                          className="h-3.5 w-3.5 shrink-0 text-cl-ink-muted"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="truncate font-medium text-cl-ink">
                        {item.label}
                      </span>
                    </span>
                    {item.hint ? (
                      <span className="shrink-0 font-mono text-[10px] text-cl-ink-muted">
                        {item.hint}
                      </span>
                    ) : null}
                  </Command.Item>
                );
              })}
            </Command.Group>
          ))}
        </Command.List>

        <div className="flex items-center justify-between border-t border-cl-border bg-cl-surface-subtle/70 px-3.5 py-2 text-[11px] text-cl-ink-muted">
          <span>Use ↑↓ to navigate · Enter to open</span>
          <kbd className="rounded border border-cl-border bg-cl-surface px-1.5 py-0.5 font-mono text-[10px]">
            ESC
          </kbd>
        </div>
      </Command>
    </div>
  );
}
