import { memo, useLayoutEffect, useRef, useState } from "react";
import { FolderOpen, RotateCw } from "lucide-react";

import { EmptyNote, Panel } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useBot, useBotData } from "@/hooks/use-bot";
import { cn } from "@/lib/utils";

export const PluginsMenu = memo(function PluginsMenu() {
  const { act } = useBot();
  const { plugins, pluginLog } = useBotData();
  const [reloading, setReloading] = useState(false);
  const logRef = useRef<HTMLPreElement>(null);

  useLayoutEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [pluginLog]);

  async function reload() {
    setReloading(true);
    await act({ type: "reload-plugins" }, "Plugins reloaded");
    setReloading(false);
  }

  return (
    <div className="flex flex-col gap-3 lg:gap-4 @min-[43rem]/main:h-full">
      <Panel
        title="Plugins"
        action={
          <div className="flex gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => act({ type: "open-plugin-folder" })}
            >
              <FolderOpen />
              Open folder
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={reloading} onClick={reload}>
              <RotateCw className={cn(reloading && "animate-spin")} />
              Reload
            </Button>
          </div>
        }
      >
        {plugins.length ? (
          <ul className="divide-y">
            {plugins.map(({ fileName, name, description, author, version, enabled }) => (
              <li key={fileName}>
                <label className="flex cursor-pointer items-center gap-4 py-3">
                  <Switch
                    checked={enabled}
                    onCheckedChange={(on) =>
                      act({ type: "set-plugin-enabled", fileName, enabled: on })
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{name}</span>
                    <span className="block text-[13px] text-pretty text-muted-foreground">
                      {description}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-[13px] text-muted-foreground max-sm:hidden">
                    <span className="block tabular-nums">
                      {author}, v{version}
                    </span>
                    <span className="font-mono text-xs">{fileName}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNote>No plugins yet. Put a .py file in the plugin folder, then reload.</EmptyNote>
        )}
      </Panel>

      <Panel title="Output" className="min-h-56 flex-1 @min-[43rem]/main:min-h-0">
        <pre
          ref={logRef}
          tabIndex={0}
          aria-label="Plugin output"
          className="min-h-0 flex-1 overflow-y-auto rounded-md border bg-secondary px-3.5 py-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {pluginLog.length ? pluginLog.join("\n") : "Nothing printed yet."}
        </pre>
      </Panel>
    </div>
  );
});
