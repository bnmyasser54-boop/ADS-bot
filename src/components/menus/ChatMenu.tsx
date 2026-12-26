import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useBot, useBotData } from "@/hooks/use-bot";
import { useOptionalSoundAlerts } from "@/hooks/use-sound-alerts";
import { CHAT_CHANNELS, type ChatChannel } from "@/lib/bridge/data";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";

const CHANNEL_LABELS: Record<ChatChannel, string> = {
  all: "All",
  private: "Private",
  party: "Party",
  guild: "Guild",
  union: "Union",
  academy: "Academy",
  global: "Global / Notice",
  stall: "Stall",
  unique: "Unique",
};

/** The game doesn't let you write in these. */
const READ_ONLY: ChatChannel[] = ["stall", "unique"];

/** When each channel was last looked at. Outlives the page, not the window. */
const lastSeen = new Map<ChatChannel, number>();

export const ChatMenu = memo(function ChatMenu() {
  const { characterName } = useBot();
  const { chat } = useBotData();
  const [channel, setChannel] = useState<ChatChannel>("all");
  const messages = useMemo(
    () => chat.filter((message) => message.channel === channel),
    [chat, channel],
  );

  useEffect(() => {
    lastSeen.set(channel, Date.now());
  }, [channel, messages]);

  const unread = (option: ChatChannel) =>
    option === channel
      ? 0
      : chat.filter(
          (message) =>
            message.channel === option &&
            message.sender !== characterName &&
            message.time > (lastSeen.get(option) ?? 0),
        ).length;

  return (
    <div className="flex h-[calc(100dvh-10.5rem)] min-h-80 flex-col gap-3 lg:gap-4 @min-[43rem]/main:h-full @min-[43rem]/main:flex-row">
      <Card
        role="group"
        aria-label="Channel"
        className="dunes:veiled shrink-0 flex-row gap-0.5 overflow-x-auto p-1.5 @min-[43rem]/main:w-48 @min-[43rem]/main:flex-col"
      >
        {CHAT_CHANNELS.map((option) => {
          const count = unread(option);
          return (
            <button
              key={option}
              type="button"
              aria-pressed={option === channel}
              onClick={() => setChannel(option)}
              className="flex h-9 shrink-0 cursor-pointer items-center justify-between gap-2.5 rounded-md px-3 whitespace-nowrap text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-foreground"
            >
              {CHANNEL_LABELS[option]}
              {count > 0 && (
                <span className="rounded-full bg-primary px-1.5 text-xs leading-[18px] font-medium text-primary-foreground tabular-nums">
                  {count}
                  <span className="sr-only"> new</span>
                </span>
              )}
            </button>
          );
        })}
      </Card>

      <Card className="dunes:veiled min-h-0 flex-1 gap-0 overflow-hidden py-0">
        <Messages key={channel} messages={messages} self={characterName} />
        {!READ_ONLY.includes(channel) && (
          <Composer
            key={`${channel}-composer`}
            channel={channel}
            replyTo={
              [...messages].reverse().find(({ sender }) => sender !== characterName)?.sender ?? ""
            }
          />
        )}
      </Card>
    </div>
  );
});

function Messages({
  messages,
  self,
}: {
  messages: ReturnType<typeof useBotData>["chat"];
  self: string | null;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const sound = useOptionalSoundAlerts();
  /** Follow new messages unless someone scrolled up to read. */
  const following = useRef(true);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list && following.current) list.scrollTop = list.scrollHeight;
  }, [messages]);

  if (!messages.length) {
    return (
      <p className="grid flex-1 place-content-center p-8 text-center text-muted-foreground">
        No messages here yet.
      </p>
    );
  }

  return (
    <ol
      ref={listRef}
      role="log"
      aria-label="Messages"
      tabIndex={0}
      onScroll={({ currentTarget: { scrollTop, scrollHeight, clientHeight } }) => {
        following.current = scrollHeight - scrollTop - clientHeight < 40;
      }}
      className="min-h-0 flex-1 overflow-y-auto px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset lg:px-5"
    >
      {messages.map(({ id, time, sender, text, to, channel }) => (
        <li
          key={id}
          className="flex gap-3 py-1 leading-snug"
          title={sound ? "Right-click to choose a sound for this message" : undefined}
          onContextMenu={
            sound
              ? (event: MouseEvent<HTMLLIElement>) => {
                  event.preventDefault();
                  sound.openContextMenu(
                    {
                      message: text,
                      label: sender ? `${sender}: ${text}` : text,
                      source: "chat",
                      channel,
                    },
                    event.clientX,
                    event.clientY,
                  );
                }
              : undefined
          }
        >
          <time
            dateTime={new Date(time).toISOString()}
            className="shrink-0 pt-px text-[13px] text-muted-foreground tabular-nums"
          >
            {formatClock(time)}
          </time>
          <p className="min-w-0 wrap-anywhere">
            {(to || sender) && (
              <>
                <span className={cn("font-medium", sender === self ? "text-primary" : "text-sand")}>
                  {to ? `To ${to}` : sender}
                </span>
                <span className="text-muted-foreground">: </span>
              </>
            )}
            {text}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Composer({ channel, replyTo }: { channel: ChatChannel; replyTo: string }) {
  const { act } = useBot();
  const [text, setText] = useState("");
  const [to, setTo] = useState(replyTo);
  const isPrivate = channel === "private";
  const ready = text.trim() && (!isPrivate || to.trim());

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    const message = text.trim();
    setText("");
    const { ok } = await act({
      type: "send-chat",
      channel,
      text: message,
      to: isPrivate ? to.trim() : undefined,
    });
    // Give the words back if they didn't make it.
    if (!ok) setText(message);
  }

  return (
    <form onSubmit={send} className="flex shrink-0 gap-2 border-t p-3">
      {isPrivate && (
        <Input
          aria-label="To"
          placeholder="To"
          value={to}
          spellCheck={false}
          onChange={(event) => setTo(event.target.value)}
          className="w-36 shrink-0 max-sm:w-28"
        />
      )}
      <Input
        aria-label="Message"
        placeholder={isPrivate ? "Message" : `Message ${CHANNEL_LABELS[channel]}`}
        value={text}
        maxLength={100}
        autoComplete="off"
        onChange={(event) => setText(event.target.value)}
      />
      <Button type="submit" disabled={!ready}>
        Send
      </Button>
    </form>
  );
}
