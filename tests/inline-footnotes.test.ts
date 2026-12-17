// @vitest-environment happy-dom
import { beforeEach, describe, expect, test } from "vitest";
import { toggleInlineFootnote } from "../src/utils/inline-footnotes";

// The markup Astro's GFM footnotes produce, trimmed: refs are numbered in
// citation order, so fn-5 can display as "2", and a footnote cited twice
// gets a second ref id with a "-2" suffix.
const footnotes = (n = "") => `
  <section data-footnotes class="footnotes">
    <h2 id="footnote-label${n}">Footnotes</h2>
    <ol>
      <li id="user-content-fn-1">
        <p id="p-9${n}">First note${n} with <a href="https://example.com">a link</a>. <a href="#user-content-fnref-1" data-footnote-backref>↩</a><a href="#p-9" class="anchor-link"> #</a></p>
      </li>
      <li id="user-content-fn-5">
        <p id="p-10${n}">Fifth note.</p>
      </li>
    </ol>
  </section>`;

const ref = (id: string, target: string, label: string) =>
  `<sup><a href="#user-content-${target}" id="user-content-${id}" data-footnote-ref>${label}</a></sup>`;

const $ = (id: string) => document.getElementById(id)!;
const refEl = (id: string) => $(`user-content-${id}`) as HTMLAnchorElement;

beforeEach(() => {
  document.body.innerHTML = `
    <main class="prose">
      <p id="para">A claim${ref("fnref-1", "fn-1", "1")} and more text.</p>
      <p id="after">Next paragraph.</p>
      <ol><li id="item"><p>A step${ref("fnref-5", "fn-5", "2")}.</p><p>More of the step.</p></li></ol>
      <p id="again">Cited again${ref("fnref-1-2", "fn-1", "1")}.</p>
      ${footnotes()}
    </main>`;
});

describe("toggleInlineFootnote", () => {
  test("opens the footnote's text right after the citing paragraph", () => {
    expect(toggleInlineFootnote(refEl("fnref-1"))).toBe(true);
    const box = $("para").nextElementSibling!;
    expect(box.hasAttribute("data-footnote-inline")).toBe(true);
    expect(box.textContent).toContain("First note with a link.");
    expect(box.nextElementSibling!.id).toBe("after");
  });

  test("the copy starts with the displayed number, keeps links, drops the back-arrow, the # link and ids", () => {
    toggleInlineFootnote(refEl("fnref-1"));
    const box = $("para").nextElementSibling!;
    expect(box.textContent!.trim().startsWith("1")).toBe(true);
    expect(box.querySelector('a[href="https://example.com"]')).not.toBeNull();
    expect(
      box.querySelector("[data-footnote-backref], .anchor-link"),
    ).toBeNull();
    expect(box.querySelector("[id]")).toBeNull();
    expect(box.textContent).not.toContain("↩");
  });

  test("marks the ref as expanded and points it at the box", () => {
    const a = refEl("fnref-1");
    toggleInlineFootnote(a);
    expect(a.getAttribute("aria-expanded")).toBe("true");
    expect($(a.getAttribute("aria-controls")!)).toBe(
      $("para").nextElementSibling,
    );
  });

  test("a second click closes it", () => {
    const a = refEl("fnref-1");
    toggleInlineFootnote(a);
    toggleInlineFootnote(a);
    expect(document.querySelector("[data-footnote-inline]")).toBeNull();
    expect(a.getAttribute("aria-expanded")).toBe("false");
    expect(a.hasAttribute("aria-controls")).toBe(false);
  });

  test("inside a list item, it opens at the end of that item", () => {
    toggleInlineFootnote(refEl("fnref-5"));
    const box = $("item").lastElementChild!;
    expect(box.hasAttribute("data-footnote-inline")).toBe(true);
    expect(box.textContent).toContain("2");
    expect(box.textContent).toContain("Fifth note.");
  });

  test("a footnote cited twice opens under whichever citation was clicked", () => {
    toggleInlineFootnote(refEl("fnref-1-2"));
    expect(
      $("again").nextElementSibling!.hasAttribute("data-footnote-inline"),
    ).toBe(true);
    expect($("para").nextElementSibling!.id).toBe("after");
  });

  test("several footnotes can be open at once", () => {
    toggleInlineFootnote(refEl("fnref-1"));
    toggleInlineFootnote(refEl("fnref-5"));
    expect(document.querySelectorAll("[data-footnote-inline]")).toHaveLength(2);
  });

  test("on a feed of notes, each ref reads its own note's footnotes", () => {
    // Every note numbers its footnotes from 1, so ids repeat across notes.
    document.body.innerHTML = `
      <main class="prose">
        <article><p id="a">Note A${ref("fnref-1", "fn-1", "1")}</p>${footnotes(" A")}</article>
        <article><p id="b">Note B<sup><a href="#user-content-fn-1" id="b-ref" data-footnote-ref>1</a></sup></p>${footnotes(" B")}</article>
      </main>`;
    toggleInlineFootnote($("b-ref") as HTMLAnchorElement);
    expect($("b").nextElementSibling!.textContent).toContain("First note B");
  });

  test("returns false and leaves the page alone when the footnote is missing", () => {
    document.body.innerHTML = `<p>${ref("fnref-9", "fn-9", "9")}</p>`;
    expect(toggleInlineFootnote(refEl("fnref-9"))).toBe(false);
    expect(document.querySelector("[data-footnote-inline]")).toBeNull();
  });
});
