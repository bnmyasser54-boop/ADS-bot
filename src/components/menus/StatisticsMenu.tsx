import { memo } from "react";

import { ConfirmButton, EmptyNote, Panel, Stack } from "@/components/fields";
import { SoundEventTarget } from "@/components/SoundAlerts";
import { Checkbox } from "@/components/ui/checkbox";
import { useBot, useBotData } from "@/hooks/use-bot";
import {
  LIVE_STATS,
  TRACKED_STATS,
  type LiveStat,
  type Stat,
  type TrackedStat,
} from "@/lib/bridge/config";
import { formatDuration, formatNumber } from "@/lib/format";

const LABELS: Record<Stat, string> = {
  expPerHour: "Experience / hour",
  goldPerHour: "Gold / hour",
  killsPerHour: "Kills / hour",
  itemsPerHour: "Items / hour",
  spPerHour: "Skill points / hour",
  bottingTime: "Time botting",
  deaths: "Deaths",
  expGained: "Experience gained",
  goldGained: "Gold gained",
  kills: "Kills",
  levelUps: "Level ups",
  itemsPicked: "Items looted",
  spGained: "Skill points gained",
};

const whole = (value: number) => formatNumber(Math.round(value));
const percent = (value: number) => `${value.toFixed(2)}%`;

/** A total and its rate belong together, so they share a row. */
const PAIRS: { label: string; total: TrackedStat; rate: LiveStat; format: typeof whole }[] = [
  { label: "Experience", total: "expGained", rate: "expPerHour", format: percent },
  { label: "Skill points", total: "spGained", rate: "spPerHour", format: whole },
  { label: "Gold", total: "goldGained", rate: "goldPerHour", format: whole },
  { label: "Items looted", total: "itemsPicked", rate: "itemsPerHour", format: whole },
  { label: "Kills", total: "kills", rate: "killsPerHour", format: whole },
];

export const StatisticsMenu = memo(function StatisticsMenu() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:gap-4 @min-[43rem]/main:grid-cols-[minmax(0,1fr)_15rem]">
      <Results />
      <Stack>
        <Choices title="Prognosis" stats={LIVE_STATS} />
        <Choices title="Tracking" stats={TRACKED_STATS} />
      </Stack>
    </div>
  );
});

function Results() {
  const { config, act } = useBot();
  const { values, history } = useBotData().statistics;
  const shown = config.statistics;

  const pairs = PAIRS.filter(({ total, rate }) => shown[total] || shown[rate]);
  const singles: [TrackedStat, string][] = [
    ["bottingTime", formatDuration(values.bottingTime * 1000)],
    ["levelUps", whole(values.levelUps)],
    ["deaths", whole(values.deaths)],
  ];
  const visibleSingles = singles.filter(([stat]) => shown[stat]);

  return (
    <Panel
      title="Since the last reset"
      action={
        <ConfirmButton
          question="Really reset?"
          onConfirm={() => act({ type: "reset-statistics" }, "Statistics reset")}
        >
          Reset
        </ConfirmButton>
      }
    >
      {!pairs.length && !visibleSingles.length && (
        <EmptyNote>Everything is hidden. Pick what to show in the lists.</EmptyNote>
      )}
      {visibleSingles.length > 0 && (
        <dl className="flex flex-wrap gap-x-10 gap-y-3 pt-1 pb-4">
          {visibleSingles.map(([stat, value]) => (
            <div key={stat}>
              <dt className="text-[13px] text-muted-foreground">{LABELS[stat]}</dt>
              <dd className="text-xl font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {pairs.length > 0 && (
        <table className="w-full text-left">
          <thead>
            <tr className="text-xs text-muted-foreground *:border-b *:pb-2 *:font-normal">
              <th scope="col">
                <span className="sr-only">What</span>
              </th>
              <th scope="col" className="text-right">
                Total
              </th>
              <th scope="col" className="pl-6 text-right">
                Per hour
              </th>
              <th scope="col" className="w-[30%] max-sm:hidden">
                <span className="sr-only">Trend</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {pairs.map(({ label, total, rate, format }) => (
              <tr key={label} className="h-14">
              <th scope="row" className="font-normal">
                {label === "Gold" ? (
                  <SoundEventTarget event="Gold" label="Gold" source="gold">
                    {label}
                  </SoundEventTarget>
                ) : (
                  label
                )}
              </th>
                <td className="text-right text-lg font-medium tabular-nums">
                  {shown[total] ? format(values[total]) : ""}
                </td>
                <td className="pl-6 text-right text-lg font-medium tabular-nums">
                  {shown[rate] ? format(values[rate]) : ""}
                </td>
                <td className="pl-6 max-sm:hidden">
                  {shown[rate] && <Trend values={history[rate]} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

/** The rate over the last few minutes. */
function Trend({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const low = Math.min(...values);
  const range = Math.max(...values) - low || 1;
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * 100;
    return `${x.toFixed(1)},${(27 - ((value - low) / range) * 24).toFixed(1)}`;
  });

  return (
    <svg
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="block h-8 w-full overflow-visible"
    >
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke="var(--primary)"
        strokeWidth={1.75}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Choices({ title, stats }: { title: string; stats: readonly Stat[] }) {
  const { config, update } = useBot();

  return (
    <Panel title={title}>
      <ul>
        {stats.map((stat) => (
          <li key={stat}>
            <label className="-mx-2 flex h-8 cursor-pointer items-center gap-3 rounded-md px-2 transition-colors hover:bg-muted">
              <Checkbox
                checked={config.statistics[stat]}
                onCheckedChange={(on) => update({ statistics: { [stat]: on === true } })}
              />
              {LABELS[stat]}
            </label>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
