import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Ellipsis,
  Flame,
  GripVertical,
  HeartPulse,
  Plus,
  ShieldPlus,
  Swords,
  Wind,
  X,
  type LucideIcon,
} from "lucide-react";
import { Reorder, useDragControls } from "motion/react";

import {
  Chip,
  EmptyNote,
  IconButton,
  NumberSetting,
  Panel,
  Row,
  SelectSetting,
  Stack,
  ToggleRow,
} from "@/components/fields";
import { GameIcon } from "@/components/GameIcon";
import { Segmented } from "@/components/Segmented";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBot, useBotData, useSkillOptions } from "@/hooks/use-bot";
import { MONSTER_TYPES, type MonsterType } from "@/lib/bridge/config";
import type { BotData, Skill } from "@/lib/bridge/data";
import { MONSTER_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const SkillsMenu = memo(function SkillsMenu() {
  /** Whose attack list is open. New attacks go there too. */
  const [type, setType] = useState<MonsterType>("general");
  const [tab, setTab] = useState<"general" | "advanced">("general");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:gap-4 @min-[43rem]/main:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <Library type={type} />
      <Stack>
        <Segmented
          label="Setup"
          value={tab}
          options={[
            { value: "general", label: "General setup" },
            { value: "advanced", label: "Advanced setup" },
          ]}
          onChange={setTab}
          className="w-full"
        />
        {tab === "general" ? (
          <>
            <AttackPanel type={type} onTypeChange={setType} />
            <BuffPanel />
          </>
        ) : (
          <AdvancedSetup />
        )}
      </Stack>
    </div>
  );
});

/* ----------------------------------------------------------------- library */

const KIND_ICONS: Record<Skill["kind"], LucideIcon> = {
  attack: Swords,
  buff: ShieldPlus,
  imbue: Flame,
  resurrection: HeartPulse,
  teleport: Wind,
};

const isAttack = ({ kind }: Skill) => kind === "attack" || kind === "imbue";

function Library({ type }: { type: MonsterType }) {
  const [tab, setTab] = useState<"skills" | "buffs">("skills");
  const { skills, masteries, activeBuffs, party } = useBotData();

  return (
    <Panel
      title={tab === "skills" ? "Player skills" : "Active buffs"}
      action={
        <Segmented
          size="sm"
          label="List"
          value={tab}
          options={[
            { value: "skills", label: "Skills" },
            { value: "buffs", label: "Active buffs" },
          ]}
          onChange={setTab}
        />
      }
    >
      {tab === "skills" ? (
        <SkillList skills={skills} masteries={masteries} party={party} type={type} />
      ) : (
        <ActiveBuffs active={activeBuffs} />
      )}
    </Panel>
  );
}

const ActiveBuffs = memo(function ActiveBuffs({ active }: { active: BotData["activeBuffs"] }) {
  if (!active.length) return <EmptyNote className="mt-1">No buffs are active.</EmptyNote>;
  return (
    <ul>
      {active.map(({ id, name, icon }) => (
        <li key={id} className="flex min-h-10 items-center gap-3">
          <GameIcon icon={icon} fallback={ShieldPlus} />
          <span className="min-w-0 truncate">{name}</span>
        </li>
      ))}
    </ul>
  );
});

/** Every skill the character knows, by mastery. */
const SkillList = memo(function SkillList({
  skills,
  masteries,
  party,
  type,
}: Pick<BotData, "skills" | "masteries" | "party"> & { type: MonsterType }) {
  const { config, characterName, update, act } = useBot();
  const { showAttacks, showBuffs, hideLowerLevelSkills, attackSkills, buffSkills } = config.skills;
  const { imbueSkillId, teleportSkillId, resurrectionSkillId } = config.skills;

  const groups = useMemo(() => {
    const shown = skills.filter(
      (skill) =>
        (isAttack(skill) ? showAttacks : showBuffs) && !(hideLowerLevelSkills && skill.outdated),
    );
    const levels = new Map<string, number | null>(masteries.map(({ name, level }) => [name, level]));
    // Skills from items don't belong to a mastery, so they make their own group.
    for (const { mastery } of shown) if (!levels.has(mastery)) levels.set(mastery, null);
    return [...levels]
      .map(([name, level]) => ({
        name,
        level,
        skills: shown.filter((skill) => skill.mastery === name),
      }))
      .filter((group) => group.skills.length);
  }, [skills, masteries, showAttacks, showBuffs, hideLowerLevelSkills]);

  const addAttack = (id: number) =>
    update({ skills: { attackSkills: { ...attackSkills, [type]: [...attackSkills[type], id] } } });
  const addBuff = (id: number) => update({ skills: { buffSkills: [...buffSkills, id] } });

  /** What the plus button does. It depends on what the skill is for. */
  function assignment({ id, name, kind }: Skill) {
    switch (kind) {
      case "attack":
        return {
          done: attackSkills[type].includes(id),
          label: `Add ${name} to ${MONSTER_LABELS[type]} attacks`,
          assign: () => addAttack(id),
        };
      case "imbue":
        return {
          done: imbueSkillId === id,
          label: `Use ${name} as imbue`,
          assign: () => update({ skills: { imbueSkillId: id } }),
        };
      case "teleport":
        return {
          done: teleportSkillId === id,
          label: `Use ${name} as teleport skill`,
          assign: () => update({ skills: { teleportSkillId: id, useTeleportSkill: true } }),
        };
      case "resurrection":
        return {
          done: resurrectionSkillId === id,
          label: `Use ${name} to resurrect`,
          assign: () => update({ skills: { resurrectionSkillId: id } }),
        };
      default:
        return {
          done: buffSkills.includes(id),
          label: `Add ${name} to buffs`,
          assign: () => addBuff(id),
        };
    }
  }

  const others = party?.members.filter(({ name }) => name !== characterName) ?? [];

  return (
    <>
      <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5 pt-1 pb-2">
        <Chip
          pressed={showAttacks}
          onClick={() => update({ skills: { showAttacks: !showAttacks } })}
        >
          Attacks
        </Chip>
        <Chip pressed={showBuffs} onClick={() => update({ skills: { showBuffs: !showBuffs } })}>
          Buffs
        </Chip>
        <Chip
          pressed={hideLowerLevelSkills}
          onClick={() => update({ skills: { hideLowerLevelSkills: !hideLowerLevelSkills } })}
        >
          Hide lower level skills
        </Chip>
      </div>

      {!groups.length && <EmptyNote>Nothing matches these filters.</EmptyNote>}
      {groups.map((group) => (
        <section key={group.name}>
          <h3 className="flex justify-between pt-3 pb-1 text-[13px] text-muted-foreground">
            {group.name || "Other"}
            {group.level !== null && <span className="tabular-nums">Mastery {group.level}</span>}
          </h3>
          <ul>
            {group.skills.map((skill) => {
              const { done, label, assign } = assignment(skill);
              return (
                <li
                  key={skill.id}
                  className="-mx-2 flex min-h-10 items-center gap-1 rounded-md pr-1 pl-2 transition-colors hover:bg-muted"
                >
                  <GameIcon
                    icon={skill.icon}
                    fallback={KIND_ICONS[skill.kind]}
                    className={cn("mr-2", skill.outdated && "opacity-55")}
                  />
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate",
                      skill.outdated && "text-muted-foreground",
                    )}
                  >
                    {skill.name}
                  </span>
                  <span className="mr-1 text-[13px] text-muted-foreground tabular-nums">
                    Lv. {skill.level}
                  </span>
                  {done ? (
                    <span className="grid size-7 place-items-center text-primary">
                      <Check aria-label="In your setup" role="img" className="size-3.5" />
                    </span>
                  ) : (
                    <IconButton label={label} icon={Plus} onClick={assign} />
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton label={`More for ${skill.name}`} icon={Ellipsis} />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        disabled={attackSkills[type].includes(skill.id)}
                        onSelect={() => addAttack(skill.id)}
                      >
                        Add to attacks
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={buffSkills.includes(skill.id)}
                        onSelect={() => addBuff(skill.id)}
                      >
                        Add to buffs
                      </DropdownMenuItem>
                      {!isAttack(skill) && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onSelect={() => act({ type: "cast-skill", skill: skill.id }, `Used ${skill.name}`)}
                          >
                            Use
                          </DropdownMenuItem>
                        </>
                      )}
                      {!isAttack(skill) && others.length > 0 && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                            Use on party member
                          </DropdownMenuLabel>
                          {others.map(({ name }) => (
                            <DropdownMenuItem
                              key={name}
                              onSelect={() =>
                                act(
                                  { type: "cast-skill", skill: skill.id, target: name },
                                  `Used ${skill.name} on ${name}`,
                                )
                              }
                            >
                              {name}
                            </DropdownMenuItem>
                          ))}
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
});

/* ------------------------------------------------------------ general setup */

function AttackPanel({
  type,
  onTypeChange,
}: {
  type: MonsterType;
  onTypeChange: (type: MonsterType) => void;
}) {
  const { config, update } = useBot();
  const { attackSkills } = config.skills;

  return (
    <Panel title="Attacking skills">
      <div role="group" aria-label="Monster type" className="flex flex-wrap gap-1.5 pt-1 pb-3">
        {MONSTER_TYPES.map((option) => (
          <Chip
            key={option}
            pressed={option === type}
            count={attackSkills[option].length || undefined}
            onClick={() => onTypeChange(option)}
          >
            {option === "general" ? "General (default)" : MONSTER_LABELS[option]}
          </Chip>
        ))}
      </div>
      <SkillOrder
        ids={attackSkills[type]}
        empty={
          type === "general"
            ? "No attacks yet. Add some from the list of skills."
            : "Empty, so the General attacks are used for these."
        }
        onChange={(ids) => update({ skills: { attackSkills: { ...attackSkills, [type]: ids } } })}
      />
      <div className="mt-2">
        <ToggleRow setting="skills.doNotAttack" label="No attack" />
        <ToggleRow setting="skills.useSkillsInOrder" label="Use in order" />
      </div>
    </Panel>
  );
}

function BuffPanel() {
  const { config, update } = useBot();
  const imbues = useSkillOptions("imbue");

  return (
    <Panel title="Buffing skills">
      <SkillOrder
        ids={config.skills.buffSkills}
        empty="No buffs yet. Add some from the list of skills."
        onChange={(ids) => update({ skills: { buffSkills: ids } })}
      />
      <div className="mt-2">
        <Row label="Imbue">
          <SelectSetting setting="skills.imbueSkillId" label="Imbue" options={imbues} />
        </Row>
      </div>
    </Panel>
  );
}

interface SkillOrderProps {
  ids: number[];
  empty: string;
  onChange: (ids: number[]) => void;
}

/** Drag to reorder, or use the arrows. */
function SkillOrder({ ids, empty, onChange }: SkillOrderProps) {
  const { skills } = useBotData();
  const [order, setOrder] = useState(ids);
  const latest = useRef(ids);

  useEffect(() => {
    latest.current = ids;
    setOrder(ids);
  }, [ids]);

  function move(id: number, by: number) {
    const from = order.indexOf(id);
    const next = order.filter((other) => other !== id);
    next.splice(from + by, 0, id);
    onChange(next);
  }

  if (!ids.length) return <EmptyNote>{empty}</EmptyNote>;

  return (
    <Reorder.Group
      as="ol"
      axis="y"
      values={order}
      onReorder={(next) => {
        latest.current = next;
        setOrder(next);
      }}
      className="grid gap-1.5"
    >
      {order.map((id, index) => (
        <OrderedSkill
          key={id}
          id={id}
          skill={skills.find((skill) => skill.id === id)}
          position={index}
          last={index === order.length - 1}
          onMove={(by) => move(id, by)}
          onRemove={() => onChange(order.filter((other) => other !== id))}
          onDrop={() => {
            if (latest.current.join() !== ids.join()) onChange(latest.current);
          }}
        />
      ))}
    </Reorder.Group>
  );
}

interface OrderedSkillProps {
  id: number;
  skill?: Skill;
  position: number;
  last: boolean;
  onMove: (by: number) => void;
  onRemove: () => void;
  onDrop: () => void;
}

function OrderedSkill({ id, skill, position, last, onMove, onRemove, onDrop }: OrderedSkillProps) {
  const controls = useDragControls();
  const name = skill?.name ?? `Skill ${id}`;

  return (
    <Reorder.Item
      value={id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      whileDrag={{ scale: 1.015, zIndex: 1 }}
      className="relative flex h-10 items-center gap-2 rounded-md border bg-popover pr-1"
    >
      <span
        aria-hidden="true"
        onPointerDown={(event) => controls.start(event)}
        className="grid h-full w-7 cursor-grab touch-none place-items-center text-muted-foreground active:cursor-grabbing"
      >
        <GripVertical className="size-4" />
      </span>
      <span className="w-4 text-[13px] text-muted-foreground tabular-nums">{position + 1}</span>
      <GameIcon icon={skill?.icon} fallback={KIND_ICONS[skill?.kind ?? "attack"]} className="mr-1" />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {skill && (
        <span className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
          Lv. {skill.level}
        </span>
      )}
      <span className="flex">
        <IconButton
          label={`Move ${name} up`}
          icon={ChevronUp}
          disabled={position === 0}
          onClick={() => onMove(-1)}
        />
        <IconButton
          label={`Move ${name} down`}
          icon={ChevronDown}
          disabled={last}
          onClick={() => onMove(1)}
        />
        <IconButton label={`Remove ${name}`} icon={X} onClick={onRemove} />
      </span>
    </Reorder.Item>
  );
}

/* ----------------------------------------------------------- advanced setup */

function AdvancedSetup() {
  const { masteries } = useBotData();
  const resurrections = useSkillOptions("resurrection");
  const teleports = useSkillOptions("teleport");
  const masteryOptions = useMemo(
    () => masteries.map(({ code, name }) => ({ value: code, label: name })),
    [masteries],
  );

  return (
    <>
      <Panel title="Attacks">
        <ToggleRow
          setting="skills.useDefaultAttack"
          label="Use normal attack if no skill is available"
        />
        <ToggleRow setting="skills.useTeleportSkill" label="Use teleport skill">
          <SelectSetting
            setting="skills.teleportSkillId"
            label="Teleport skill"
            options={teleports}
          />
        </ToggleRow>
        <ToggleRow
          setting="skills.warlockMode"
          label="Change target after 2 DoTs"
          hint="The bot's documentation says this one doesn't work properly yet."
        />
      </Panel>
      <Panel title="Buffs">
        <ToggleRow setting="skills.castBuffsInTowns" label="Cast buffs in towns" />
        <ToggleRow setting="skills.castBuffsDuringWalkBack" label="Cast buffs while walk-back" />
        <ToggleRow
          setting="skills.castBuffsBetweenAttacks"
          label="Cast buffs between attack skills"
        />
      </Panel>
      <Panel title="Automated resurrection">
        <Row label="Resurrection skill">
          <SelectSetting
            setting="skills.resurrectionSkillId"
            label="Resurrection skill"
            options={resurrections}
          />
        </Row>
        <ToggleRow setting="skills.acceptResurrection" label="Auto accept resurrection" />
        <ToggleRow setting="skills.resurrectPartyMembers" label="Auto resurrect party members" />
        <Row label="Don't resurrect the same character again within">
          <NumberSetting
            setting="skills.resDelaySeconds"
            label="Seconds between resurrections"
            min={1}
            max={300}
            after="sec"
          />
        </Row>
        <Row label="Resurrection radius">
          <NumberSetting setting="skills.resRadius" label="Resurrection radius" min={1} max={100} />
        </Row>
      </Panel>
      <Panel title="Mastery update">
        <ToggleRow setting="skills.autoLearnMastery" label="Mastery">
          <SelectSetting
            setting="skills.selectedMastery"
            label="Mastery to increase"
            options={masteryOptions}
            className="w-32"
          />
          <NumberSetting setting="skills.masteryGap" label="Gap" min={0} max={9} before="Gap" />
        </ToggleRow>
        <ToggleRow
          setting="skills.learnMasteryWhenBotStopped"
          label="Increase even if bot is stopped"
        />
      </Panel>
    </>
  );
}
