#!/usr/bin/env tsx
/**
 * Generates the partial plugins of `.claude-plugin/marketplace.json`: one plugin
 * per skill category, each serving only that category's skills.
 *
 * The plugin channel used to be all or nothing: the full plugin serves every
 * skill, and Claude Code cannot disable one skill of an installed plugin. A
 * marketplace entry whose source is the repository root and which lists `skills`
 * loads only those (checked with `claude plugin details`, 2026-12-07). Agents
 * cannot be narrowed that way: every plugin served from the root carries them.
 *
 * The category comes from each skill's frontmatter, so the lists are never
 * written by hand; tests/marketplace.test.ts fails when the committed file is
 * stale.
 *
 *   npm run marketplace     rewrite .claude-plugin/marketplace.json
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CATEGORIES, parseFrontmatter } from "./skills.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MARKETPLACE = join(ROOT, ".claude-plugin", "marketplace.json");
const SKILLS = join(ROOT, "skills");
const FULL_PLUGIN = "ronce-racine";
const PARTIAL_PREFIX = `${FULL_PLUGIN}-`;

export interface MarketplaceEntry {
  name: string;
  source: string;
  description: string;
  category?: string;
  keywords?: string[];
  skills?: string[];
}

export interface CategorizedSkill {
  name: string;
  category: string;
}

export function skillsOnDisk(): CategorizedSkill[] {
  return readdirSync(SKILLS)
    .filter((dir) => existsSync(join(SKILLS, dir, "SKILL.md")))
    .map((dir) => {
      const { fm } = parseFrontmatter(readFileSync(join(SKILLS, dir, "SKILL.md"), "utf8"));
      const category = fm.metadata?.category;
      if (!category || !CATEGORIES.includes(category)) {
        throw new Error(`skills/${dir}: metadata.category "${category}" is not one of ${CATEGORIES.join(", ")}`);
      }
      return { name: dir, category };
    });
}

export function categoryPlugins(skills: readonly CategorizedSkill[] = skillsOnDisk()): MarketplaceEntry[] {
  const byCategory = new Map<string, string[]>();
  for (const skill of skills) {
    byCategory.set(skill.category, [...(byCategory.get(skill.category) ?? []), skill.name]);
  }
  return [...byCategory.keys()].sort().map((category) => {
    const names = (byCategory.get(category) ?? []).sort();
    return {
      name: `${PARTIAL_PREFIX}${category}`,
      source: "./",
      description: `Only the ${category} skills of Ronce Racine, plus its agents: ${names.join(", ")}.`,
      category: "engineering",
      keywords: ["skills", category],
      skills: names.map((name) => `./skills/${name}`),
    };
  });
}

/** Hand-written entries kept in place; the partial plugins regenerated right after the full one. */
export function syncMarketplace(
  current: readonly MarketplaceEntry[],
  partials: readonly MarketplaceEntry[],
): MarketplaceEntry[] {
  const handWritten = current.filter((entry) => !entry.name.startsWith(PARTIAL_PREFIX));
  const fullAt = handWritten.findIndex((entry) => entry.name === FULL_PLUGIN);
  const insertAt = fullAt === -1 ? handWritten.length : fullAt + 1;
  return [...handWritten.slice(0, insertAt), ...partials, ...handWritten.slice(insertAt)];
}

function main(): void {
  const marketplace = JSON.parse(readFileSync(MARKETPLACE, "utf8")) as { plugins: MarketplaceEntry[] };
  marketplace.plugins = syncMarketplace(marketplace.plugins, categoryPlugins());
  writeFileSync(MARKETPLACE, `${JSON.stringify(marketplace, null, 2)}\n`);
  const partials = marketplace.plugins.filter((entry) => entry.name.startsWith(PARTIAL_PREFIX));
  console.log(`marketplace: ${partials.length} partial plugins (${partials.map((p) => p.name).join(", ")})`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
