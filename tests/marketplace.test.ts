import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { categoryPlugins, syncMarketplace, type MarketplaceEntry } from "../tools/marketplace.ts";

const ROOT = join(import.meta.dirname, "..");

const SKILLS = [
  { name: "audit-security", category: "audit" },
  { name: "bug-triage-structured", category: "bug" },
  { name: "audit-quality", category: "audit" },
];

describe("categoryPlugins", () => {
  it("serves each category as its own plugin, listing only that category's skills", () => {
    const plugins = categoryPlugins(SKILLS);
    expect(plugins.map((p) => p.name)).toEqual(["ronce-racine-audit", "ronce-racine-bug"]);
    expect(plugins[0]?.skills).toEqual(["./skills/audit-quality", "./skills/audit-security"]);
    expect(plugins[0]?.source).toBe("./");
  });

  it("names the skills in the description, so it cannot drift from the list", () => {
    expect(categoryPlugins(SKILLS)[1]?.description).toContain("bug-triage-structured");
  });
});

describe("syncMarketplace", () => {
  const full: MarketplaceEntry = { name: "ronce-racine", source: "./", description: "all" };
  const mod: MarketplaceEntry = { name: "ronce", source: "./mods/ronce", description: "mod" };
  const stale: MarketplaceEntry = { name: "ronce-racine-gone", source: "./", description: "old", skills: [] };

  it("keeps the hand-written entries and places the category plugins after the full one", () => {
    const synced = syncMarketplace([full, stale, mod], categoryPlugins(SKILLS));
    expect(synced.map((p) => p.name)).toEqual(["ronce-racine", "ronce-racine-audit", "ronce-racine-bug", "ronce"]);
  });
});

describe("the committed marketplace", () => {
  it("serves every skill exactly once across the category plugins, and is in sync", () => {
    // `npm run marketplace` regenerates it; a skill added or recategorised
    // without that run would otherwise be missing from every partial plugin.
    const path = join(ROOT, ".claude-plugin", "marketplace.json");
    const committed = JSON.parse(readFileSync(path, "utf8")) as { plugins: MarketplaceEntry[] };
    const regenerated = syncMarketplace(committed.plugins, categoryPlugins());
    expect(committed.plugins).toEqual(regenerated);

    const served = committed.plugins.flatMap((p) => (p.name.startsWith("ronce-racine-") ? (p.skills ?? []) : []));
    const onDisk = readdirSync(join(ROOT, "skills"))
      .filter((dir) => existsSync(join(ROOT, "skills", dir, "SKILL.md")))
      .map((dir) => `./skills/${dir}`);
    expect([...served].sort()).toEqual(onDisk.sort());
  });
});
