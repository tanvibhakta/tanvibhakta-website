// Behaviour for SearchBox.astro. The magnifying glass is a plain link to
// /search; with JavaScript it instead opens an input over the nav bar, which
// lists the best matches underneath as you type. Enter submits the form —
// an ordinary GET to /search — for the full results.
import { fetchSearchData, loadSearch } from "./search-client";

// How many matches the panel under the bar shows before "see all" — fewer
// on a short screen, down to PANEL_MINIMUM, so the list needn't scroll.
const PANEL_LIMIT = 6;
const PANEL_MINIMUM = 3;
// Gap kept between the panel and the bottom of the screen.
const PANEL_MARGIN = 16;

const opener = document.querySelector<HTMLAnchorElement>("[data-search-open]");
const form = document.querySelector<HTMLFormElement>("[data-search-form]");

if (opener && form) {
  // The bar the box covers; the panel hangs below it.
  const bar = form.parentElement!;
  const input = form.querySelector<HTMLInputElement>("input")!;
  const closer = form.querySelector<HTMLElement>("[data-search-close]")!;
  const panel = bar.querySelector<HTMLElement>("[data-search-panel]")!;
  const list = panel.querySelector<HTMLElement>("[data-search-results]")!;
  const empty = panel.querySelector<HTMLElement>("[data-search-empty]")!;
  const all = panel.querySelector<HTMLAnchorElement>("[data-search-all]")!;

  const isOpen = () => "open" in form.dataset;

  function open() {
    form!.dataset.open = "";
    form!.inert = false;
    opener!.setAttribute("aria-expanded", "true");
    input.focus();
    // Download now, index later: building the index occupies the main
    // thread for a moment, which made the opening animation stutter when
    // the two overlapped. update() indexes sooner if typing starts first.
    void fetchSearchData();
    form!.addEventListener("transitionend", () => void loadSearch(), {
      once: true,
    });
  }

  function close() {
    delete form!.dataset.open;
    form!.inert = true;
    opener!.setAttribute("aria-expanded", "false");
    panel.hidden = true;
    input.value = "";
  }

  async function update() {
    const query = input.value.trim();
    if (!query) {
      panel.hidden = true;
      return;
    }
    const engine = await loadSearch();
    // The index may have loaded after more typing, or after closing.
    if (!isOpen() || input.value.trim() !== query) return;

    const hits = engine.find(query);
    list.replaceChildren(
      ...hits.slice(0, PANEL_LIMIT).map((hit) => engine.render(hit, query)),
    );
    empty.hidden = hits.length > 0;
    all.href = `/search?q=${encodeURIComponent(query)}`;
    all.textContent = `See all ${hits.length} results`;
    // The bar sits at a different height on each page (and wraps onto two
    // rows on phones), so the room below it is measured, not assumed.
    const room = innerHeight - bar.getBoundingClientRect().bottom;
    panel.style.maxHeight = `${Math.max(room - PANEL_MARGIN, 200)}px`;
    panel.hidden = false;

    // Drop rows from the end until the rest fit without scrolling. Showing
    // the "see all" link takes a row's worth of room itself, hence twice.
    for (let pass = 0; pass < 2; pass++) {
      all.hidden = hits.length <= list.children.length;
      while (
        list.scrollHeight > list.clientHeight &&
        list.children.length > PANEL_MINIMUM
      )
        list.lastElementChild!.remove();
    }
  }

  opener.addEventListener("click", (event) => {
    event.preventDefault();
    open();
  });
  closer.addEventListener("click", () => {
    close();
    opener.focus();
  });
  input.addEventListener("input", update);
  bar.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isOpen()) {
      close();
      opener.focus();
    }
  });
  document.addEventListener("click", (event) => {
    if (isOpen() && !bar.contains(event.target as Node)) close();
  });
}
