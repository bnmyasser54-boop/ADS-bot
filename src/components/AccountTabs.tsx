import { Pencil, Plus, Trash2 } from "lucide-react";

import { StatusDot, type DotTone } from "@/components/StatusDot";
import type { Account } from "@/hooks/use-accounts";
import type { ConnectionState } from "@/lib/bridge/types";
import { cn } from "@/lib/utils";

/** What a tab needs to paint its account's state. */
export interface AccountSignal {
  connection: ConnectionState;
  running: boolean;
}

interface AccountTabsProps {
  accounts: Account[];
  activeId: string;
  signals: Record<string, AccountSignal>;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onEdit: () => void;
  onRemove: () => void;
}

function describe(signal: AccountSignal, source: Account["source"]) {
  if (source === "demo") return "Simulated bot (demo data)";
  if (signal.connection === "connecting") return "Connecting";
  if (signal.connection !== "connected") return "Offline";
  return signal.running ? "Bot running" : "Connected, bot stopped";
}

function tone(signal: AccountSignal, source: Account["source"]): DotTone {
  if (source === "demo") return "waiting";
  if (signal.connection !== "connected") return signal.connection === "connecting" ? "waiting" : "off";
  return signal.running ? "live" : "waiting";
}

/** The row of accounts above every page. One tab, one bot. */
export function AccountTabs({ accounts, activeId, signals, onSelect, onAdd, onEdit, onRemove }: AccountTabsProps) {
  const offline: AccountSignal = { connection: "disconnected", running: false };
  const canRemove = accounts.length > 1;

  return (
    <div
      role="tablist"
      aria-label="Bot accounts"
      className="flex h-12 shrink-0 items-end gap-1 overflow-x-auto border-b bg-background/55 px-2 backdrop-blur lg:px-4"
    >
      {accounts.map((account) => {
        const active = account.id === activeId;
        const signal = signals[account.id] ?? offline;
        return (
          <button
            key={account.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={`${account.name} · ${describe(signal, account.source)}`}
            onClick={() => onSelect(account.id)}
            className={cn(
              "flex h-9 max-w-64 min-w-0 shrink-0 items-center gap-2 rounded-t-lg border border-b-0 px-3 text-[13px] font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
              active
                ? "border-border bg-background/85 text-foreground shadow-[inset_0_1px_0_var(--glass-edge)]"
                : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <StatusDot tone={tone(signal, account.source)} className={account.source === "demo" ? "opacity-60" : undefined} />
            <span className="truncate">{account.name}</span>
            {account.source === "demo" && (
              <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] tracking-wide text-muted-foreground uppercase">
                Demo
              </span>
            )}
          </button>
        );
      })}

      <button
        type="button"
        onClick={onAdd}
        title="Add account"
        aria-label="Add account"
        className="mb-px flex h-9 shrink-0 items-center gap-1.5 rounded-t-lg border border-b-0 border-dashed border-input px-2.5 text-[13px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
      >
        <Plus className="size-4" />
        <span className="max-sm:hidden">Add account</span>
      </button>

      <div className="mb-px ml-auto flex shrink-0 items-center gap-0.5 self-center">
        <IconButton label="Account settings" title="Edit this account and its bot" onClick={onEdit}>
          <Pencil className="size-3.5" />
        </IconButton>
        <IconButton
          label="Remove account"
          title={canRemove ? "Remove this account from the hub" : "The hub keeps at least one account"}
          onClick={onRemove}
          disabled={!canRemove}
        >
          <Trash2 className="size-3.5" />
        </IconButton>
      </div>
    </div>
  );
}

function IconButton({
  label,
  title,
  onClick,
  disabled,
  children,
}: {
  label: string;
  title: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-35"
    >
      {children}
    </button>
  );
}
