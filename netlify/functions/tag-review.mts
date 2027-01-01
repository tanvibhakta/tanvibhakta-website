import { timingSafeEqual } from "node:crypto";
import {
  reviewId,
  reviewMessage,
  type Review,
} from "../../src/utils/tag-review";
import { reviews, telegram } from "../../src/utils/review-bot";
import { TAG_SLUG_PATTERN } from "../../src/utils/tag-slug";
import type { SearchData } from "../../src/utils/search";

export const config = { path: "/api/tag-review" };

// Only the home worker can propose tags. It never receives credentials for
// GitHub or Telegram, and cannot choose the recipient, link or button action.
export default async (req: Request) => {
  const key = process.env.TAG_REVIEW_KEY;
  const header = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + key);
  if (
    req.method !== "POST" ||
    !key ||
    header.length !== expected.length ||
    !timingSafeEqual(header, expected)
  )
    return new Response(null, { status: 403 });
  const { source, tags, possible, check } = await req.json();
  const store = reviews();
  if (check) {
    // Verify access without sending a test post to the live chat.
    await store.get("health-check");
    return Response.json({ ok: true });
  }
  if (
    typeof source !== "string" ||
    !Array.isArray(tags) ||
    !tags.length ||
    tags.length > 3 ||
    !tags.every((t) => typeof t === "string" && TAG_SLUG_PATTERN.test(t))
  )
    return new Response(null, { status: 400 });
  const id = reviewId(source);
  const previous: Review | null = await store.get(id, { type: "json" });
  if (previous?.messageId) return Response.json({ ok: true, duplicate: true });
  const res = await fetch("https://tanvibhakta.in/search.json");
  if (!res.ok) throw new Error("Cannot verify published post");
  const { docs }: SearchData = await res.json();
  const post = docs.find((d) => d.source === source);
  if (!post || !post.tags) return new Response(null, { status: 404 });
  const existing = new Set(docs.flatMap((d) => d.tags ?? []));
  const review: Review = {
    source,
    href: post.href,
    title: post.title || post.text,
    choices: [...new Set<string>(tags)]
      .filter((tag) => !post.tags!.includes(tag))
      .map((tag) => ({
        tag,
        kind: !existing.has(tag)
          ? "new"
          : possible === tag
            ? "possible"
            : "existing",
      })),
  };
  if (!review.choices.length) return Response.json({ ok: true });
  const sent = await telegram("sendMessage", {
    chat_id: process.env.TELEGRAM_ALLOWED_USER_ID,
    ...reviewMessage(review),
  });
  review.messageId = sent.message_id;
  await store.setJSON(id, review);
  await store.setJSON("message-" + review.messageId, { key: id });
  return Response.json({ ok: true });
};
