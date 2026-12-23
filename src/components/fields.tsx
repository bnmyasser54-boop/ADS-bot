import {
  useEffect,
  useId,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from "react";
import { Minus, Plus, Sparkle, X, type LucideIcon } from "lucide-react";

import { GameIcon } from "@/components/GameIcon";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useBot, useSetting } from "@/hooks/use-bot";
import type { SettingPath } from "@/lib/bridge/config";
import type { BotAction } from "@/lib/bridge/data";
import { cn } from "@/lib/utils";

/** The building blocks of the bot menus. Anything named *Setting saves itself. */

/* ------------------------------------------------------------------ layout */

export function Columns({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:gap-4 @min-[46rem]/main:grid-cols-2", className)}
      {...props}
    />
  );
}

export function Stack({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 lg:gap-4", className)} {...props} />;
}

interface PanelProps extends Omit<ComponentProps<typeof Card>, "title"> {
  title: string;
  /** Sits opposite the title. */
  action?: ReactNode;
  /** A line below the settings. */
  note?: ReactNode;
}

export function Panel({ title, action, note, className, children, ...props }: PanelProps) {
  return (
    <Card
      role="group"
      aria-label={title}
      className={cn("dunes:veiled gap-0 px-4 py-3.5 lg:px-5", className)}
      {...props}
    >
      <div className="mb-1.5 flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <CardTitle>{title}</CardTitle>
        {action}
      </div>
      {children}
      {note && <p className="mt-2 text-[13px] text-pretty text-muted-foreground">{note}</p>}
    </Card>
  );
}

interface RowProps {
  label: ReactNode;
  hint?: ReactNode;
  htmlFor?: string;
  children?: ReactNode;
}

/** What it is on the left, the control on the right. */
export function Row({ label, hint, htmlFor, children }: RowProps) {
  return (
    <div className="-mx-2 flex min-h-10 flex-wrap items-center justify-end gap-x-4 gap-y-1.5 rounded-md px-2 py-1.5 transition-colors hover:bg-muted">
      <div className="min-w-0 flex-1 basis-32">
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
        {hint && (
          <p className="text-[13px] leading-snug text-pretty text-muted-foreground">{hint}</p>
        )}
      </div>
      {children}
    </div>
  );
}

/** Label on top, for controls that need the whole width. */
export function Field({ label, htmlFor, hint, children }: RowProps) {
  return (
    <div className="grid gap-1.5 py-1.5">
      <label htmlFor={htmlFor} className="text-[13px] text-muted-foreground">
        {label}
      </label>
      {children}
      {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function EmptyNote({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      className={cn("rounded-lg border border-dashed px-4 py-5 text-center text-balance text-muted-foreground", className)}
      {...props}
    />
  );
}

/* ---------------------------------------------------------------- switches */

interface ToggleRowProps {
  setting: SettingPath<boolean>;
  label: ReactNode;
  hint?: ReactNode;
  /** Also works while the bot is stopped. Gets the bot's own asterisk. */
  always?: boolean;
  /** For settings the bot words as "don't". */
  inverted?: boolean;
  /** Numbers and choices that belong to it. They fade while it's off. */
  children?: ReactNode;
}

export function ToggleRow({
  setting,
  label,
  hint,
  always,
  inverted = false,
  children,
}: ToggleRowProps) {
  const id = useId();
  const [value, setValue] = useSetting<boolean>(setting);
  const on = value !== inverted;

  return (
    <Row
      htmlFor={id}
      hint={hint}
      label={
        <>
          {label}
          {always && <span className="text-muted-foreground"> *</span>}
        </>
      }
    >
      <div className="flex max-w-full items-center gap-4">
        {children && (
          <div
            className={cn("flex min-w-0 items-center gap-2 transition-opacity", !on && "opacity-50")}
          >
            {children}
          </div>
        )}
        <Switch id={id} checked={on} onCheckedChange={(next) => setValue(next !== inverted)} />
      </div>
    </Row>
  );
}

/* ----------------------------------------------------------------- numbers */

interface NumberFieldProps {
  id?: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  className?: string;
}

/** Type, press the arrow keys, or use the buttons. Applies on Enter or when you leave it. */
export function NumberField({ id, label, value, min, max, onChange, className }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);

  function apply(next: number) {
    setDraft(null);
    const allowed = Math.min(max, Math.max(min, Math.round(next)));
    if (Number.isFinite(allowed) && allowed !== value) onChange(allowed);
  }

  const commit = () => {
    if (draft !== null) apply(Number.parseInt(draft, 10));
  };
  const stepButton =
    "grid h-full w-7 cursor-pointer place-items-center text-muted-foreground transition-colors hover:text-foreground disabled:cursor-default disabled:opacity-30";

  return (
    <span
      className={cn(
        "inline-flex h-8 shrink-0 items-center rounded-md border border-input text-foreground transition-shadow focus-within:ring-[3px] focus-within:ring-ring/50 has-[input:disabled]:opacity-60",
        className,
      )}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        disabled={value <= min}
        onClick={() => apply(value - 1)}
        className={stepButton}
      >
        <Minus className="size-3.5" />
      </button>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        role="spinbutton"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        value={draft ?? String(value)}
        onChange={(event) => setDraft(event.target.value.replace(/[^\d-]/g, ""))}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            // Inside a form, Enter would also submit it with the old number.
            event.preventDefault();
            commit();
          }
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            apply(value + (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1));
          }
        }}
        style={{ width: `${Math.max(3, String(max).length + 1)}ch` }}
        className="min-w-0 bg-transparent text-center font-medium tabular-nums outline-none"
      />
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        disabled={value >= max}
        onClick={() => apply(value + 1)}
        className={stepButton}
      >
        <Plus className="size-3.5" />
      </button>
    </span>
  );
}

interface NumberSettingProps {
  setting: SettingPath<number>;
  label: string;
  min: number;
  max: number;
  before?: string;
  after?: string;
}

export function NumberSetting({ setting, before, after, ...field }: NumberSettingProps) {
  const [value, setValue] = useSetting<number>(setting);
  return (
    <span className="flex items-center gap-2 text-[13px] whitespace-nowrap text-muted-foreground">
      {before}
      <NumberField {...field} value={value} onChange={setValue} />
      {after}
    </span>
  );
}

/* -------------------------------------------------------------------- text */

interface TextFieldProps extends Omit<ComponentProps<typeof Input>, "value" | "onChange"> {
  value: string;
  onCommit: (value: string) => void;
}

/** Applies on Enter or when you leave it, not on every key. */
export function TextField({ value, onCommit, className, ...props }: TextFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <Input
      spellCheck={false}
      autoComplete="off"
      {...props}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft !== null && draft.trim() !== value) onCommit(draft.trim());
        setDraft(null);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setDraft(null);
      }}
      className={cn("h-8 md:text-[13px]", className)}
    />
  );
}

export function TextSetting({
  setting,
  ...props
}: Omit<TextFieldProps, "value" | "onCommit"> & { setting: SettingPath<string> }) {
  const [value, setValue] = useSetting<string>(setting);
  return <TextField {...props} value={value} onCommit={setValue} />;
}

interface PathFieldProps {
  id?: string;
  label: string;
  value: string;
  target: Extract<BotAction, { type: "browse" }>["target"];
  placeholder?: string;
  onChange: (path: string) => void;
}

/** A file on the bot's PC. Browsing opens the picker there. */
export function PathField({ id, label, value, target, placeholder, onChange }: PathFieldProps) {
  const { act } = useBot();

  async function browse() {
    const { value: path } = await act({ type: "browse", target });
    if (path) onChange(path);
  }

  return (
    <div className="flex min-w-0 flex-1 gap-2">
      <TextField
        id={id}
        aria-label={label}
        value={value}
        placeholder={placeholder}
        onCommit={onChange}
        className="flex-1"
      />
      <Button type="button" variant="secondary" size="sm" onClick={browse}>
        Browse
      </Button>
    </div>
  );
}

/* ----------------------------------------------------------------- choices */

export interface Option<V> {
  value: V;
  label: string;
  /** The game's picture for it, if it has one. */
  icon?: string | null;
}

interface SelectFieldProps<V> {
  id?: string;
  label?: string;
  value: V;
  options: Option<V>[];
  placeholder?: string;
  onChange: (value: V) => void;
  className?: string;
}

export function SelectField<V extends string | number>({
  id,
  label,
  value,
  options,
  placeholder = "None",
  onChange,
  className,
}: SelectFieldProps<V>) {
  // Radix wants non-empty strings, so items go by position.
  const index = options.findIndex((option) => option.value === value);

  return (
    <Select
      value={index < 0 ? "" : String(index)}
      onValueChange={(next) => {
        const option = options[Number(next)];
        if (next !== "" && option && option.value !== value) onChange(option.value);
      }}
    >
      <SelectTrigger
        id={id}
        size="sm"
        aria-label={label}
        // An icon takes nothing away from the name next to it.
        className={cn("max-w-full text-[13px]", options.some(({ icon }) => icon) ? "w-52" : "w-44", className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper" align="end" className="max-h-72">
        {options.map((option, position) => (
          <SelectItem key={option.value} value={String(position)}>
            {option.icon && <GameIcon icon={option.icon} fallback={Sparkle} className="size-5 rounded-[5px]" />}
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function SelectSetting<V extends string | number>({
  setting,
  ...props
}: Omit<SelectFieldProps<V>, "value" | "onChange"> & { setting: SettingPath<V> }) {
  const [value, setValue] = useSetting<V>(setting);
  return <SelectField {...props} value={value} onChange={setValue} />;
}

interface ChipProps extends ComponentProps<"button"> {
  pressed: boolean;
  count?: ReactNode;
}

export function Chip({ pressed, count, className, children, ...props }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[13px] whitespace-nowrap text-muted-foreground outline-none transition-colors",
        "hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
        "aria-pressed:border-primary/45 aria-pressed:bg-primary/14 aria-pressed:text-foreground",
        className,
      )}
      {...props}
    >
      {children}
      {count !== undefined && <span className="text-xs tabular-nums opacity-70">{count}</span>}
    </button>
  );
}

/* ----------------------------------------------------------------- buttons */

interface IconButtonProps extends ComponentProps<typeof Button> {
  label: string;
  icon: LucideIcon;
}

export function IconButton({ label, icon: Icon, className, ...props }: IconButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      title={label}
      className={className}
      {...props}
    >
      <Icon />
    </Button>
  );
}

interface ConfirmButtonProps extends Omit<ComponentProps<typeof Button>, "onClick"> {
  /** Replaces the label after the first press. */
  question: string;
  onConfirm: () => void;
}

/** For things the bot can't undo. The second press does it. */
export function ConfirmButton({
  question,
  onConfirm,
  variant = "outline",
  children,
  ...props
}: ConfirmButtonProps) {
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(timer);
  }, [asking]);

  return (
    <Button
      type="button"
      size="sm"
      {...props}
      variant={asking ? "destructive" : variant}
      onBlur={() => setAsking(false)}
      onClick={() => {
        if (asking) onConfirm();
        setAsking(!asking);
      }}
    >
      {asking ? question : children}
    </Button>
  );
}

/* ------------------------------------------------------------------- names */

interface NameListProps {
  /** What the list holds, for the input's label. */
  label: string;
  names: string[];
  empty: string;
  onChange: (names: string[]) => void;
}

export function NameList({ label, names, empty, onChange }: NameListProps) {
  const [name, setName] = useState("");

  function add(event: FormEvent) {
    event.preventDefault();
    const next = name.trim();
    const known = names.some((other) => other.toLowerCase() === next.toLowerCase());
    if (next && !known) onChange([...names, next]);
    setName("");
  }

  return (
    <div className="grid gap-2.5 pt-1">
      {names.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {names.map((other) => (
            <li
              key={other}
              className="flex h-7 items-center gap-0.5 rounded-full border bg-secondary pr-0.5 pl-2.5 text-[13px]"
            >
              {other}
              <IconButton
                label={`Remove ${other}`}
                icon={X}
                className="size-6 rounded-full"
                onClick={() => onChange(names.filter((candidate) => candidate !== other))}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">{empty}</p>
      )}
      <form onSubmit={add} className="flex gap-2">
        <Input
          aria-label={label}
          placeholder="Character name"
          value={name}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
          className="h-8 md:text-[13px]"
        />
        <Button type="submit" variant="secondary" size="sm" disabled={!name.trim()}>
          Add
        </Button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ tables */

export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="-mx-2 overflow-x-auto">
      <table
        className={cn("w-full border-separate border-spacing-0 text-left", className)}
        {...props}
      />
    </div>
  );
}

export function Th({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b px-2 pb-2 text-xs font-normal whitespace-nowrap text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** Put `group` on the row, and `data-selected` when it's picked. */
export function Td({ className, ...props }: ComponentProps<"td">) {
  return (
    <td
      className={cn(
        "px-2 py-2 transition-colors first:rounded-l-md last:rounded-r-md group-hover:bg-muted group-data-selected:bg-accent",
        className,
      )}
      {...props}
    />
  );
}
