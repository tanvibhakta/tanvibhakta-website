import { getStore } from "@netlify/blobs";
import { addTag, choose, reviewMessage, type Review } from "./tag-review";
import { createGitHub } from "./github-commit";

export function reviews() {
  return getStore({
    name:
      "tag-reviews-" +
      (process.env.NOTES_BRANCH || "main").replace(/[^a-zA-Z0-9_-]/g, "-"),
    consistency: "strong",
  });
}

export async function telegram(method: string, body: object) {
  const res = await fetch(
    "https://api.telegram.org/bot" +
      process.env.TELEGRAM_BOT_TOKEN +
      "/" +
      method,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  const reply = await res.json();
  if (!reply.ok && !reply.description?.includes("message is not modified"))
    throw new Error("Telegram " + method + " failed (" + res.status + ")");
  return reply.result;
}

interface Callback {
  id: string;
  from: { id: number };
  message?: { chat: { id: number; type: string }; message_id: number };
  data?: string;
}

export async function handleTagButton(query: Callback) {
  const owner = process.env.TELEGRAM_ALLOWED_USER_ID;
  const message = query.message;
  const match = /^tag:([a-f0-9]{32}):(\d+):(yes|no)$/.exec(query.data ?? "");
  const ack = async (text: string) =>
    telegram("answerCallbackQuery", {
      callback_query_id: query.id,
      text,
    }).catch(() => {});
  if (
    !owner ||
    String(query.from.id) !== owner ||
    message?.chat.type !== "private" ||
    String(message.chat.id) !== owner ||
    !match
  ) {
    return ack("Unavailable");
  }
  const [, key, position, answer] = match;
  const index = Number(position);
  try {
    const store = reviews();
    const entry = await store.getWithMetadata(key, { type: "json" });
    const review: Review = entry?.data;
    if (
      !entry ||
      review.messageId !== message.message_id ||
      !review.choices[index]
    )
      return await ack("Review expired");
    const choice = review.choices[index];
    const changed = choose(review, index, answer as "yes" | "no");
    if (changed) {
      if (answer === "yes") {
        const gh = createGitHub({
          repo: process.env.GITHUB_REPO ?? "",
          token: process.env.GITHUB_TOKEN ?? "",
        });
        await gh.updateFile(
          review.source,
          process.env.NOTES_BRANCH || "main",
          "tags: add " + choice.tag + " via Telegram",
          (text) => addTag(text, choice.tag),
        );
      }
      const result = await store.setJSON(key, review, {
        onlyIfMatch: entry.etag,
      });
      if (!result.modified) throw new Error("Review changed");
    }
    await telegram("editMessageText", {
      chat_id: owner,
      message_id: message.message_id,
      ...reviewMessage(review),
    });
    await ack((choice.decision === "yes" ? "Added " : "Skipped ") + choice.tag);
  } catch {
    // Keep the keyboard usable. Retrying an approved tag is idempotent.
    console.error("Tag review failed", key);
    await ack("Couldn't finish. Tap again to retry.");
  }
}
