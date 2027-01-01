import { handleTagButton, handleTagReply } from "../../src/utils/review-bot";
import { formatMarkdown } from "../../src/utils/format-markdown";
import { createGitHub } from "../../src/utils/github-commit";
import { toSiteWebp } from "../../src/utils/image-profile";
import { planPhotoNote } from "../../src/utils/photo-note";
import { filenameForSlug } from "../../src/utils/note-slug";
import {
  parentCandidates,
  parentIdFromBotReply,
} from "../../src/utils/note-reply";
import {
  downloadTelegramFile,
  reactToMessage,
} from "../../src/utils/telegram-api";
import {
  buildNote,
  messageImage,
  type MessageImage,
  type TelegramMessage,
} from "../../src/utils/telegram-note";

export const config = { path: "/api/telegram-webhook" };

/**
 * Publishes Telegram DMs sent to the notes bot as entries in posts/notes/.
 *
 * Flow: Telegram POSTs every update here (registered via setWebhook with a
 * secret_token and max_connections=1, so updates — album photos included —
 * arrive one at a time). We verify the secret header, drop anything not
 * from the allowlisted user, convert the message to a note, and commit it
 * via the GitHub API — Netlify then rebuilds the site from that commit
 * like any other push.
 *
 * - Text → one note file (Contents API).
 * - Photo, or an image sent as a file → note + WebP image in one commit
 *   (Git Data API); album photos accumulate in one note. See
 *   docs/plans/2026-10-05-telegram-photo-notes-design.md.
 * - Anything else → skipped, with a reply saying so.
 * - A reply to an earlier message → the new note's `inReplyTo` names that
 *   message's note, so the site threads them. If that note can't be found,
 *   the reply still publishes, standalone, and a text reply says so.
 *
 * A published message gets a 👍 reaction as its confirmation; skips and
 * failures get a text reply, since only words can say why.
 *
 * Commits go to NOTES_BRANCH (default main). Deploy previews set it to the
 * PR branch, so the bot can be pointed at a preview for an end-to-end test
 * without touching production content.
 *
 * Ignored updates still return 200: any other status makes Telegram retry
 * the same update for up to 24h.
 */
export default async (req: Request): Promise<Response> => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (
    !secret ||
    req.headers.get("x-telegram-bot-api-secret-token") !== secret
  ) {
    return new Response("Forbidden", { status: 403 });
  }

  const update = await req.json();
  if (update.callback_query) {
    await handleTagButton(update.callback_query);
    return Response.json({ ok: true });
  }
  const message: TelegramMessage | undefined = update.message;
  if (!message) return skip("not a new message");
  if (String(message.from?.id) !== process.env.TELEGRAM_ALLOWED_USER_ID) {
    return skip("sender not allowlisted");
  }

  // Review commands, including malformed or detached replies, must never
  // go through the default publish-every-text path.
  if (await handleTagReply(message)) return skip("tag review");
  const image = messageImage(message);
  const parent = await resolveParent(message);
  const note = image
    ? null
    : buildNote(message, timeZone(), ownerId(), parent ?? undefined);
  if (!image && !note) {
    await reply(message, "Skipped: only text and images become notes.");
    return skip("unsupported message");
  }

  // Failures ack with 200 + an error reply instead of a 500: a 500 makes
  // Telegram re-deliver for up to 24h, spamming an error reply per retry
  // and risking a surprise late publish after the sender has already
  // resent. Telling the sender and letting them resend keeps one message
  // ↔ one note.
  try {
    if (image) return await publishPhoto(message, image, parent);
    const path = await commitTextNote(note!, message.message_id);
    await confirm(message, parent);
    return Response.json({ ok: true, path });
  } catch (error) {
    console.error("telegram-webhook publish failed:", error);
    await reply(
      message,
      `❌ Not published — ${error instanceof Error ? error.message : "unknown error"}. Nothing was saved; resend the message to retry.`,
    );
    return Response.json({ ok: false, error: "publish failed" });
  }
};

const skip = (reason: string) => Response.json({ ok: true, skipped: reason });

const branch = () => process.env.NOTES_BRANCH || "main";
const timeZone = () => process.env.NOTES_TZ ?? "Asia/Kolkata";
const ownerId = () => Number(process.env.TELEGRAM_ALLOWED_USER_ID);
const github = () =>
  createGitHub({
    repo: process.env.GITHUB_REPO ?? "",
    token: process.env.GITHUB_TOKEN ?? "",
  });

/**
 * Photo → note: download, convert to the site's image profile, then commit
 * the note and image together. Every committed photo gets its own reaction,
 * so each album photo confirms it landed; Telegram redeliveries stay silent.
 */
async function publishPhoto(
  message: TelegramMessage,
  image: MessageImage,
  parent: string | null,
): Promise<Response> {
  const gh = github();
  const plan = await planPhotoNote(
    message,
    timeZone(),
    ownerId(),
    (path) => gh.readFile(path, branch()),
    parent ?? undefined,
  );
  if (plan.kind === "duplicate") return skip("already published");

  const original = await downloadTelegramFile(
    process.env.TELEGRAM_BOT_TOKEN ?? "",
    image,
  );
  let webp: Buffer;
  try {
    webp = await toSiteWebp(original);
  } catch {
    throw new Error("couldn't read that file as an image");
  }
  await gh.commitFiles(
    [
      { path: plan.notePath, content: await formatMarkdown(plan.content) },
      { path: plan.imagePath, content: webp },
    ],
    plan.kind === "create"
      ? "note: publish photo from telegram"
      : "note: add album photo from telegram",
    branch(),
  );
  await confirm(message, plan.kind === "create" ? parent : undefined);
  return Response.json({ ok: true, path: plan.notePath, kind: plan.kind });
}

async function commitTextNote(
  note: { filename: string; content: string },
  messageId: number,
): Promise<string> {
  const gh = github();
  const content = await formatMarkdown(note.content);
  let path = `posts/notes/${note.filename}`;
  if (
    !(await gh.createFile(
      path,
      content,
      "note: publish from telegram",
      branch(),
    ))
  ) {
    // Filename taken (two notes in the same minute, or a Telegram retry
    // after a partial failure). The message_id suffix is deterministic per
    // message, so retries converge instead of multiplying.
    path = `posts/notes/${note.filename.replace(/\.md$/, `-${messageId}.md`)}`;
    if (
      !(await gh.createFile(
        path,
        content,
        "note: publish from telegram",
        branch(),
      ))
    ) {
      throw new Error(`GitHub commit failed: ${path} already exists`);
    }
  }
  return path;
}

/**
 * The parent note's file id when `message` replies to a note, else null.
 * Replying to one of the bot's "Published <link>" confirmations (sent
 * before it switched to reactions) counts as replying to the note it
 * announced. Best-effort: a lookup failure publishes the
 * note standalone rather than not at all.
 */
async function resolveParent(message: TelegramMessage): Promise<string | null> {
  const replied = message.reply_to_message;
  if (!replied) return null;
  try {
    const gh = github();
    const exists = async (path: string) =>
      (await gh.readFile(path, branch())) !== null;
    const fromBot = parentIdFromBotReply(replied);
    if (fromBot && "slug" in fromBot) {
      const listing = await gh.listDir("posts/notes", branch());
      return (
        filenameForSlug(listing, fromBot.slug)?.replace(/\.md$/, "") ?? null
      );
    }
    const paths = fromBot
      ? [`posts/notes/${fromBot.id}.md`]
      : parentCandidates(replied, timeZone(), ownerId());
    for (const path of paths) {
      if (await exists(path))
        return path.split("/").pop()!.replace(/\.md$/, "");
    }
  } catch (error) {
    console.error("telegram-webhook parent lookup failed:", error);
  }
  return null;
}

/**
 * Confirms a publish with a reaction on the sender's message. A reply whose
 * parent couldn't be found published standalone, which a reaction can't
 * convey, so that also gets a text reply. Pass `parent` undefined to skip
 * the orphan check (album photos after the first share the first's parent).
 */
async function confirm(
  message: TelegramMessage,
  parent: string | null | undefined,
): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (token && message.chat) {
    try {
      await reactToMessage(
        token,
        { chatId: message.chat.id, messageId: message.message_id },
        "👍",
      );
    } catch (error) {
      // Publishing succeeded; a lost confirmation is not worth a retry loop.
      console.error("telegram-webhook reaction failed:", error);
    }
  }
  if (message.reply_to_message && parent === null) {
    await reply(
      message,
      "Couldn't find the note you replied to, so it published standalone.",
    );
  }
}

// Text reply to the sender; best-effort, never fails the publish.
async function reply(message: TelegramMessage, text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !message.chat) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: message.chat.id, text }),
    });
  } catch {
    // Publishing succeeded; a lost confirmation is not worth a retry loop.
  }
}
