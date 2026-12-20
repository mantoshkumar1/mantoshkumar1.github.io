import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const categories = ["projects", "articles", "notes", "experience", "resume", "faq"];

export async function countPublicKnowledge(knowledgeRoot) {
  const counts = Object.fromEntries(categories.map((category) => [category, 0]));
  async function walk(directory, category) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(path, category);
      } else if (entry.isFile() && entry.name.endsWith(".md") && !entry.name.startsWith("_")) {
        const raw = await readFile(path, "utf8");
        const front = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
        let visibility;
        for (const line of (front ?? "").split(/\r?\n/)) {
          const separator = line.indexOf(":");
          if (separator < 1 || line.trimStart().startsWith("#")) continue;
          if (line.slice(0, separator).trim() === "visibility") {
            // Match the sync parser: trimmed keys and the last assigned value win.
            visibility = line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, "");
          }
        }
        if (visibility === "public") counts[category] += 1;
      }
    }
  }
  const roots = await readdir(knowledgeRoot, { withFileTypes: true });
  for (const category of categories) {
    if (roots.some((entry) => entry.name === category && entry.isDirectory())) {
      await walk(join(knowledgeRoot, category), category);
    }
  }
  return { total: Object.values(counts).reduce((a, b) => a + b, 0), counts };
}

const numberWords = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const number = "(\\d+|" + numberWords.join("|") + ")";
const value = (s) => /^\d+$/.test(s) ? Number(s) : numberWords.indexOf(s.toLowerCase());

function section(markdown, heading) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === "## " + heading);
  if (start < 0) return null;
  const end = lines.findIndex((line, index) => index > start && /^##\s/.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}

export function validateKnowledgeCountClaims(state, readme, inventory) {
  const failures = [];
  const { total, counts } = inventory;
  const expected = {
    projects: counts.projects, insights: counts.articles + counts.notes,
    experience: counts.experience, resume: counts.resume, faq: counts.faq
  };
  const sections = [
    ["system state / Published inventory", section(state, "Published inventory")],
    ["system state / Known limits", section(state, "Known limits")],
    ["knowledge README / Current public corpus", section(readme, "Current public corpus")]
  ];
  const totalPattern = new RegExp("\\b" + number + "\\s+(?:public\\s+Ask Mantosh|public\\s+knowledge|public\\s+source|knowledge|source|public)\\s+documents?\\b", "gi");
  const indexPattern = new RegExp("\\b" + number + "\\s+(?:(?:live|public)\\s+)?indexed\\s+documents?\\b", "gi");
  const categoryPatterns = [
    ["projects", "project(?:s)?\\s+(?:sources?|documents?)"],
    ["insights", "Insights?\\s+(?:sources?|documents?)"],
    ["experience", "(?:résumé-backed\\s+experience\\s+and\\s+academic-achievement|experience)\\s+(?:sources?|documents?)"],
    ["resume", "(?:role-by-role\\s+résumé|résumé|resume)\\s+(?:sources?|documents?)"],
    ["faq", "(?:evidence-backed\\s+profile\\s+and\\s+fit\\s+guide|profile\\s+and\\s+fit\\s+guide|FAQ\\s+(?:sources?|documents?))"]
  ].map(([key, pattern]) => [key, new RegExp("\\b" + number + "\\s+" + pattern + "\\b", "gi")]);
  // A historical cue applies to its claim, not to a later current clause.
  function historicalClaim(sentence, index, length) {
    const prefix = sentence.slice(0, index);
    const cues = /\b(historically|previously|formerly|used to|historical|in 20\d\d|as of 20\d\d|but|however|whereas|currently|now|today|current)\b/gi;
    let last;
    for (const cue of prefix.matchAll(cues)) last = cue[1];
    if (last && /^(?:historically|previously|formerly|used to|historical|in 20\d\d|as of 20\d\d)$/i.test(last)) return true;
    return /^\s+(?:historically|previously|formerly|in 20\d\d|as of 20\d\d)\b/i.test(sentence.slice(index + length));
  }
  for (const [label, content] of sections) {
    if (content === null) { failures.push(label + ": missing section"); continue; }
    // Restrict claims to current inventory sections and explicit corpus nouns.
    // Historical passages and unrelated test/evaluation counts are not inventory.
    for (const sentence of content.split(/(?<=[.!?;])\s+|\n(?=- )/)) {
      for (const match of sentence.matchAll(totalPattern)) {
        if (!historicalClaim(sentence, match.index, match[0].length) && value(match[1]) !== total) failures.push(label + ": " + match[0] + "; expected " + total);
      }
      for (const match of sentence.matchAll(indexPattern)) {
        if (!historicalClaim(sentence, match.index, match[0].length)) failures.push(label + ": unverified live index count: " + match[0]);
      }
      for (const [key, pattern] of categoryPatterns) {
        for (const match of sentence.matchAll(pattern)) {
          if (!historicalClaim(sentence, match.index, match[0].length) && value(match[1]) !== expected[key]) failures.push(label + ": " + match[0] + "; expected " + expected[key]);
        }
      }
    }
  }
  const corpus = sections[2][1];
  if (corpus !== null) {
    const labels = { Project: "projects", Article: "articles", Note: "notes", Experience: "experience", Resume: "resume", FAQ: "faq" };
    const listed = Object.fromEntries(categories.map((key) => [key, 0]));
    let entries = 0;
    for (const match of corpus.matchAll(/^\s*-\s+\x60(Project|Article|Note|Experience|Resume|FAQ):[ \t]+\S[^\n]*\x60\s*$/gm)) {
      listed[labels[match[1]]] += 1;
      entries += 1;
    }
    if (entries) for (const category of categories) {
      if (listed[category] !== counts[category]) failures.push("knowledge README: listed " + category + " = " + listed[category] + "; expected " + counts[category]);
    }
  }
  return failures;
}
