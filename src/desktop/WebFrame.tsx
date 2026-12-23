import { useState, type ReactNode } from "react";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";

const FILE_NAME = "OasisBot-Hub.exe";

// Only the web build carries the program. The desktop build drops this branch,
// otherwise every rebuild would pack the previous .exe into the next one.
const programs: Record<string, () => Promise<string>> =
  import.meta.env.MODE === "desktop"
    ? {}
    : import.meta.glob<string>("../../release/OasisBot-Hub.exe", {
        query: "?url",
        import: "default",
      });

/** Missing until the desktop build has run once. */
const loadProgram: (() => Promise<string>) | undefined = Object.values(programs)[0];

/** The hub in a browser, with the Windows program on offer above it. */
export function WebFrame({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");

  async function save() {
    if (!loadProgram) return;
    setState("saving");
    try {
      const response = await fetch(await loadProgram());
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = FILE_NAME;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState("idle");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="flex h-full flex-col">
      {loadProgram && (
        <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b px-3 lg:px-4">
          <span role="status" className="truncate text-muted-foreground">
            {state === "failed" ? "The download didn't start. Try again." : "OasisBot Hub for Windows"}
          </span>
          <Button size="sm" onClick={() => void save()} disabled={state === "saving"}>
            <Download />
            Download .exe
          </Button>
        </div>
      )}
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}
