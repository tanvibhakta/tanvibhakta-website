import { getStore } from "@netlify/blobs";
import type { TelegramMessage } from "./telegram-note";
import {
  addTag,
  choose,
  parseVotes,
  reviewMessage,
  type Review,
} from "./tag-review";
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
  try {
    const review = await decide(
      key,
      message.message_id,
      (answer === "yes" ? "+" : "-") + (Number(position) + 1),
    );
    const choice = review?.choices[Number(position)];
    if (!choice) return await ack("Review expired");
    await ack(
      review.trial
        ? "Trial recorded"
        : (choice.decision === "yes" ? "Added " : "Skipped ") + choice.tag,
    );
  } catch {
    console.error("Tag review failed", key);
    await ack("Couldn't finish. Tap again to retry.");
  }
}

// A reply must come from the owner in the original private chat. A bare
// decision without Telegram reply metadata is never applied to a guess.
export async function handleTagReply(
  message: TelegramMessage,
): Promise<boolean> {
  const parent = message.reply_to_message;
  const text = message.text?.trim() ?? "";
  const toReview =
    parent?.from?.is_bot && parent.text?.startsWith("Tag review");
  const looksLikeVote =
    /^[+−-]\s*(?:all|\d+)(?:[\s,+−-]+(?:all|\d+))*[.,!]?$/i.test(text);
  if (!toReview && !looksLikeVote && !parent?.from?.is_bot) return false;
  const owner = process.env.TELEGRAM_ALLOWED_USER_ID;
  if (
    !owner ||
    String(message.from?.id) !== owner ||
    message.chat?.type !== "private" ||
    String(message.chat.id) !== owner
  )
    return true;
  const explain = (text: string) =>
    telegram("sendMessage", { chat_id: owner, text }).catch(() => {});
  try {
    const link = parent?.from?.is_bot
      ? await reviews().get("message-" + parent.message_id, { type: "json" })
      : null;
    if (!link || !parent) {
      if (!toReview && !looksLikeVote) return false;
      await explain(
        "Nothing published. Use Reply on a tag review so I know which one you mean.",
      );
    } else if (
      message.forward_origin ||
      !(await decide(link.key, parent.message_id, text))
    ) {
      await explain(
        "Nothing published. Reply to the original review with +1 to accept tag 1 or -1 to skip it.",
      );
    }
  } catch {
    console.error("Tag reply failed");
    await explain(
      "I couldn't finish that review. Please retry on the original message.",
    );
  }
  return true;
}

async function decide(key: string, messageId: number, text: string) {
  const store = reviews();
  const entry = await store.getWithMetadata(key, { type: "json" });
  const review: Review = entry?.data;
  if (!entry || review.messageId !== messageId) return null;
  const votes = parseVotes(text, review.choices.length);
  if (!votes) return null;

  const approved: string[] = [];
  let changed = false;
  for (const [index, decision] of votes) {
    if (!choose(review, index, decision)) continue;
    changed = true;
    if (decision === "yes") approved.push(review.choices[index].tag);
  }
  if (approved.length && !review.trial) {
    const gh = createGitHub({
      repo: process.env.GITHUB_REPO ?? "",
      token: process.env.GITHUB_TOKEN ?? "",
    });
    await gh.updateFile(
      review.source,
      process.env.NOTES_BRANCH || "main",
      "tags: add " + approved.join(", ") + " via Telegram",
      (original) => approved.reduce(addTag, original),
    );
  }
  if (changed) {
    const result = await store.setJSON(key, review, {
      onlyIfMatch: entry.etag,
    });
    if (!result.modified) throw new Error("Review changed");
  }
  await telegram("editMessageText", {
    chat_id: process.env.TELEGRAM_ALLOWED_USER_ID,
    message_id: messageId,
    ...reviewMessage(review),
  });
  return review;
}
