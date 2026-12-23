import { memo } from "react";
import { Droplet, Flame, FlaskRound, type LucideIcon } from "lucide-react";

import {
  Columns,
  NumberSetting,
  Panel,
  SelectSetting,
  Stack,
  ToggleRow,
} from "@/components/fields";
import { Button } from "@/components/ui/button";
import { useBot, useBotData, useSkillOptions } from "@/hooks/use-bot";
import type { SettingPath } from "@/lib/bridge/config";
import { formatNumber, plural } from "@/lib/format";
import { cn } from "@/lib/utils";

export const ProtectionMenu = memo(function ProtectionMenu() {
  return (
    <Stack>
      <Columns>
        <Stack>
          <RecoveryPanel />
          <BadStatusPanel />
          <PetPanel />
        </Stack>
        <Stack>
          <TownPanel />
          <StatPanel />
        </Stack>
      </Columns>
      <p className="px-1 text-[13px] text-muted-foreground">
        * Also works while the bot is stopped.
      </p>
    </Stack>
  );
});

/* ---------------------------------------------------------------- recovery */

const ICONS = { potion: FlaskRound, vigor: Droplet, skill: Flame };

function RecoveryPanel() {
  const { protection } = useBot().config;
  const skills = useSkillOptions("buff", "heal");

  return (
    <Panel title="Health / Mana recovery">
      <div className="mb-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <Thresholds
          pool="hp"
          marks={[
            { icon: ICONS.potion, at: protection.minHpPotionPercent, on: protection.useHpPotions },
            { icon: ICONS.vigor, at: protection.minPlayerHpVigorPercent, on: protection.useVigorHp },
            { icon: ICONS.skill, at: protection.minSkillHpPercent, on: protection.useSkillHp },
          ]}
        />
        <Thresholds
          pool="mp"
          marks={[
            { icon: ICONS.potion, at: protection.minMpPotionPercent, on: protection.useMpPotions },
            { icon: ICONS.vigor, at: protection.minPlayerMpVigorPercent, on: protection.useVigorMp },
            { icon: ICONS.skill, at: protection.minSkillMpPercent, on: protection.useSkillMp },
          ]}
        />
      </div>

      <LimitRow
        icon={ICONS.potion}
        setting="protection.useHpPotions"
        limit="protection.minHpPotionPercent"
        label="Use HP potions if HP"
        always
      />
      <LimitRow
        icon={ICONS.potion}
        setting="protection.useMpPotions"
        limit="protection.minMpPotionPercent"
        label="Use MP potions if MP"
        always
      />
      <LimitRow
        icon={ICONS.vigor}
        setting="protection.useVigorHp"
        limit="protection.minPlayerHpVigorPercent"
        label="Use Vigor potions if HP"
      />
      <LimitRow
        icon={ICONS.vigor}
        setting="protection.useVigorMp"
        limit="protection.minPlayerMpVigorPercent"
        label="Use Vigor potions if MP"
      />
      <LimitRow
        icon={ICONS.skill}
        setting="protection.useSkillHp"
        limit="protection.minSkillHpPercent"
        label="Use skill if HP"
      />
      <SkillPick
        setting="protection.hpSkillId"
        label="Skill for HP"
        options={skills}
        on={protection.useSkillHp}
      />
      <LimitRow
        icon={ICONS.skill}
        setting="protection.useSkillMp"
        limit="protection.minSkillMpPercent"
        label="Use skill if MP"
      />
      <SkillPick
        setting="protection.mpSkillId"
        label="Skill for MP"
        options={skills}
        on={protection.useSkillMp}
      />
    </Panel>
  );
}

interface LimitRowProps {
  icon?: LucideIcon;
  setting: SettingPath<boolean>;
  limit: SettingPath<number>;
  label: string;
  always?: boolean;
}

/** "Use this if that is below so many percent." */
function LimitRow({ icon: Icon, setting, limit, label, always }: LimitRowProps) {
  return (
    <ToggleRow
      setting={setting}
      always={always}
      label={
        Icon ? (
          <>
            <Icon aria-hidden="true" className="mr-2 inline size-3.5 text-muted-foreground" />
            {label}
          </>
        ) : (
          label
        )
      }
    >
      <NumberSetting
        setting={limit}
        label={`${label} is below, in percent`}
        min={1}
        max={100}
        before="<"
        after="%"
      />
    </ToggleRow>
  );
}

function SkillPick({
  setting,
  label,
  options,
  on,
}: {
  setting: SettingPath<number>;
  label: string;
  options: { value: number; label: string }[];
  on: boolean;
}) {
  return (
    <div className={cn("pb-1.5 pl-[22px] transition-opacity", !on && "opacity-50")}>
      <SelectSetting setting={setting} label={label} options={options} className="w-full" />
    </div>
  );
}

interface Mark {
  icon: LucideIcon;
  at: number;
  on: boolean;
}

/** The live bar with a mark wherever something will kick in. */
function Thresholds({ pool, marks }: { pool: "hp" | "mp"; marks: Mark[] }) {
  const { vitals } = useBotData();
  const value = vitals?.[pool] ?? 0;
  const max = (pool === "hp" ? vitals?.maxHp : vitals?.maxMp) ?? 0;
  const percent = max ? (value / max) * 100 : 0;
  const active = marks.filter(({ on }) => on);

  return (
    <div aria-hidden="true">
      <div className="flex justify-between text-[13px]">
        <span className="text-muted-foreground">{pool.toUpperCase()}</span>
        <span className="font-medium tabular-nums">{max ? `${Math.round(percent)}%` : "–"}</span>
      </div>
      <div className="relative mt-1.5 mb-6 h-2.5 rounded-full bg-accent">
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${percent}%`, backgroundColor: `var(--${pool})` }}
        />
        {active.map(({ icon: Icon, at }, index) => {
          // Marks at about the same spot stand next to each other.
          const crowd = active.slice(0, index).filter((other) => Math.abs(other.at - at) < 5);
          return (
            <span
              key={index}
              className="absolute top-0 transition-[left] duration-300"
              style={{ left: `${at}%` }}
            >
              <span className="absolute -top-1 h-[18px] w-0.5 -translate-x-1/2 rounded-full bg-foreground" />
              <Icon
                className="absolute top-4 size-3.5 -translate-x-1/2"
                style={{ marginLeft: crowd.length * 17 }}
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}

function BadStatusPanel() {
  const skills = useSkillOptions("buff", "heal");
  return (
    <Panel title="Bad status">
      <ToggleRow setting="protection.useUniversalPills" label="Use Universal Pills" always />
      <ToggleRow setting="protection.useBadStatusSkill" label="Use skill">
        <SelectSetting
          setting="protection.badStatusSkillId"
          label="Skill for bad status"
          options={skills}
        />
      </ToggleRow>
    </Panel>
  );
}

function PetPanel() {
  return (
    <Panel title="Recovery - Pet">
      <LimitRow
        setting="protection.usePetHp"
        limit="protection.minPetHpPercent"
        label="Use HP potions if HP"
        always
      />
      <LimitRow
        setting="protection.usePetHgp"
        limit="protection.minPetHgpPercent"
        label="Use HGP / satiety potions if hunger"
        always
      />
      <ToggleRow
        setting="protection.useAbnormalStatePotion"
        label="Use abnormal state recovery potions"
        always
      />
      <ToggleRow setting="protection.autoReviveAttackPet" label="Revive growth / fellow pet" />
      <ToggleRow setting="protection.autoSummonAttackPet" label="Auto summon growth & fellow pet" />
    </Panel>
  );
}

/* ------------------------------------------------------------ back to town */

function TownPanel() {
  return (
    <Panel title="Back to town">
      <ToggleRow setting="protection.checkDead" label="Dead with delay of">
        <NumberSetting
          setting="protection.deadTimeoutSeconds"
          label="Delay after death in seconds"
          min={1}
          max={600}
          after="s"
        />
      </ToggleRow>
      <ToggleRow setting="protection.checkNoArrows" label="No arrows / bolts left" />
      <ToggleRow setting="protection.checkInventoryFull" label="Full inventory" />
      <ToggleRow setting="protection.returnOnFullPetInventory" label="Full pet inventory" />
      <ToggleRow setting="protection.checkNoHpPotions" label="HP potions left">
        <NumberSetting
          setting="protection.minHpPotionsLeft"
          label="HP potions left"
          min={0}
          max={9999}
        />
      </ToggleRow>
      <ToggleRow setting="protection.checkNoMpPotions" label="MP potions left">
        <NumberSetting
          setting="protection.minMpPotionsLeft"
          label="MP potions left"
          min={0}
          max={9999}
        />
      </ToggleRow>
      <ToggleRow setting="protection.checkDurability" label="Equipment durability low" />
      <ToggleRow setting="protection.checkLevelUp" label="Level up" />
      <ToggleRow setting="protection.checkShardFatigue" label="Shard fatigue">
        <NumberSetting
          setting="protection.shardFatigueMinToDc"
          label="Shard fatigue in minutes"
          min={0}
          max={300}
          after="min"
        />
      </ToggleRow>
      <div className="mt-1.5 border-t pt-1.5">
        <ToggleRow
          setting="protection.stopBotOnReturnToTown"
          label="Stop bot when back in town"
        />
      </div>
    </Panel>
  );
}

function StatPanel() {
  const { act } = useBot();
  const { vitals } = useBotData();

  return (
    <Panel
      title="Stat points"
      action={
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => act({ type: "run-stat-points" }, "Stat points spent")}
        >
          Run
        </Button>
      }
    >
      {vitals && (
        <p className="pb-1 text-[13px] text-muted-foreground tabular-nums">
          {plural(vitals.statPoints, "free point")}, INT {formatNumber(vitals.intelligence)}, STR{" "}
          {formatNumber(vitals.strength)}
        </p>
      )}
      <ToggleRow setting="protection.autoIncreaseInt" label="Increase INT">
        <NumberSetting setting="protection.pointsToInt" label="Points to INT" min={0} max={3} />
      </ToggleRow>
      <ToggleRow setting="protection.autoIncreaseStr" label="Increase STR">
        <NumberSetting setting="protection.pointsToStr" label="Points to STR" min={0} max={3} />
      </ToggleRow>
      <ToggleRow
        setting="protection.increaseWhenBotStopped"
        label="Increase even if bot is stopped"
      />
    </Panel>
  );
}
