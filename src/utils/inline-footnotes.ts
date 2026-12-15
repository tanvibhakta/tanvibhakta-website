/**
 * Footnotes that open under the paragraph citing them, so reading one never
 * scrolls the page away and back.
 *
 * Why custom: nothing in the unified ecosystem does this. The closest
 * library, littlefoot.js, opens footnotes in a popover beside the number
 * rather than in the text flow.
 *
 * Works on the markup Astro's GFM footnotes already produce, in the browser.
 * The built HTML is unchanged, so feeds (which link to the bottom list),
 * search and word counts don't see the copies, and without JavaScript the
 * number still jumps to the list at the bottom.
 *
 * The page never scrolls to reveal a copy: content above the copy stays put
 * and only what follows it moves down. When the copy lands off-screen (a
 * long paragraph on a phone), the number's open style shows the click
 * worked.
 */

const BOX_ATTR = "data-footnote-inline";

/**
 * Opens or closes the copy of `ref`'s footnote. Returns false when the
 * footnote can't be found, so the caller lets the link jump as usual.
 */
export function toggleInlineFootnote(ref: HTMLAnchorElement): boolean {
  const doc = ref.ownerDocument;
  const boxId = `inline-${ref.id}`;

  const open = doc.getElementById(boxId);
  if (open) {
    open.remove();
    ref.setAttribute("aria-expanded", "false");
    ref.removeAttribute("aria-controls");
    return true;
  }

  const footnote = findFootnote(ref);
  if (!footnote) return false;

  const box = doc.createElement("aside");
  box.id = boxId;
  box.setAttribute(BOX_ATTR, "");
  box.setAttribute("aria-label", `Footnote ${ref.textContent}`);
  box.className =
    "my-3 ml-6 text-[0.875em] text-stone-600 [&>:first-child]:mt-0 [&>:last-child]:mb-0";

  for (const child of footnote.children) box.append(child.cloneNode(true));
  box
    .querySelectorAll("[data-footnote-backref], .anchor-link")
    .forEach((el) => el.remove());
  box.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));

  const number = doc.createElement("sup");
  number.textContent = ref.textContent;
  (box.firstElementChild ?? box).prepend(number, " ");

  // In a list item the copy goes at the end of the item, so the list's
  // numbering and bullets stay intact; elsewhere, after the paragraph.
  const item = ref.closest("li");
  const paragraph = ref.closest("p");
  if (item) item.append(box);
  else if (paragraph) paragraph.after(box);
  else (ref.parentElement ?? ref).after(box);

  ref.setAttribute("aria-expanded", "true");
  ref.setAttribute("aria-controls", boxId);
  return true;
}

/**
 * The footnote list item `ref` points at. Looked up from the nearest
 * ancestor that holds a footnotes section, not by document id: on a page
 * listing several notes, each numbers its footnotes from 1, so the same id
 * appears once per note.
 */
function findFootnote(ref: HTMLAnchorElement): Element | null {
  const id = decodeURIComponent(ref.getAttribute("href")?.slice(1) ?? "");
  for (let el = ref.parentElement; el; el = el.parentElement) {
    const items = el.querySelectorAll("section[data-footnotes] li[id]");
    for (const item of items) if (item.id === id) return item;
  }
  return null;
}
