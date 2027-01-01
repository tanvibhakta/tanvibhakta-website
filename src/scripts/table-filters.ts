const CHIP =
  "rounded-full border px-3 py-0.5 text-sm [font-variant:small-caps] tracking-wide transition-colors cursor-pointer";
const CHIP_OFF = "border-stone-300 text-stone-600 hover:border-stone-500";
const CHIP_ON = "border-stone-800 bg-stone-800 text-stone-50";

const valuesOf = (text: string) =>
  text
    .replace(/\([^)]*\)/g, "")
    .split(/[,/]/)
    .map((v) => v.trim())
    .filter((v) => v && v !== "—" && v !== "-");

// A row with multiple values takes the earliest matching priority, so a
// repeat wish stays with the active wishes even if it was fulfilled once.
export function filterPriority(col: number, order?: string) {
  if (col < 0 || !order) return;
  const values = valuesOf(order);
  function rank(row: HTMLTableRowElement) {
    const cell = valuesOf(row.cells[col]?.textContent ?? "");
    const index = values.findIndex((value) => cell.includes(value));
    return index < 0 ? values.length : index;
  }
  return (a: HTMLTableRowElement, b: HTMLTableRowElement) => rank(a) - rank(b);
}

// Keep each heading and its prose (e.g. a shopping tip after the table)
// together when a filter hides the last matching row in that section.
function groupTables(wrap: HTMLElement) {
  const groups: HTMLElement[] = [];
  for (const child of [...wrap.children]) {
    if (!groups.length || child.matches("h2")) {
      const section = document.createElement("section");
      child.before(section);
      groups.push(section);
    }
    groups.at(-1)?.append(child);
  }
  return groups;
}

export function addTableFilters(
  wrap: HTMLElement,
  labels: string[],
  col: number,
  selectCol: number,
) {
  const groupLabel = wrap.dataset.group;
  const groups = groupLabel ? groupTables(wrap) : [wrap];
  const entries = groups.flatMap((group) => {
    const heading = group.querySelector("h2")?.cloneNode(true) as
      HTMLElement | undefined;
    heading?.querySelector(".anchor-link")?.remove();
    const name = heading?.textContent?.trim() ?? "";
    return [...group.querySelectorAll<HTMLTableRowElement>("tbody tr")].map(
      (row) => {
        return {
          row,
          chips: valuesOf(row.cells[col]?.textContent ?? "").map((v) =>
            v.toLowerCase(),
          ),
          types: valuesOf(row.cells[selectCol]?.textContent ?? ""),
          name,
        };
      },
    );
  });

  const controls = document.createElement("div");
  controls.className = "mb-3 flex flex-col gap-2";

  const bar = document.createElement("div");
  bar.className = "flex flex-wrap gap-2 @max-sm:grid @max-sm:grid-cols-2";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", `Filter by ${labels[col]}`);
  controls.append(bar);

  function countsFor(matches: typeof entries) {
    const counts = new Map<string, number>();
    for (const entry of matches) {
      for (const value of ["", ...entry.chips])
        counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return counts;
  }

  // Keep the chips in a stable order even as the dropdown narrows their counts.
  const values = [...countsFor(entries)].sort((a, b) => b[1] - a[1]);
  let current = "";
  const chips = values.map(([value]) => {
    const chip = document.createElement("button");
    chip.type = "button";
    const title = value
      ? value.charAt(0).toUpperCase() + value.slice(1)
      : "All";
    chip.addEventListener("click", () => {
      current = value;
      update();
    });
    bar.append(chip);
    return { chip, value, title };
  });

  const dropdowns = document.createElement("div");
  dropdowns.className = "flex flex-col gap-2 @md:flex-row @md:flex-wrap";

  function dropdown(label: string, values: string[]) {
    const select = document.createElement("select");
    select.className =
      "rounded-full border-stone-300 bg-transparent py-0.5 pl-3 text-sm text-stone-700 cursor-pointer focus:border-stone-600 focus:ring-stone-600";
    select.setAttribute("aria-label", `Filter by ${label}`);
    const options = new Set(values.filter(Boolean));
    const sorted = [...options].sort((a, b) => a.localeCompare(b));
    for (const value of ["", ...sorted]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value || `All ${label.toLowerCase()}s`;
      select.append(option);
    }
    select.addEventListener("change", update);
    dropdowns.append(select);
    return select;
  }

  const groupSelect = groupLabel
    ? dropdown(
        groupLabel,
        entries.map((entry) => entry.name),
      )
    : null;
  const select =
    selectCol >= 0
      ? dropdown(
          labels[selectCol],
          entries.flatMap((entry) => entry.types),
        )
      : null;

  if (dropdowns.childElementCount) controls.append(dropdowns);

  const message = document.createElement("div");
  message.setAttribute("role", "status");
  wrap.prepend(controls, message);

  function update() {
    const matches = entries.filter(
      ({ name, types }) =>
        (!groupSelect?.value || name === groupSelect.value) &&
        (!select?.value || types.includes(select.value)),
    );
    const matchingRows = new Set(matches);
    for (const entry of entries) {
      entry.row.hidden =
        !matchingRows.has(entry) ||
        (!!current && !entry.chips.includes(current));
    }
    if (groupLabel) {
      for (const group of groups)
        group.hidden = !group.querySelector("tbody tr:not([hidden])");
    }
    const counts = countsFor(matches);
    for (const { chip, value, title } of chips) {
      chip.textContent = `${title} ${counts.get(value) ?? 0}`;
      chip.className = `${CHIP} ${current === value ? CHIP_ON : CHIP_OFF}`;
      chip.setAttribute("aria-pressed", String(current === value));
    }
    const count = counts.get(current) ?? 0;
    message.className = count ? "sr-only" : "mb-4 text-sm text-stone-600";
    message.textContent = count
      ? `${count} ${count === 1 ? "match" : "matches"}`
      : "No matches. Try clearing a filter.";
  }

  update();
}
