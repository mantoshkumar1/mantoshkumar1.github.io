import assert from "node:assert/strict";
import test from "node:test";
import { validateKnowledgeFacts } from "../scripts/audit-knowledge-sync.mjs";

const source = "knowledge/faq/about-mantosh.md";
const document = (facts) => `---\ntitle: Profile\n${facts}\n---\nPublished profile.\n`;

test("accepts a currently deployed structured profile fact", () => {
  assert.equal(validateKnowledgeFacts(source, document('fact_location: "Toronto, Canada"')), 1);
});

test("rejects the UAE fact keys that broke the main knowledge sync", () => {
  for (const key of ["relocation_target", "relocation_availability", "target_locations"]) {
    assert.throws(
      () => validateKnowledgeFacts(source, document(`fact_${key}: "UAE"`)),
      /not accepted by the deployed indexer/
    );
  }
});

test("rejects structured facts in an unapproved knowledge source", () => {
  assert.throws(
    () => validateKnowledgeFacts("knowledge/resume/professional-experience.md", document('fact_location: "Toronto"')),
    /not allowed from this source/
  );
});

import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { countPublicKnowledge, validateKnowledgeCountClaims } from "../scripts/knowledge-count-audit.mjs";

test("counts only public sync-eligible Markdown recursively, including underscore directories", async () => {
  const root = await mkdtemp(join(tmpdir(), "knowledge-count-"));
  const doc = (visibility) => "---\nvisibility: " + visibility + "\n---\nBody\n";
  try {
    const files = {
      "projects/top.md": doc("public"),
      "projects/nested/_directory/deep.md": doc('"public"'),
      "articles/nested/article.md": doc("public"),
      "articles/private.md": doc("private"),
      "articles/draft.md": doc("draft"),
      "notes/_template.md": doc("public"),
      "notes/uppercase.MD": doc("public"),
      "notes/not-markdown.txt": doc("public"),
      "notes/body-only.md": "---\ntitle: Test\n---\nvisibility: public\n",
      "other/nested/public.md": doc("public"),
      "README.md": doc("public"),
      "_template.md": doc("public")
    };
    for (const [path, content] of Object.entries(files)) {
      const file = join(root, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, content);
    }
    assert.deepEqual(await countPublicKnowledge(root), {
      total: 3,
      counts: { projects: 2, articles: 1, notes: 0, experience: 0, resume: 0, faq: 0 }
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("checks every current corpus claim and category without treating history or other totals as corpus", () => {
  const inventory = { total: 3, counts: { projects: 2, articles: 1, notes: 0, experience: 0, resume: 0, faq: 0 } };
  const state = "## Published inventory\n3 public Ask Mantosh documents: two project sources, one Insights source.\nPreviously 17 public knowledge documents.\n22 Playwright browser checks. 554 labelled cases.\n## Known limits\nThe live indexed document count has not been verified.";
  const readme = "## Current public corpus\n3 source documents.\n";
  assert.deepEqual(validateKnowledgeCountClaims(state, readme, inventory), []);
  const bad = state.replace("Previously 17", "Currently 17").replace("one Insights source", "two Insights source") + "\n3 indexed documents.";
  const failures = validateKnowledgeCountClaims(bad, readme, inventory);
  assert.ok(failures.some((failure) => failure.includes("17 public knowledge documents")));
  assert.ok(failures.some((failure) => failure.includes("two Insights source")));
  assert.ok(failures.some((failure) => failure.includes("unverified live index")));
  assert.ok(validateKnowledgeCountClaims(state, readme.replace("3 source", "4 source"), inventory).length);
});

test("checks the public corpus listing against category counts", () => {
  const inventory = { total: 1, counts: { projects: 1, articles: 0, notes: 0, experience: 0, resume: 0, faq: 0 } };
  const state = "## Published inventory\n1 public Ask Mantosh documents.\n## Known limits\nUnknown.";
  const readme = "## Current public corpus\n1 source documents.\n- \x60Article: Wrong category\x60\n";
  assert.ok(validateKnowledgeCountClaims(state, readme, inventory).some((failure) => failure.includes("listed articles")));
});

test("checks current claims after historical clauses", () => {
  const inventory = { total: 22, counts: { projects: 7, articles: 5, notes: 5, experience: 3, resume: 1, faq: 1 } };
  const state = "## Published inventory\n22 public Ask Mantosh documents.\n## Known limits\nUnknown.";
  const readme = "## Current public corpus\n22 source documents.";
  for (const [claim, expected] of [
    ["Previously 17 public knowledge documents, but currently 99 public Ask Mantosh documents.", "99 public Ask Mantosh documents"],
    ["Previously one project source, but currently 99 project sources.", "99 project sources"],
    ["Previously 17 public knowledge documents, but currently 99 indexed documents.", "unverified live index"],
    ["Currently 99 public knowledge documents, previously 17 public knowledge documents.", "99 public knowledge documents"]
  ]) {
    const failures = validateKnowledgeCountClaims(state + "\n" + claim, readme, inventory);
    assert.ok(failures.some((failure) => failure.includes(expected)), claim);
  }
  for (const claim of [
    "Previously 17 public knowledge documents.",
    "Previously one project source and two Insights sources.",
    "Previously 17 public knowledge documents, but currently 22 public Ask Mantosh documents.",
    "Previously 22 browser checks, but currently 554 labelled cases."
  ]) assert.deepEqual(validateKnowledgeCountClaims(state + "\n" + claim, readme, inventory), [], claim);
});

test("counts visibility using the existing sync parser's key and assignment semantics", async () => {
  const { readFile } = await import("node:fs/promises");
  const sync = await readFile(new URL("../chat-worker/scripts/sync-knowledge.mjs", import.meta.url), "utf8");
  const functions = sync.slice(sync.indexOf("function value("), sync.indexOf("function toSearchText"));
  const parse = new Function("categories", functions + ";return parseMarkdown;")(new Set(["project"]));
  const root = await mkdtemp(join(tmpdir(), "knowledge-visibility-"));
  try {
    await mkdir(join(root, "projects"));
    const header = "---\ntitle: Test\nslug: test\ncategory: project\ntags: []\nsummary: Test\nlast_updated: 2026-12-20\nrelated_topics: []\nurl: /projects/test.html\n";
    for (const [visibility, expected] of [
      ["  visibility: public", 1],
      ["visibility: public\nvisibility: draft", 0],
      ["visibility: private\n  visibility: 'public'", 1],
      ["visibility: private", 0],
      ["visibility: draft", 0]
    ]) {
      const doc = header + visibility + "\n---\nBody\n";
      assert.equal(Number(parse("knowledge/projects/test.md", doc).visibility === "public"), expected);
      await writeFile(join(root, "projects/test.md"), doc);
      assert.equal((await countPublicKnowledge(root)).total, expected, visibility);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
