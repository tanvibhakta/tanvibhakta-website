// The /search page: results for ?q=, updated as you type, with a collection
// filter (?in=blog) narrowing them and a sort order (?sort=newest). All three
// live in the URL, so a search can be linked to and survives a reload.
import type { SortOrder } from "../utils/search";
import { loadSearch } from "./search-client";

const form = document.querySelector<HTMLFormElement>("#search-page")!;
const input = form.querySelector<HTMLInputElement>('input[name="q"]')!;
const controls = form.querySelector<HTMLElement>("[data-search-controls]")!;
// One radio per collection, plus "All", whose value is empty.
const radios = [...form.querySelectorAll<HTMLInputElement>('input[name="in"]')];
// One button for the sort order, holding an icon per order; only the current
// order's icon is shown, and a click moves on to the next.
const sortButton = form.querySelector<HTMLElement>("[data-search-sort]")!;
const sortIcons = [...sortButton.querySelectorAll<HTMLElement>("[data-order]")];
const status = document.querySelector<HTMLElement>("#search-status")!;
const list = document.querySelector<HTMLElement>("#search-page-results")!;

const params = new URLSearchParams(location.search);
input.value = params.get("q") ?? "";
for (const radio of radios)
  radio.checked = radio.value === (params.get("in") ?? "");

// Position in sortIcons of the current order; an unknown ?sort= is best match.
let sortAt = Math.max(
  0,
  sortIcons.findIndex((icon) => icon.dataset.order === params.get("sort")),
);

function showSort() {
  sortIcons.forEach((icon, at) => (icon.hidden = at !== sortAt));
  const label = `Sorted by: ${sortIcons[sortAt].dataset.label}`;
  sortButton.title = label;
  sortButton.setAttribute("aria-label", label);
}
showSort();

async function run() {
  const query = input.value.trim();
  const chosen = radios.find((radio) => radio.checked)?.value ?? "";
  const order = sortIcons[sortAt].dataset.order as SortOrder;

  const next = new URLSearchParams();
  if (query) next.set("q", query);
  if (chosen) next.set("in", chosen);
  if (order) next.set("sort", order);
  history.replaceState(null, "", next.size ? `?${next}` : location.pathname);

  const engine = await loadSearch();
  // The index may have loaded after more typing.
  if (input.value.trim() !== query) return;

  const hits = query ? engine.find(query) : [];
  // Each collection shows how many matches it has, whether or not it is the
  // chosen one. A collection with none is hidden — unless it is chosen, so
  // there is still something to see and switch away from.
  for (const radio of radios) {
    if (!radio.value) continue;
    const count = hits.filter((h) => h.doc.collection === radio.value).length;
    const label = radio.closest("label")!;
    label.querySelector("[data-count]")!.textContent = ` ${count}`;
    label.hidden = count === 0 && !radio.checked;
  }
  controls.hidden = hits.length === 0;

  const shown = engine.sort(
    chosen ? hits.filter((hit) => hit.doc.collection === chosen) : hits,
    order,
  );
  list.replaceChildren(...shown.map((hit) => engine.render(hit, query)));
  status.textContent = !query
    ? ""
    : shown.length === 0
      ? `Nothing found for “${query}”.`
      : `${shown.length} ${shown.length === 1 ? "result" : "results"}`;
}

input.addEventListener("input", run);
for (const radio of radios) radio.addEventListener("change", run);
sortButton.addEventListener("click", () => {
  sortAt = (sortAt + 1) % sortIcons.length;
  showSort();
  void run();
});
// Typing already shows the results; Enter shouldn't reload the page.
form.addEventListener("submit", (event) => event.preventDefault());
if (!input.value) input.focus();
void run();
