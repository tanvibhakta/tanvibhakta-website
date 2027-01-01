import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { parse } from "yaml";
import {
  addTag,
  parseVotes,
  reviewId,
  reviewMessage,
  type Review,
} from "../src/utils/tag-review";
import { handleTagButton, handleTagReply } from "../src/utils/review-bot";
import submit from "../netlify/functions/tag-review.mts";

const store = vi.hoisted(() => ({
  get: vi.fn(),
  getWithMetadata: vi.fn(),
  setJSON: vi.fn(),
}));
vi.mock("@netlify/blobs", () => ({ getStore: () => store }));

const source = "posts/blog/a post.md";
const id = reviewId(source);
const callback = (choice: string) => ({
  id: "cb",
  from: { id: 12 },
  message: { message_id: 45, chat: { type: "private", id: 12 } },
  data: "tag:" + id + ":" + choice,
});
const request = (key = "worker") =>
  new Request("https://example.org/api/tag-review", {
    method: "POST",
    headers: { authorization: "Bearer " + key },
    body: JSON.stringify({
      source,
      tags: ["ai-usage", "learning", "old"],
    }),
  });
const calls: { method: string; data: Record<string, unknown> }[] = [];
let saved: unknown;

beforeEach(() => {
  calls.length = 0;
  saved = null;
  vi.stubEnv("TAG_REVIEW_KEY", "worker");
  vi.stubEnv("TELEGRAM_ALLOWED_USER_ID", "12");
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "bot");
  vi.stubEnv("GITHUB_REPO", "me/site");
  vi.stubEnv("NOTES_BRANCH", "main");
  store.get.mockImplementation(async (key) =>
    key === "message-45" && saved ? { key: id } : structuredClone(saved),
  );
  store.getWithMetadata.mockImplementation(async () =>
    saved ? { data: structuredClone(saved), etag: "e" } : null,
  );
  store.setJSON.mockImplementation(async (_key, review) => {
    if (_key === id) saved = structuredClone(review);
    return { modified: true };
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/search.json"))
        return Response.json({
          docs: [
            { source, tags: ["old"], href: "/blog/a-post", title: "Article" },
            { tags: ["ai-usage"] },
          ],
        });
      const data = JSON.parse(String(init?.body ?? "{}"));
      if (url.startsWith("https://api.telegram.org/")) {
        calls.push({ method: url.split("/").at(-1)!, data });
        return Response.json({ ok: true, result: { message_id: 45 } });
      }
      if (!url.includes("/contents/posts/blog/a%20post.md"))
        throw Error("Unexpected URL");
      calls.push({ method: init!.method!, data });
      const retry = calls.some((c) => c.method === "PUT");
      if (init!.method === "GET")
        return Response.json({
          sha: retry ? "new" : "old",
          content: Buffer.from(
            "---\ntags: [old]\n---\n" + (retry ? "Latest" : "Original"),
          ).toString("base64"),
        });
      return Response.json(
        {},
        {
          status:
            calls.filter((c) => c.method === "PUT").length === 1 ? 409 : 200,
        },
      );
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("binds independent Yes/No choices to the saved message across edits and duplicate updates", async () => {
  expect((await submit(request())).ok).toBe(true);
  await submit(request());
  expect(calls.map((c) => c.method)).toEqual(["sendMessage"]);
  expect(calls[0].data.text).toContain("New tag · learning");
  const markup = (i: number) =>
    (
      calls[i].data.reply_markup as {
        inline_keyboard: { callback_data: string }[][];
      }
    ).inline_keyboard;
  expect(markup(0).map((row) => row.map((b) => b.callback_data))).toEqual([
    [callback("0:yes").data, callback("0:no").data],
    [callback("1:yes").data, callback("1:no").data],
  ]);
  await handleTagButton(callback("0:no"));
  expect(markup(1)).toEqual([markup(0)[1]]);
  await handleTagButton(callback("0:yes"));
  expect(calls.some((c) => c.method === "PUT")).toBe(false);
  await handleTagButton(callback("1:yes"));
  await handleTagButton(callback("1:yes"));
  const puts = calls.filter((c) => c.method === "PUT");
  expect(puts.map((p) => p.data.sha)).toEqual(["old", "new"]);
  expect(Buffer.from(String(puts[1].data.content), "base64").toString()).toBe(
    "---\ntags: [old, learning]\n---\nLatest",
  );
  expect(markup(calls.length - 2)).toEqual([]);
  expect(calls.at(-2)?.data.text).toContain("✓ Added learning");
  expect(calls.at(-2)?.data.text).toContain("✗ Skipped ai-usage");
});
it("rejects an untrusted worker, foreign sender, forwarded message and invented button", async () => {
  expect((await submit(request("bad"))).status).toBe(403);
  expect(calls).toHaveLength(0);
  await submit(request());
  const q = callback("0:yes");
  await handleTagButton({ ...q, from: { id: 9 } });
  await handleTagButton({ ...q, message: { ...q.message, message_id: 999 } });
  await handleTagButton({
    ...q,
    message: { ...q.message, chat: { type: "group", id: 12 } },
  });
  await handleTagButton(callback("8:yes"));
  expect(calls.slice(1).every((c) => c.method === "answerCallbackQuery")).toBe(
    true,
  );
  expect(store.setJSON).toHaveBeenCalledTimes(2);
});
it("preserves the body and existing frontmatter, and is idempotent", () => {
  for (const yaml of [
    "title: Hi",
    "tags: []",
    "tags:\n  - other\nsummary: test",
    "tags: [other]",
  ]) {
    const raw = "---\n" + yaml + "\n---\n\nBody\n---\n";
    const result = addTag(raw, "learning");
    expect(result.endsWith("---\n\nBody\n---\n")).toBe(true);
    const before = parse(yaml);
    expect(parse(result.split("---")[1])).toEqual({
      ...before,
      tags: [...(before.tags ?? []), "learning"],
    });
    expect(addTag(result, "learning")).toBe(result);
  }
  expect(() => addTag("---\ndraft: true\n---\nHi", "ai")).toThrow();
  expect(() => addTag("---\ntitle: Hi\n---\nHi", "invalid tag")).toThrow();
});

it("preserves every other field on the site's actual taggable Markdown files", async () => {
  const { globSync, readFileSync } = await import("node:fs");
  for (const path of globSync(
    "posts/{blog,weeknotes,digital-garden,poetry,notes}/**/*.{md,mdx}",
  )) {
    const raw = readFileSync(path, "utf8");
    const [_, header, ...rest] = raw.split(/^---\s*$/m);
    const before = parse(header);
    if (before.draft) continue;
    const updated = addTag(raw, "test-tag");
    const [prefix, after, ...body] = updated.split(/^---\s*$/m);
    expect([prefix, ...body], path).toEqual([_, ...rest]);
    expect(parse(after), path).toEqual({
      ...before,
      tags: [...(before.tags ?? []), "test-tag"],
    });
  }
});

const reply = (text: string) => ({
  text,
  from: { id: 12 },
  message_id: 46,
  date: 1,
  chat: { id: 12, type: "private" },
  reply_to_message: {
    from: { id: 30, is_bot: true },
    text: "Tag review\nArticle",
    date: 1,
    message_id: 45,
  },
});

it("only applies complete, unambiguous replies to the matching private review", async () => {
  await submit(request());
  for (const text of ["+1 -1", "+1 -3", "???", "+1 maybe", ""]) {
    expect(await handleTagReply(reply(text))).toBe(true);
  }
  expect(
    await handleTagReply({ ...reply("+1"), reply_to_message: undefined }),
  ).toBe(true);
  expect(
    await handleTagReply({
      ...reply("A real note"),
      reply_to_message: undefined,
    }),
  ).toBe(false);
  expect(await handleTagReply({ ...reply("+1"), from: { id: 999 } })).toBe(
    true,
  );
  expect(calls.some((c) => c.method === "PUT")).toBe(false);
  expect(await handleTagReply(reply("+1 -2"))).toBe(true);
  const edits = calls.filter((c) => c.method === "editMessageText");
  expect(edits[0].data.text).toContain("✓ Added ai-usage");
  expect(edits[0].data.text).toContain("✗ Skipped learning");
  const writes = calls.filter((c) => c.method === "PUT");
  expect(
    Buffer.from(String(writes.at(-1)?.data.content), "base64").toString(),
  ).toContain("[old, ai-usage]");
});
it("keeps stable numbers, handles bulk exceptions and leaves trial content untouched", async () => {
  expect(Array.from(parseVotes("+all -2", 2)!.entries())).toEqual([
    [1, "no"],
    [0, "yes"],
  ]);
  await submit(request());
  const r = saved as Review;
  r.trial = true;
  r.title = "a".repeat(2201) + " last sentence";
  expect(reviewMessage(r).text).toContain("last sentence");
  await handleTagReply(reply("−1"));
  expect(calls.at(-1)?.data.text).toContain("2. New tag · learning");
  await handleTagReply(reply("+all"));
  expect(calls.at(-1)?.data.text).toContain("Trial complete");
  expect(calls.some((c) => c.method === "PUT")).toBe(false);
});

it("routes a Beeper trial through the actual webhook without publishing a note", async () => {
  const { default: webhook } =
    await import("../netlify/functions/telegram-webhook.mts");
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "test-secret");
  await submit(request());
  (saved as Review).trial = true;
  const message = reply("+1 -2");
  const req = new Request("https://example.org/api/telegram-webhook", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": "test-secret" },
    body: JSON.stringify({ message }),
  });
  expect(await (await webhook(req)).json()).toEqual({
    ok: true,
    skipped: "tag review",
  });
  expect(calls.map((c) => c.method)).toEqual([
    "sendMessage",
    "editMessageText",
  ]);
  expect(calls[1].data.text).toContain("Trial complete");
});
