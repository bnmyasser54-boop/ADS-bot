import { GamePanel } from "@/components/GamePanel";
import type { GameWindowController } from "@/hooks/use-game-window";

interface ActionsViewProps {
  game: GameWindowController;
}

/** Actions is the game page; the old Commands reference has been removed. */
export function ActionsView({ game }: ActionsViewProps) {
  return <GamePanel game={game} />;
}
