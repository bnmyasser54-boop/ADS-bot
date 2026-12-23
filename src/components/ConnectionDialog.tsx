import { useEffect, useId, useState, type FormEvent } from "react";
import { FlaskConical, Plug } from "lucide-react";

import { Segmented } from "@/components/Segmented";
import { StatusDot, type DotTone } from "@/components/StatusDot";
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
import { Switch } from "@/components/ui/switch";
import type { Account } from "@/hooks/use-accounts";
import type { ConnectionState } from "@/lib/bridge/types";

interface ConnectionFormProps {
  connection: ConnectionState;
  /** Why the last attempt failed. */
  error?: string;
  settings: Account;
  onChange: (change: Partial<Account>) => void;
  onConnect: () => void;
  onDisconnect: () => void;
}

interface ConnectionDialogProps extends ConnectionFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const TONES: Record<ConnectionState, DotTone> = {
  connected: "live",
  connecting: "waiting",
  disconnected: "off",
};

export function ConnectionDialog({ open, onOpenChange, ...form }: ConnectionDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Bridge connection</DialogTitle>
          <DialogDescription>
            The bridge is the local server the OasisBot plugin runs. The hub reads the bot&apos;s
            status from it and sends commands back.
          </DialogDescription>
        </DialogHeader>
        {/* Mounts fresh on every open, so the draft starts from what's saved. */}
        <ConnectionForm {...form} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function isBridgeAddress(value: string) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function ConnectionForm({
  connection,
  error,
  settings,
  onChange,
  onConnect,
  onDisconnect,
  onDone,
}: ConnectionFormProps & { onDone: () => void }) {
  const id = useId();
  const [source, setSource] = useState(settings.source);
  const [bridgeUrl, setBridgeUrl] = useState(settings.bridgeUrl);
  const [autoReconnect, setAutoReconnect] = useState(settings.autoReconnect);
  const [instanceId, setInstanceId] = useState(settings.instanceId);
  const [token, setToken] = useState(settings.token);
  const [invalid, setInvalid] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const connected = connection === "connected";
  const changed =
    source !== settings.source ||
    (source === "live" &&
      (bridgeUrl.trim() !== settings.bridgeUrl ||
        autoReconnect !== settings.autoReconnect ||
        instanceId.trim() !== settings.instanceId ||
        token.trim() !== settings.token));

  useEffect(() => {
    if (submitted && connected) onDone();
  }, [submitted, connected, onDone]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const address = bridgeUrl.trim();
    if (source === "live" && !isBridgeAddress(address)) {
      setInvalid(true);
      return;
    }
    if (changed) {
      onDisconnect();
      onChange({ source, bridgeUrl: address, autoReconnect, instanceId: instanceId.trim(), token: token.trim() });
    } else {
      onConnect();
    }
    setSubmitted(true);
  }

  const target = settings.source === "demo" ? "demo data" : settings.bridgeUrl;
  const summary =
    connection === "connected"
      ? `Connected to ${target}`
      : connection === "connecting"
        ? `Connecting to ${target}`
        : (error ?? "Disconnected");

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <p
        role="status"
        className="flex items-center gap-3 rounded-lg border bg-secondary px-3.5 py-3 wrap-anywhere"
      >
        <StatusDot tone={TONES[connection]} />
        {summary}
      </p>

      <Segmented
        label="Data source"
        value={source}
        options={[
          { value: "demo", label: "Demo data", icon: FlaskConical },
          { value: "live", label: "Live bridge", icon: Plug },
        ]}
        onChange={setSource}
        className="w-full"
      />

      {source === "live" ? (
        <div className="grid gap-5">
          <div className="grid gap-2">
            <Label htmlFor={`${id}-address`}>Bridge address</Label>
            <Input
              id={`${id}-address`}
              type="url"
              inputMode="url"
              spellCheck={false}
              placeholder="http://127.0.0.1:7710"
              value={bridgeUrl}
              aria-invalid={invalid}
              aria-describedby={invalid ? `${id}-problem` : undefined}
              onChange={(event) => {
                setBridgeUrl(event.target.value);
                setInvalid(false);
              }}
            />
            {invalid && (
              <p id={`${id}-problem`} className="text-[13px] text-destructive-text">
                Enter a full address, like http://127.0.0.1:7710
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-instance`}>Instance ID</Label>
            <Input
              id={`${id}-instance`}
              value={instanceId}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setInstanceId(event.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-token`}>Bridge token</Label>
            <Input
              id={`${id}-token`}
              type="password"
              value={token}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setToken(event.target.value)}
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              The hub fills both in for bots it opens itself. For a bot you started yourself, copy them from{" "}
              <span className="font-mono">User/WebBridge/&lt;instance&gt;.json</span> in the bot folder.
            </p>
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor={`${id}-reconnect`}>Reconnect automatically</Label>
            <Switch
              id={`${id}-reconnect`}
              checked={autoReconnect}
              onCheckedChange={setAutoReconnect}
            />
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground">
          A simulated bot that runs inside the hub. Every button works, nothing reaches the game.
        </p>
      )}

      <DialogFooter>
        {connected && !changed ? (
          <>
            <Button type="button" variant="outline" onClick={onDisconnect}>
              Disconnect
            </Button>
            <DialogClose asChild>
              <Button type="button">Done</Button>
            </DialogClose>
          </>
        ) : (
          <>
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={connection === "connecting"}>
              {connection === "connecting" ? "Connecting…" : "Connect"}
            </Button>
          </>
        )}
      </DialogFooter>
    </form>
  );
}
