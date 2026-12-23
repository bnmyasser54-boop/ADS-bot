import { useState, type FormEvent } from "react";
import { ShieldPlus, Trash2 } from "lucide-react";

import { Chip, EmptyNote, IconButton, Panel } from "@/components/fields";
import { GameIcon } from "@/components/GameIcon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useBot, useBotData } from "@/hooks/use-bot";
import type { BuffGroup } from "@/lib/bridge/config";
import { plural } from "@/lib/format";

/** Pick a group, then a member, then what to cast on them. */
export function PartyBuffing() {
  const { config, characterName, update } = useBot();
  const { party, partyBuffs } = useBotData();
  const { buffGroups, hideLowerSkills } = config.party;
  const [groupName, setGroupName] = useState<string | null>(null);
  const [memberName, setMemberName] = useState<string | null>(null);
  const [newGroup, setNewGroup] = useState("");

  const group = buffGroups.find(({ name }) => name === groupName) ?? buffGroups[0];
  const members = group?.members ?? [];
  const member = members.find(({ name }) => name === memberName) ?? members[0];
  const candidates =
    party?.members.filter(
      ({ name }) => name !== characterName && !members.some((other) => other.name === name),
    ) ?? [];

  const changeMembers = (next: BuffGroup["members"]) =>
    update({
      party: {
        buffGroups: buffGroups.map((other) =>
          other === group ? { ...group, members: next } : other,
        ),
      },
    });

  function createGroup(event: FormEvent) {
    event.preventDefault();
    const name = newGroup.trim();
    if (!name || buffGroups.some((other) => other.name === name)) return;
    update({ party: { buffGroups: [...buffGroups, { name, members: [] }] } });
    setGroupName(name);
    setNewGroup("");
  }

  function toggleBuff(id: number) {
    changeMembers(
      members.map((other) =>
        other === member
          ? {
              ...member,
              buffs: member.buffs.includes(id)
                ? member.buffs.filter((buff) => buff !== id)
                : [...member.buffs, id],
            }
          : other,
      ),
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:gap-4 @min-[43rem]/main:grid-cols-3">
      <Panel title="Groups">
        <ul className="grid gap-0.5">
          {buffGroups.map((option) => (
            <li key={option.name} className="flex items-center gap-1">
              <Pick
                pressed={option === group}
                detail={plural(option.members.length, "member")}
                onClick={() => {
                  setGroupName(option.name);
                  setMemberName(null);
                }}
              >
                {option.name}
              </Pick>
              {option.name !== "Default" && (
                <IconButton
                  label={`Remove ${option.name}`}
                  icon={Trash2}
                  onClick={() =>
                    update({ party: { buffGroups: buffGroups.filter((other) => other !== option) } })
                  }
                />
              )}
            </li>
          ))}
        </ul>
        <form onSubmit={createGroup} className="mt-3 flex gap-2">
          <Input
            aria-label="New group"
            placeholder="New group"
            value={newGroup}
            onChange={(event) => setNewGroup(event.target.value)}
            className="h-8 md:text-[13px]"
          />
          <Button type="submit" variant="secondary" size="sm" disabled={!newGroup.trim()}>
            Create
          </Button>
        </form>
      </Panel>

      <Panel title="Party members">
        {members.length ? (
          <ul className="grid gap-0.5">
            {members.map((option) => (
              <li key={option.name} className="flex items-center gap-1">
                <Pick
                  pressed={option === member}
                  detail={`Lv. ${option.level}`}
                  onClick={() => setMemberName(option.name)}
                >
                  {option.name}
                </Pick>
                <IconButton
                  label={`Remove ${option.name} from ${group.name}`}
                  icon={Trash2}
                  onClick={() => changeMembers(members.filter((other) => other !== option))}
                />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNote>Nobody in this group yet.</EmptyNote>
        )}
        {candidates.length > 0 && (
          <div className="mt-3 grid gap-1.5">
            <p className="text-[13px] text-muted-foreground">Add from your party</p>
            <div className="flex flex-wrap gap-1.5">
              {candidates.map(({ name, level }) => (
                <Chip
                  key={name}
                  pressed={false}
                  onClick={() => {
                    changeMembers([...members, { name, level, buffs: [] }]);
                    setMemberName(name);
                  }}
                >
                  {name}
                </Chip>
              ))}
            </div>
          </div>
        )}
      </Panel>

      <Panel
        title={member ? `Buffs for ${member.name}` : "Member buffs"}
        note="The number is how many more members of the group can get it."
      >
        <div className="pt-1 pb-2">
          <Chip
            pressed={hideLowerSkills}
            onClick={() => update({ party: { hideLowerSkills: !hideLowerSkills } })}
          >
            Hide lower level skills
          </Chip>
        </div>
        {partyBuffs.length ? (
          <ul>
            {partyBuffs
              .filter(({ outdated }) => !(hideLowerSkills && outdated))
              .map(({ id, name, icon, limit }) => {
                const used = members.filter(({ buffs }) => buffs.includes(id)).length;
                const checked = member?.buffs.includes(id) ?? false;
                return (
                  <li key={id}>
                    <label className="-mx-2 flex h-10 cursor-pointer items-center gap-3 rounded-md px-2 transition-colors hover:bg-muted has-disabled:cursor-default has-disabled:opacity-60">
                      <Checkbox
                        checked={checked}
                        disabled={!member || (!checked && limit > 0 && used >= limit)}
                        onCheckedChange={() => toggleBuff(id)}
                      />
                      <GameIcon icon={icon} fallback={ShieldPlus} />
                      <span className="flex-1 truncate">{name}</span>
                      <span className="text-[13px] text-muted-foreground tabular-nums">
                        {limit ? limit - used : "No limit"}
                      </span>
                    </label>
                  </li>
                );
              })}
          </ul>
        ) : (
          <EmptyNote>This character has no buffs for others.</EmptyNote>
        )}
      </Panel>
    </div>
  );
}

interface PickProps {
  pressed: boolean;
  detail: string;
  onClick: () => void;
  children: string;
}

function Pick({ pressed, detail, onClick, children }: PickProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="-ml-2 flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 rounded-md px-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-accent"
    >
      <span className="truncate">{children}</span>
      <span className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
        {detail}
      </span>
    </button>
  );
}
