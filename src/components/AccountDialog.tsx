import { useState, type FormEvent, type ReactNode } from "react";
import { FlaskConical, KeyRound, Plug } from "lucide-react";

import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { freshAccount, generateToken, portOf, withPort, type Account } from "@/hooks/use-accounts";

interface AccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "add" | "edit";
  /** The account being edited, or null when adding. */
  account: Account | null;
  accounts: Account[];
  onSave: (account: Account, isNew: boolean) => void;
}

/** Adds an account, or edits which bot belongs to it. */
export function AccountDialog({ open, onOpenChange, mode, account, accounts, onSave }: AccountDialogProps) {
  const [base] = useState<Account>(() => account ?? freshAccount(accounts));
  const [name, setName] = useState(base.name);
  const [source, setSource] = useState<"live" | "demo">(base.source);
  const [botPath, setBotPath] = useState(base.botPath);
  const [botArgs, setBotArgs] = useState(base.botArgs);
  const [port, setPort] = useState(String(portOf(base.bridgeUrl) ?? ""));
  const [token, setToken] = useState(base.token);
  const [problem, setProblem] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setProblem("Give this account a name, such as the character or login name.");
      return;
    }

    let bridgeUrl = base.bridgeUrl;
    if (source === "live") {
      const wanted = Number(port);
      if (!Number.isInteger(wanted) || wanted < 1 || wanted > 65535) {
        setProblem("The bridge port must be a whole number between 1 and 65535.");
        return;
      }
      const taken = accounts.some((other) => other.id !== base.id && portOf(other.bridgeUrl) === wanted);
      if (taken) {
        setProblem(`Another account already uses port ${wanted}. Each bot needs its own bridge port.`);
        return;
      }
      bridgeUrl = withPort(base.bridgeUrl, wanted);
    }

    onSave(
      {
        ...base,
        name: cleanName,
        source,
        botPath: botPath.trim(),
        botArgs: botArgs.trim(),
        bridgeUrl,
        token: token.trim(),
      },
      mode === "add",
    );
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{mode === "add" ? "Add account" : "Account settings"}</DialogTitle>
          <DialogDescription>
            Every account is one tab and one bot of its own. The hub gives each bot its own bridge port and token when
            it opens it.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} noValidate className="grid gap-5">
          <Field id="account-name" label="Account name">
            <Input
              id="account-name"
              value={name}
              autoFocus
              placeholder="Character or login name"
              onChange={(event) => {
                setName(event.target.value);
                setProblem(null);
              }}
            />
          </Field>

          <div className="grid gap-2">
            <span className="text-sm font-medium">Where its state comes from</span>
            <Segmented
              label="Data source"
              value={source}
              options={[
                { value: "live", label: "Bot bridge", icon: Plug },
                { value: "demo", label: "Demo data", icon: FlaskConical },
              ]}
              onChange={(next) => {
                setSource(next);
                setProblem(null);
              }}
              className="w-full"
            />
          </div>

          {source === "live" ? (
            <>
              <Field
                id="account-bot"
                label="Bot program"
                hint={
                  <>
                    The bot&apos;s <span className="font-mono">.exe</span>, for example{" "}
                    <span className="font-mono">C:\OasisBot\OasisBot.exe</span>. It must have the WebBridge plugin in its{" "}
                    <span className="font-mono">Data/Plugins</span>. Without the path you can still connect to a bot you
                    opened yourself.
                  </>
                }
              >
                <Input
                  id="account-bot"
                  value={botPath}
                  spellCheck={false}
                  placeholder="C:\OasisBot\OasisBot.exe"
                  onChange={(event) => setBotPath(event.target.value)}
                />
              </Field>

              <Field
                id="account-args"
                label="Program arguments (optional)"
                hint="Extra arguments the bot should start with, exactly as you would type them after the exe."
              >
                <Input
                  id="account-args"
                  value={botArgs}
                  spellCheck={false}
                  placeholder="--profile Kervan"
                  onChange={(event) => setBotArgs(event.target.value)}
                />
              </Field>

              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  id="account-port"
                  label="Bridge port"
                  hint="The hub talks to this bot on 127.0.0.1 at this port. Each account needs its own."
                >
                  <Input
                    id="account-port"
                    value={port}
                    inputMode="numeric"
                    spellCheck={false}
                    onChange={(event) => {
                      setPort(event.target.value);
                      setProblem(null);
                    }}
                  />
                </Field>

                <Field
                  id="account-instance"
                  label="Instance ID"
                  hint="Generated for this account. The bot's bridge identifies itself with it."
                >
                  <Input id="account-instance" value={base.instanceId} readOnly className="font-mono text-[12px]" />
                </Field>
              </div>

              <Field
                id="account-token"
                label="Bridge token"
                hint="Kept in this hub and handed to the bot when the hub opens it. If you attach to a bot you started yourself, use that bot's own token instead."
              >
                <div className="flex gap-2">
                  <Input id="account-token" value={token} readOnly className="min-w-0 font-mono text-[12px]" />
                  <Button type="button" variant="outline" size="sm" onClick={() => setToken(generateToken())}>
                    <KeyRound />
                    New token
                  </Button>
                </div>
              </Field>
            </>
          ) : (
            <p className="text-sm leading-relaxed text-muted-foreground">
              A simulated bot that lives inside the hub. Every button works, and nothing reaches OasisBot. Switch this
              account to <span className="font-medium text-foreground">Bot bridge</span> when you want it to control a
              real bot.
            </p>
          )}

          {problem && (
            <p role="alert" className="text-[13px] text-destructive-text">
              {problem}
            </p>
          )}

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit">{mode === "add" ? "Create account" : "Save changes"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveAccountDialog({
  open,
  onOpenChange,
  account,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: Account;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove “{account.name}” from the hub?</DialogTitle>
          <DialogDescription>
            The hub forgets this tab and its bridge token. The bot itself keeps running in OasisBot; close it from
            there if you opened it. This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="ghost">
              Keep it
            </Button>
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            Remove account
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  );
}
