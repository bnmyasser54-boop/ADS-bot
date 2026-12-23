import { memo, useState } from "react";
import { Check, Crown, Ellipsis, X } from "lucide-react";

import {
  Columns,
  ConfirmButton,
  EmptyNote,
  IconButton,
  NameList,
  Panel,
  Stack,
  Table,
  Td,
  TextSetting,
  Th,
  ToggleRow,
} from "@/components/fields";
import { PartyBuffing } from "@/components/menus/PartyBuffing";
import { PartyMatching } from "@/components/menus/PartyMatching";
import { Segmented } from "@/components/Segmented";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBot, useBotData } from "@/hooks/use-bot";
import type { PartyMember } from "@/lib/bridge/data";

const TABS = [
  { value: "party", label: "Party" },
  { value: "auto", label: "Auto party" },
  { value: "matching", label: "Party matching" },
  { value: "buffing", label: "Buffing" },
] as const;
type Tab = (typeof TABS)[number]["value"];

export const PartyMenu = memo(function PartyMenu() {
  const [tab, setTab] = useState<Tab>("party");

  return (
    <Stack>
      <Segmented
        label="Party menus"
        value={tab}
        options={[...TABS]}
        onChange={setTab}
        className="w-fit"
      />
      {tab === "party" && <CurrentParty />}
      {tab === "auto" && <AutoParty />}
      {tab === "matching" && <PartyMatching />}
      {tab === "buffing" && <PartyBuffing />}
    </Stack>
  );
});

function CurrentParty() {
  const { config, characterName, update, act } = useBot();
  const { party } = useBotData();

  if (!party) {
    return (
      <Panel title="Party">
        <EmptyNote>Not in a party. Open ones are listed under Party matching.</EmptyNote>
      </Panel>
    );
  }

  const { buffGroups } = config.party;
  const isLeader = party.leader === characterName;
  const rules: [string, boolean][] = [
    ["EXP auto share", party.expAutoShare],
    ["Item auto share", party.itemAutoShare],
    ["Allow invitations", party.allowInvitations],
  ];

  const inBuffing = (name: string) =>
    buffGroups.some(({ members }) => members.some((member) => member.name === name));

  function addToBuffing({ name, level }: PartyMember) {
    const [first = { name: "Default", members: [] }, ...rest] = buffGroups;
    const members = [...first.members, { name, level, buffs: [] }];
    update({ party: { buffGroups: [{ ...first, members }, ...rest] } });
  }

  return (
    <Panel
      title={`${party.leader}'s party`}
      action={
        <ConfirmButton
          question="Really leave?"
          onConfirm={() => act({ type: "leave-party" }, "Left the party")}
        >
          Leave party
        </ConfirmButton>
      }
    >
      <ul className="flex flex-wrap gap-1.5 pb-3">
        {rules.map(([rule, on]) => (
          <li key={rule}>
            <Badge variant={on ? "live" : "outline"}>
              {on ? <Check aria-label="On:" role="img" /> : <X aria-label="Off:" role="img" />}
              {rule}
            </Badge>
          </li>
        ))}
      </ul>
      <Table>
        <thead>
          <tr>
            <Th>Name</Th>
            <Th>Level</Th>
            <Th>Guild</Th>
            <Th>Masteries</Th>
            <Th>Location</Th>
            <Th>
              <span className="sr-only">Options</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {party.members.map((member) => (
            <tr key={member.name} className="group whitespace-nowrap">
              <Td className="font-medium">
                {member.name}
                {member.name === party.leader && (
                  <Crown aria-label="Leader" role="img" className="ml-2 inline size-3.5 text-sand" />
                )}
              </Td>
              <Td className="tabular-nums">{member.level}</Td>
              <Td>{member.guild}</Td>
              <Td>{member.masteries}</Td>
              <Td>{member.location}</Td>
              <Td className="py-1 text-right">
                {member.name !== characterName && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton label={`Options for ${member.name}`} icon={Ellipsis} />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        disabled={inBuffing(member.name)}
                        onSelect={() => addToBuffing(member)}
                      >
                        Add to buffing
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!isLeader}
                        onSelect={() =>
                          act({ type: "banish-member", name: member.name }, `Banished ${member.name}`)
                        }
                      >
                        Banish
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Panel>
  );
}

function AutoParty() {
  const { config, update } = useBot();
  const { autoPartyList, commandAllowedPlayers } = config.party;

  return (
    <Columns>
      <Stack>
        <Panel title="Party settings">
          <ToggleRow setting="party.expAutoShare" label="EXP auto share" />
          <ToggleRow setting="party.itemAutoShare" label="Item auto share" />
          <ToggleRow setting="party.allowInvitations" label="Allow invitations" />
        </Panel>
        <Panel title="Auto party players">
          <NameList
            label="Add an auto party player"
            names={autoPartyList}
            empty="Nobody yet. The list settings use the names you add here."
            onChange={(names) => update({ party: { autoPartyList: names } })}
          />
        </Panel>
        <Panel
          title="Their commands will be listened to"
          note={
            <>
              Commands only work in the game&apos;s chat window: <b className="font-medium text-foreground">traceme</b>{" "}
              asks players to follow, <b className="font-medium text-foreground">sitdown</b> asks them to sit.
            </>
          }
        >
          <NameList
            label="Add a player whose commands count"
            names={commandAllowedPlayers}
            empty="Nobody yet."
            onChange={(names) => update({ party: { commandAllowedPlayers: names } })}
          />
        </Panel>
      </Stack>

      <Panel title="Auto party settings" note="* If the party settings match.">
        <ToggleRow setting="party.acceptAll" label="Accept all invitations *" />
        <ToggleRow setting="party.acceptFromListOnly" label="Accept invitations from player list" />
        <ToggleRow setting="party.inviteAll" label="Auto invite all players" />
        <ToggleRow
          setting="party.inviteFromListOnly"
          label="Auto invite all players from player list"
        />
        <ToggleRow
          setting="party.acceptOnlyAtTrainingPlace"
          label="Accept / invite only at training place"
        />
        <ToggleRow setting="party.acceptIfBotStopped" label="Accept if the bot is stopped" />
        <div className="mt-1.5 border-t pt-1.5">
          <ToggleRow
            setting="party.alwaysFollowPartyMaster"
            label="Always follow the party master"
          />
          <ToggleRow setting="party.leaveIfMasterNotPresent" label="Leave if master isn't">
            <TextSetting
              setting="party.masterCharacterName"
              aria-label="Party master"
              placeholder="Name"
              className="w-32"
            />
          </ToggleRow>
          <ToggleRow
            setting="party.listenCommandsFromMaster"
            label="Listen to party master commands"
          />
          <ToggleRow
            setting="party.listenCommandsOnlyFromList"
            label="Listen to commands in list"
          />
        </div>
      </Panel>
    </Columns>
  );
}
