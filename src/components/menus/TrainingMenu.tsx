import { memo, useId, useState, type FormEvent } from "react";
import { Crosshair, Plus, Trash2 } from "lucide-react";

import {
  Columns,
  EmptyNote,
  Field,
  IconButton,
  NumberField,
  NumberSetting,
  Panel,
  PathField,
  Row,
  Stack,
  ToggleRow,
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
import { useBot, useSetting } from "@/hooks/use-bot";
import { BEHAVIORS, MONSTER_TYPES, type Behavior, type SavedArea } from "@/lib/bridge/config";
import { formatPosition } from "@/lib/format";
import { MONSTER_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const TrainingMenu = memo(function TrainingMenu() {
  return (
    <Columns>
      <Stack>
        <AreaPanel />
        <AvoidancePanel />
      </Stack>
      <Stack>
        <WalkbackPanel />
        <Panel title="Berserk">
          <ToggleRow setting="training.berserkWhenFull" label="Enter berserk mode when full" />
          <ToggleRow setting="training.berserkOnMonsterAmount" label="Being attacked by more than">
            <NumberSetting
              setting="training.minBerserkMonsterAmount"
              label="Number of monsters"
              min={2}
              max={10}
              after="monsters"
            />
          </ToggleRow>
          <ToggleRow
            setting="training.berserkAvoidance"
            label="Being attacked by a monster type that should be avoided"
          />
          <ToggleRow
            setting="training.berserkOnMonsterRarity"
            label="Attacking a specific monster type"
            hint="The types set to Berserk under Avoidance."
          />
        </Panel>
        <Panel title="Advanced">
          <ToggleRow setting="training.ignoreDimensionPillar" label="Ignore Dimension Pillar" />
          <ToggleRow
            setting="training.attackWeakerFirst"
            label="If avoided: counter attack weaker mobs first"
            hint="When an avoided monster attacks, the bot kills the weaker attackers before it goes back to that one. It won't pull new ones."
          />
          <ToggleRow
            setting="training.dontFollowMobs"
            label="Don't follow mobs outside the training area"
          />
        </Panel>
      </Stack>
    </Columns>
  );
});

/* -------------------------------------------------------------------- area */

function AreaPanel() {
  const group = useId();
  const [creating, setCreating] = useState(false);
  const { config, update, act } = useBot();
  const { areas, activeArea, walkAround } = config.training;
  const active = areas.find(({ id }) => id === activeArea);

  const change = (next: Partial<SavedArea>) =>
    update({
      training: { areas: areas.map((area) => (area === active ? { ...area, ...next } : area)) },
    });

  function remove(area: SavedArea) {
    const rest = areas.filter((other) => other !== area);
    update({
      training: { areas: rest, activeArea: area === active ? (rest[0]?.id ?? null) : activeArea },
    });
  }

  return (
    <Panel
      title="Area"
      action={
        <Button type="button" variant="secondary" size="sm" onClick={() => setCreating(true)}>
          <Plus />
          New area
        </Button>
      }
    >
      {areas.length ? (
        <ul className="grid gap-0.5">
          {areas.map((area) => (
            <li key={area.id} className="flex items-center gap-1">
              <label className="relative -ml-2 flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-2 transition-colors hover:bg-muted has-checked:bg-accent">
                <input
                  type="radio"
                  name={group}
                  checked={area === active}
                  onChange={() => update({ training: { activeArea: area.id } })}
                  className="size-4 shrink-0 cursor-pointer appearance-none rounded-full border border-input outline-none transition-[border-width] checked:border-[5px] checked:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
                <span className="truncate">{area.name}</span>
                <span className="ml-auto text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
                  {formatPosition(area)}
                </span>
              </label>
              <IconButton
                label={`Remove ${area.name}`}
                icon={Trash2}
                className="-mr-1.5"
                onClick={() => remove(area)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyNote>No areas saved. The bot can&apos;t train without one.</EmptyNote>
      )}

      {active && (
        <div className="mt-3 mb-1 grid gap-x-8 gap-y-2.5 border-t pt-3 @min-[62rem]/main:grid-cols-2">
          <AreaNumber label="X" value={active.x} limit={60000} onChange={(x) => change({ x })} />
          <AreaNumber label="Y" value={active.y} limit={60000} onChange={(y) => change({ y })} />
          <AreaNumber
            label="Region"
            value={active.region}
            min={0}
            limit={65535}
            onChange={(region) => change({ region })}
          />
          <AreaNumber
            label="Radius"
            value={active.radius}
            min={5}
            limit={100}
            onChange={(radius) => change({ radius })}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="@min-[62rem]/main:col-span-2"
            onClick={() => act({ type: "move-area" }, "Area moved to your character")}
          >
            <Crosshair />
            Use current position
          </Button>
        </div>
      )}

      <Row label="If there is no monster nearby">
        <Segmented
          size="sm"
          label="If there is no monster nearby"
          value={walkAround ? "around" : "center"}
          options={[
            { value: "around", label: "Walk around" },
            { value: "center", label: "Go back to center" },
          ]}
          onChange={(choice) => update({ training: { walkAround: choice === "around" } })}
        />
      </Row>

      <NewAreaDialog open={creating} onOpenChange={setCreating} />
    </Panel>
  );
}

interface AreaNumberProps {
  label: string;
  value: number;
  /** Coordinates go as far below zero as above it. */
  min?: number;
  limit: number;
  onChange: (value: number) => void;
}

function AreaNumber({ label, value, min, limit, onChange }: AreaNumberProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      {label}
      <NumberField
        label={label}
        value={Math.round(value)}
        min={min ?? -limit}
        max={limit}
        onChange={onChange}
        className="w-32 justify-between"
      />
    </div>
  );
}

function NewAreaDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const { act } = useBot();
  const [name, setName] = useState("My training area");
  const [radius, setRadius] = useState(50);

  async function create(event: FormEvent) {
    event.preventDefault();
    const { ok } = await act({ type: "create-area", name: name.trim(), radius }, "Area created");
    if (ok) onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Create training area</DialogTitle>
          <DialogDescription>
            Its center is where your character stands right now.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={create} className="grid gap-4">
          <Field label="Name" htmlFor={`${id}-name`}>
            <Input
              id={`${id}-name`}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Row label="Radius">
            <NumberField label="Radius" value={radius} min={5} max={100} onChange={setRadius} />
          </Row>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit">Create area</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* --------------------------------------------------------------- avoidance */

const BEHAVIOR_LABELS: Record<Behavior, string> = {
  none: "Default",
  avoid: "Avoid",
  prefer: "Prefer",
  berserk: "Berserk",
};
const BEHAVIOR_TONES: Record<Behavior, string> = {
  none: "peer-checked:border-muted-foreground",
  avoid: "peer-checked:border-destructive-text",
  prefer: "peer-checked:border-primary",
  berserk: "peer-checked:border-sand",
};

/** One row per monster type, one column per behavior. */
function AvoidancePanel() {
  const group = useId();
  const { config, update } = useBot();
  const { behavior } = config.training;

  return (
    <Panel title="Avoidance" note="Default means no custom behavior.">
      <table className="w-full table-fixed text-left">
        <thead>
          <tr className="text-xs text-muted-foreground *:pb-1 *:font-normal">
            <th scope="col" className="w-[34%]">
              Monster type
            </th>
            {BEHAVIORS.map((option) => (
              <th key={option} scope="col" className="text-center">
                {BEHAVIOR_LABELS[option]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MONSTER_TYPES.map((type) => (
            <tr key={type}>
              <th scope="row" className="truncate font-normal">
                {MONSTER_LABELS[type]}
              </th>
              {BEHAVIORS.map((option) => (
                <td key={option}>
                  <label className="relative grid h-8 cursor-pointer place-items-center rounded-md transition-colors hover:bg-accent">
                    <input
                      type="radio"
                      name={`${group}-${type}`}
                      aria-label={`${MONSTER_LABELS[type]}: ${BEHAVIOR_LABELS[option]}`}
                      checked={behavior[type] === option}
                      onChange={() =>
                        update({ training: { behavior: { ...behavior, [type]: option } } })
                      }
                      className="peer absolute inset-0 cursor-pointer opacity-0"
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-4 rounded-full border border-input transition-[border-width] peer-checked:border-[5px] peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
                        BEHAVIOR_TONES[option],
                      )}
                    />
                  </label>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

/* --------------------------------------------------------- back to training */

function WalkbackPanel() {
  const id = useId();
  const { act } = useBot();
  const [path, setPath] = useSetting<string>("training.walkbackFile");
  const [updating, setUpdating] = useState(false);

  async function updateNavLink() {
    setUpdating(true);
    await act({ type: "update-navlink" }, "NavLink data updated");
    setUpdating(false);
  }

  return (
    <Panel
      title="Back to training"
      action={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-mr-2"
          disabled={updating}
          onClick={updateNavLink}
        >
          {updating ? "Updating…" : "Update NavLink"}
        </Button>
      }
    >
      <Field label="Walk script" htmlFor={id}>
        <PathField
          id={id}
          label="Walk script"
          target="walkscript"
          placeholder="None, the bot finds its own way"
          value={path}
          onChange={setPath}
        />
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => act({ type: "record-walkscript" }, "Script recorder opened in the bot")}
          >
            Record
          </Button>
          {path && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setPath("")}>
              Remove
            </Button>
          )}
        </div>
      </Field>
      <ToggleRow setting="training.useMount" label="Use mount if available" />
      <ToggleRow
        setting="training.castBuffs"
        label="Cast buffs"
        hint="The buffing skills from the Skills menu."
      />
      <ToggleRow setting="training.useSpeedDrug" label="Use speed drug" />
      <ToggleRow
        setting="training.useReverseScroll"
        label="Use Reverse"
        hint="Goes back to the last death point."
      />
    </Panel>
  );
}
