// The /search page: results for ?q=, updated as you type, with collection
// chips (?in=blog&in=notes) narrowing them. The query and chips live in the
// URL, so a search can be linked to and survives a reload.
import { loadSearch } from "./search-client";

const form = document.querySelector<HTMLFormElement>("#search-page")!;
const input = form.querySelector<HTMLInputElement>('input[name="q"]')!;
const boxes = [...form.querySelectorAll<HTMLInputElement>('input[name="in"]')];
const status = document.querySelector<HTMLElement>("#search-status")!;
const list = document.querySelector<HTMLElement>("#search-page-results")!;

const params = new URLSearchParams(location.search);
input.value = params.get("q") ?? "";
for (const box of boxes) box.checked = params.getAll("in").includes(box.value);

async function run() {
  const query = input.value.trim();
  const chosen = boxes.filter((box) => box.checked).map((box) => box.value);

  const next = new URLSearchParams();
  if (query) next.set("q", query);
  for (const value of chosen) next.append("in", value);
  history.replaceState(null, "", next.size ? `?${next}` : location.pathname);

  const engine = await loadSearch();
  // The index may have loaded after more typing.
  if (input.value.trim() !== query) return;

  const hits = query ? engine.find(query) : [];
  // Each chip counts its collection's matches, whether or not it's checked.
  for (const box of boxes) {
    const count = hits.filter((h) => h.doc.collection === box.value).length;
    form.querySelector(`[data-count="${box.value}"]`)!.textContent = query
      ? ` ${count}`
      : "";
  }

  const shown = chosen.length
    ? hits.filter((hit) => chosen.includes(hit.doc.collection))
    : hits;
  list.replaceChildren(...shown.map((hit) => engine.render(hit, query)));
  status.textContent = !query
    ? ""
    : shown.length === 0
      ? `Nothing found for “${query}”.`
      : `${shown.length} ${shown.length === 1 ? "result" : "results"}`;
}

input.addEventListener("input", run);
for (const box of boxes) box.addEventListener("change", run);
// Typing already shows the results; Enter shouldn't reload the page.
form.addEventListener("submit", (event) => event.preventDefault());
if (!input.value) input.focus();
void run();
