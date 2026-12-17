// Clicking a footnote number opens the footnote under its paragraph instead
// of jumping to the list at the bottom (see src/utils/inline-footnotes.ts).
// Modified clicks (new tab, etc.) keep the link's own behaviour.
import { toggleInlineFootnote } from "../utils/inline-footnotes";

document.addEventListener("click", (event) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey) return;
  if (event.shiftKey || event.altKey) return;
  const target = event.target as Element;
  const ref = target.closest<HTMLAnchorElement>("a[data-footnote-ref]");
  if (ref && toggleInlineFootnote(ref)) event.preventDefault();
});
