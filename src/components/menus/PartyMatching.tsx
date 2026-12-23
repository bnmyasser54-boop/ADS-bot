import { useId, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import {
  ConfirmButton,
  EmptyNote,
  Field,
  IconButton,
  NumberField,
  Panel,
  Row,
  SelectField,
  Table,
  Td,
  TextSetting,
  Th,
  ToggleRow,
  type Option,
} from "@/components/fields";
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
import { Switch } from "@/components/ui/switch";
import { useBot, useBotData } from "@/hooks/use-bot";
import { PARTY_PURPOSES, type PartyPurpose } from "@/lib/bridge/config";
import type { PartyFilter } from "@/lib/bridge/data";
import { PURPOSE_LABELS } from "@/lib/labels";

const PURPOSES: Option<PartyPurpose | "All">[] = [
  { value: "All", label: "All" },
  ...PARTY_PURPOSES.map((value) => ({ value, label: PURPOSE_LABELS[value] })),
];

export function PartyMatching() {
  const { act } = useBot();
  const { partyMatching, party } = useBotData();
  const { entries, own, page, pages } = partyMatching;
  const [filter, setFilter] = useState<PartyFilter>({
    name: "",
    purpose: "All",
    levelFrom: 1,
    levelTo: 140,
    page: 1,
  });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [forming, setForming] = useState(false);
  const [whisper, setWhisper] = useState<string | null>(null);

  const selected = entries.find(({ id }) => id === selectedId && id !== own?.id);
  const change = (next: Partial<PartyFilter>) => setFilter({ ...filter, page: 1, ...next });

  function search(event?: FormEvent) {
    event?.preventDefault();
    void act({ type: "search-parties", filter });
  }

  function turnPage(to: number) {
    const next = { ...filter, page: to };
    setFilter(next);
    void act({ type: "search-parties", filter: next });
  }

  async function sendWhisper(event: FormEvent) {
    event.preventDefault();
    if (!selected || !whisper?.trim()) return;
    const { ok } = await act(
      { type: "send-chat", channel: "private", to: selected.leader, text: whisper.trim() },
      `Whispered to ${selected.leader}`,
    );
    if (ok) setWhisper(null);
  }

  return (
    <>
      <Panel
        title="Party matching"
        action={
          <div className="flex flex-wrap gap-2">
            {own ? (
              <>
                <ConfirmButton
                  question="Really delete?"
                  onConfirm={() => act({ type: "delete-party-entry" }, "Entry deleted")}
                >
                  Delete entry
                </ConfirmButton>
                <Button type="button" size="sm" onClick={() => setForming(true)}>
                  Change entry
                </Button>
              </>
            ) : (
              <Button type="button" size="sm" onClick={() => setForming(true)}>
                Form party
              </Button>
            )}
          </div>
        }
      >
        <form onSubmit={search} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-2">
          <Input
            type="search"
            aria-label="Leader's name"
            placeholder="Name"
            value={filter.name}
            onChange={(event) => change({ name: event.target.value })}
            className="h-8 w-40 md:text-[13px]"
          />
          <SelectField
            label="Purpose"
            value={filter.purpose}
            options={PURPOSES}
            onChange={(purpose) => change({ purpose })}
            className="w-32"
          />
          <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
            Level
            <NumberField
              label="Lowest level"
              value={filter.levelFrom}
              min={1}
              max={140}
              onChange={(levelFrom) => change({ levelFrom })}
            />
            to
            <NumberField
              label="Highest level"
              value={filter.levelTo}
              min={1}
              max={140}
              onChange={(levelTo) => change({ levelTo })}
            />
          </span>
          <span className="flex gap-2">
            <Button type="submit" variant="secondary" size="sm">
              Search
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => search()}>
              Refresh
            </Button>
          </span>
        </form>

        {entries.length ? (
          <Table className="mt-1">
            <thead>
              <tr>
                <Th>No.</Th>
                <Th>Race</Th>
                <Th>Name</Th>
                <Th>Title</Th>
                <Th>Purpose</Th>
                <Th>Members</Th>
                <Th>Range</Th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const mine = entry.id === own?.id;
                return (
                  <tr
                    key={entry.id}
                    data-selected={entry.id === selected?.id || undefined}
                    className="group relative"
                  >
                    <Td className="text-muted-foreground tabular-nums">{entry.id}</Td>
                    <Td>{entry.race}</Td>
                    <Td className="font-medium whitespace-nowrap">
                      {mine ? (
                        `${entry.leader} (you)`
                      ) : (
                        <button
                          type="button"
                          aria-pressed={entry.id === selected?.id}
                          onClick={() => {
                            setSelectedId(entry.id);
                            setWhisper(null);
                          }}
                          className="cursor-pointer rounded-sm outline-none after:absolute after:inset-0 focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        >
                          {entry.leader}
                        </button>
                      )}
                    </Td>
                    <Td className="min-w-44">{entry.title}</Td>
                    <Td className="whitespace-nowrap">{PURPOSE_LABELS[entry.purpose]}</Td>
                    <Td className="tabular-nums">
                      {entry.members}/{entry.maxMembers}
                    </Td>
                    <Td className="whitespace-nowrap tabular-nums">
                      {entry.minLevel}–{entry.maxLevel}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : (
          <EmptyNote>No parties match this search.</EmptyNote>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
          <Button
            type="button"
            size="sm"
            disabled={!selected}
            onClick={() => selected && act({ type: "join-party", id: selected.id }, "Joined the party")}
          >
            Join party
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!selected}
            onClick={() => setWhisper(whisper === null ? "" : null)}
          >
            Whisper
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={party !== null}
            onClick={() => act({ type: "auto-match-party" }, "Looking for a party")}
          >
            Auto match
          </Button>
          <span className="ml-auto flex items-center gap-1 text-[13px] text-muted-foreground tabular-nums">
            <IconButton
              label="Previous page"
              icon={ChevronLeft}
              disabled={page <= 1}
              onClick={() => turnPage(page - 1)}
            />
            {page} / {pages}
            <IconButton
              label="Next page"
              icon={ChevronRight}
              disabled={page >= pages}
              onClick={() => turnPage(page + 1)}
            />
          </span>
        </div>
        {selected && whisper !== null && (
          <form onSubmit={sendWhisper} className="mt-2.5 flex gap-2">
            <Input
              autoFocus
              aria-label={`Message to ${selected.leader}`}
              placeholder={`Message to ${selected.leader}`}
              value={whisper}
              onChange={(event) => setWhisper(event.target.value)}
              className="h-8 md:text-[13px]"
            />
            <Button type="submit" size="sm" disabled={!whisper.trim()}>
              Send
            </Button>
          </form>
        )}
      </Panel>

      <Panel title="Auto join">
        <ToggleRow setting="party.autoJoinByName" label="Auto join by name">
          <TextSetting
            setting="party.autoJoinTargetName"
            aria-label="Name to join"
            placeholder="Leader's name"
            className="w-52"
          />
        </ToggleRow>
        <ToggleRow setting="party.autoJoinByTitle" label="Auto join by title">
          <TextSetting
            setting="party.autoJoinTargetTitle"
            aria-label="Title to join"
            placeholder="Part of the title"
            className="w-52"
          />
        </ToggleRow>
      </Panel>

      <FormPartyDialog open={forming} onOpenChange={setForming} />
    </>
  );
}

interface FormPartyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function FormPartyDialog({ open, onOpenChange }: FormPartyDialogProps) {
  const { own } = useBotData().partyMatching;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{own ? "Change entry" : "Form party"}</DialogTitle>
          <DialogDescription>Lists your party where other players can find it.</DialogDescription>
        </DialogHeader>
        {/* Mounts fresh on every open, so the draft starts from what's saved. */}
        <FormPartyForm onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function FormPartyForm({ onDone }: { onDone: () => void }) {
  const id = useId();
  const { config, update, act } = useBot();
  const { matching, expAutoShare, itemAutoShare } = config.party;
  const [draft, setDraft] = useState(matching);
  const change = (next: Partial<typeof draft>) => setDraft({ ...draft, ...next });
  const share = (on: boolean) => (on ? "auto share" : "free for all");

  async function submit(event: FormEvent) {
    event.preventDefault();
    await update({ party: { matching: draft } });
    const { ok } = await act({ type: "form-party" }, "Your party is listed");
    if (ok) onDone();
  }

  return (
    <form onSubmit={submit} className="grid gap-2">
      <Field label="Title" htmlFor={`${id}-title`}>
        <Input
          id={`${id}-title`}
          required
          value={draft.title}
          onChange={(event) => change({ title: event.target.value })}
        />
      </Field>
      <Field label="Party objective">
        <Segmented
          size="sm"
          label="Party objective"
          value={draft.purpose}
          options={PARTY_PURPOSES.map((value) => ({ value, label: PURPOSE_LABELS[value] }))}
          onChange={(purpose) => change({ purpose })}
          className="w-full"
        />
      </Field>
      <Row label="Level restriction">
        <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <NumberField
            label="Lowest level"
            value={draft.levelFrom}
            min={1}
            max={255}
            onChange={(levelFrom) => change({ levelFrom })}
          />
          to
          <NumberField
            label="Highest level"
            value={draft.levelTo}
            min={1}
            max={255}
            onChange={(levelTo) => change({ levelTo })}
          />
        </span>
      </Row>
      <Row label="Auto reform" htmlFor={`${id}-reform`}>
        <Switch
          id={`${id}-reform`}
          checked={draft.autoReform}
          onCheckedChange={(autoReform) => change({ autoReform })}
        />
      </Row>
      <Row label="Auto accept" htmlFor={`${id}-accept`}>
        <Switch
          id={`${id}-accept`}
          checked={draft.autoAccept}
          onCheckedChange={(autoAccept) => change({ autoAccept })}
        />
      </Row>
      <p className="text-[13px] text-muted-foreground">
        EXP {share(expAutoShare)}, items {share(itemAutoShare)}. Change these under Auto party.
      </p>
      <DialogFooter className="pt-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit">List party</Button>
      </DialogFooter>
    </form>
  );
}
