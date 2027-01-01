import { createHash } from "node:crypto";
import { parseDocument, isSeq } from "yaml";
import { TAG_SLUG_PATTERN } from "./tag-slug";

export interface Choice {
  tag: string;
  kind: "existing" | "new" | "possible";
  decision?: "yes" | "no";
}

export interface Review {
  source: string;
  href: string;
  title: string;
  choices: Choice[];
  messageId?: number;
  trial?: boolean;
}

export const reviewId = (source: string) =>
  createHash("sha256").update(source).digest("hex").slice(0, 32);

export function reviewMessage(review: Review) {
  const lines = [
    review.trial
      ? "Tag review · Trial only. Nothing will be published."
      : "Tag review",
    "",
    review.title,
    "https://tanvibhakta.in" + review.href,
    "",
  ];
  const keyboard = [];
  for (const [index, choice] of review.choices.entries()) {
    const { tag, kind, decision } = choice;
    const label =
      kind === "new"
        ? "New tag"
        : kind === "possible"
          ? "Possible match"
          : "Existing tag";
    const yes = review.trial ? "✓ Yes" : "✓ Added";
    const state =
      decision === "yes" ? yes : decision === "no" ? "✗ Skipped" : label;
    lines.push(`${index + 1}. ${state}${decision ? " " : " · "}${tag}`);
    if (!decision) {
      const prefix = "tag:" + reviewId(review.source) + ":" + index + ":";
      keyboard.push([
        { text: "Yes · " + tag, callback_data: prefix + "yes" },
        { text: "No · " + tag, callback_data: prefix + "no" },
      ]);
    }
  }
  if (keyboard.length) {
    const [first, second] = review.choices.flatMap((choice, i) =>
      choice.decision ? [] : [i + 1],
    );
    const example = second
      ? `+${first} -${second} to accept ${first} and skip ${second}`
      : `+${first} to accept or -${first} to skip`;
    lines.push("", "Reply here with " + example + ".");
    if (second) lines.push("+all accepts all remaining tags. -all skips them.");
  } else if (review.trial)
    lines.push("", "Trial complete. No changes saved to the site.");
  return {
    text: lines.join("\n"),
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: keyboard },
  };
}

// Parse the entire reply before applying anything. The numbers never
// move, even after a button or a previous reply has resolved a choice.
export function parseVotes(text: string, count: number) {
  const votes = new Map<number, "yes" | "no">();
  let rest: "yes" | "no" | undefined;
  for (const token of text
    .trim()
    .toLowerCase()
    .split(/[\s,]+/)) {
    const match = /^([+−-])(all|[1-9]\d*)$/.exec(token);
    if (!match) return null;
    const answer = match[1] === "+" ? "yes" : "no";
    if (match[2] === "all") {
      if (rest) return null;
      rest = answer;
    } else {
      const index = Number(match[2]) - 1;
      if (index >= count || votes.has(index)) return null;
      votes.set(index, answer);
    }
  }
  if (rest)
    for (let i = 0; i < count; i++) if (!votes.has(i)) votes.set(i, rest);
  return votes;
}

// Telegram can send an older copy of the keyboard after a quick second tap.
// Resolve the button against the saved review, never against message text.
export function choose(review: Review, index: number, decision: "yes" | "no") {
  const choice = review.choices[index];
  if (!choice || choice.decision) return false;
  choice.decision = decision;
  return true;
}

// Replace just the YAML sequence. Serializing the entire document can
// change dates, multiline descriptions, comments or the Markdown body.
export function addTag(markdown: string, tag: string) {
  if (!TAG_SLUG_PATTERN.test(tag)) throw new Error("Invalid tag");
  const match = /^---\r?\n([\s\S]*?)^---\s*$/m.exec(markdown);
  if (!match || match.index !== 0) throw new Error("Missing frontmatter");
  const yaml = match[1],
    doc = parseDocument(yaml);
  if (doc.errors.length || doc.get("draft"))
    throw new Error("Invalid or unpublished post");
  const tags = doc.get("tags", true);
  const newline = markdown.startsWith("---\r") ? "\r\n" : "\n";
  // Quote strings which YAML would otherwise turn into numbers or booleans.
  const value =
    typeof parseDocument(tag).toJS() === "string" ? tag : JSON.stringify(tag);
  const start = 3 + newline.length;
  if (!tags) {
    const pos = start + yaml.length;
    return (
      markdown.slice(0, pos) +
      "tags:" +
      newline +
      "  - " +
      value +
      newline +
      markdown.slice(pos)
    );
  }
  if (!isSeq(tags) || !tags.range) throw new Error("Expected tags array");
  if (tags.toJSON().includes(tag)) return markdown;
  if (tags.flow) {
    const pos = start + tags.range[1] - 1;
    return (
      markdown.slice(0, pos) +
      (tags.items.length ? ", " : "") +
      value +
      markdown.slice(pos)
    );
  }
  const pos = start + tags.range[1];
  const indent = tags.range[0] - yaml.lastIndexOf("\n", tags.range[0]) - 1;
  return (
    markdown.slice(0, pos) +
    " ".repeat(indent) +
    "- " +
    value +
    newline +
    markdown.slice(pos)
  );
}
