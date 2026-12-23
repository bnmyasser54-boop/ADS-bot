/**
 * Puts what the plugin really answered through the hub's own code. The plugin's
 * checks write those answers to a folder, see Program.cs.
 *
 * Run by .github/workflows/webbridge-plugin.yml:
 *   npx esbuild bridge-plugin/Tests/check-replies.ts --bundle --platform=node --outfile=check-replies.cjs
 *   node check-replies.cjs <folder>
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { emptyData } from "../../src/lib/bridge/empty";
import { tilesWithin } from "../../src/lib/map-tiles";
import { formatConfig, formatData, formatItems, formatLogs, formatStatus, missingSections } from "../../src/lib/bridge/live-format";

const folder = process.argv[2] ?? "bridge-replies";
const read = (name: string) => JSON.parse(readFileSync(join(folder, `${name}.json`), "utf8"));
const problems: string[] = [];

/** Every key the hub reads has to be in the reply, with the same kind of value. */
function compare(path: string, shape: unknown, reply: unknown) {
  if (reply === undefined) return problems.push(`${path} is missing`);
  if (shape === null || reply === null) return;
  if (Array.isArray(shape) !== Array.isArray(reply) || typeof shape !== typeof reply) {
    return problems.push(`${path} should be ${Array.isArray(shape) ? "a list" : typeof shape}, not ${JSON.stringify(reply)}`);
  }
  if (typeof shape === "object" && !Array.isArray(shape)) {
    for (const [key, value] of Object.entries(shape)) compare(`${path}.${key}`, value, (reply as Record<string, unknown>)[key]);
  }
}

const config = read("config");
for (const section of missingSections(config)) problems.push(`config.${section} is incomplete, so the hub would lock its page`);
if (!formatConfig(config)) problems.push("config can't be read");

const data = read("data");
compare("data", emptyData(), data);
const formatted = formatData(data);
if (!formatted?.vitals) problems.push("data.vitals is incomplete");
compare("data.containers.inventory", { capacity: 0, items: [] }, data.containers?.inventory);
compare(
  "an inventory item",
  { slot: 0, code: "", name: "", amount: 0, rarity: "", kind: "", icon: "", usable: true, droppable: true, reverse: false },
  data.containers?.inventory?.items?.[0],
);
compare(
  "a skill",
  { id: 0, name: "", icon: "", level: 0, mastery: "", kind: "", self: true, outdated: false },
  data.skills?.[0],
);
compare("a mastery", { code: "", name: "", level: 0 }, data.masteries?.[0]);

const status = formatStatus(read("status"));
if (status.character?.name !== "Tester" || !status.trainingArea) problems.push("status has no character or area");
compare(
  "something nearby",
  { id: 0, type: "", name: "", level: 0, position: { x: 0, y: 0 }, unique: true, selected: true, health: null },
  status.entities[0],
);

// The hub works out by itself which pictures it needs, so the names have to be the plugin's too.
const pictures = read("pictures") as Record<string, string | null>;
if (!status.character?.map) problems.push("status has no map");
else {
  const { map, position } = status.character;
  for (const { name } of tilesWithin(map, position, { x: position.x + 1, y: position.y + 1 })) {
    if (!pictures[name]) problems.push(`the hub asks for ${name}, which isn't a picture the plugin sent`);
  }
}
if (!formatLogs(read("logs")).length) problems.push("logs are empty");
const items = formatItems(read("items"));
compare("an item", { code: "", name: "", icon: null, level: 0, gender: null }, items.items[0]);

const known = new Set<string>(read("actions"));
const source = readFileSync("src/lib/bridge/data.ts", "utf8");
const wanted = [...source.slice(source.indexOf("export type BotAction")).matchAll(/type: ((?:"[a-z-]+"(?: \| )?)+)/g)].flatMap(
  ([, names]) => names.match(/[a-z-]+/g) ?? [],
);
if (wanted.length < 30) problems.push("the hub's list of actions couldn't be read");
for (const name of wanted) if (!known.has(name)) problems.push(`the plugin has no action "${name}"`);

for (const problem of problems) console.log(`::error title=Hub and plugin don't match::${problem}`);
console.log(problems.length ? `${problems.length} problems.` : "The hub understands every answer.");
process.exit(problems.length ? 1 : 0);
