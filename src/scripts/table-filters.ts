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

const sortValue = (cell: HTMLTableCellElement) =>
  cell.dataset.sortValue ?? cell.textContent;

export function compareTableRows(
  col: number,
  dir: 1 | -1,
  filterCol: number,
  priority: ReturnType<typeof filterPriority>,
) {
  return (a: HTMLTableRowElement, b: HTMLTableRowElement) => {
    // Keep each priority together unless the filter itself is reversed.
    if (priority) {
      const byPriority = priority(a, b);
      if (col === filterCol) return dir * byPriority;
      if (byPriority) return byPriority;
    }
    // Missing dates stay below known dates in either direction.
    const empty =
      Number(a.cells[col].hasAttribute("data-empty")) -
      Number(b.cells[col].hasAttribute("data-empty"));
    if (empty) return empty;
    return (
      dir *
      sortValue(a.cells[col]).localeCompare(
        sortValue(b.cells[col]),
        undefined,
        { numeric: true, sensitivity: "base" },
      )
    );
  };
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
  controls.className =
    "mb-3 flex items-center gap-x-3 text-sm text-stone-600 @lg:gap-x-5";

  const bar = document.createElement("div");
  bar.className = "flex flex-wrap items-center gap-x-3 gap-y-1 @lg:gap-x-4";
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
    chip.className =
      "group cursor-pointer whitespace-nowrap py-1.5 hover:text-stone-900 aria-pressed:text-stone-900 focus-visible:outline-primary";
    const label = document.createElement("span");
    label.className = "underline-offset-4 group-aria-pressed:underline";
    label.textContent = title;
    const count = document.createElement("span");
    count.className = "text-xs text-stone-500 tabular-nums";
    chip.append(label, " ", count);
    chip.addEventListener("click", () => {
      current = value;
      update();
    });
    bar.append(chip);
    return { chip, value, title, count };
  });

  function makeSelect(label: string) {
    const select = document.createElement("select");
    select.className =
      "field-sizing-content min-w-0 max-w-full truncate cursor-pointer border-0 bg-transparent bg-right py-1.5 pr-5 pl-0 text-sm text-stone-700 focus:ring-stone-600";
    select.setAttribute("aria-label", `Filter by ${label}`);
    controls.append(select);
    return select;
  }

  // In narrow tables the same choices fit in one native control. Both
  // presentations share the current value across resizes.
  const compact = groupLabel || selectCol >= 0 ? makeSelect(labels[col]) : null;
  if (compact) {
    bar.classList.add("@max-[34rem]:hidden");
    compact.classList.add("@min-[34rem]:hidden");
    for (const { value } of chips) {
      const option = document.createElement("option");
      option.value = value;
      compact.append(option);
    }
    compact.addEventListener("change", () => {
      current = compact.value;
      update();
    });
  }

  function dropdown(label: string, values: string[]) {
    const select = makeSelect(label);
    const options = new Set(values.filter(Boolean));
    const sorted = [...options].sort((a, b) => a.localeCompare(b));
    for (const value of ["", ...sorted]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value || `All ${label.toLowerCase()}s`;
      select.append(option);
    }
    select.addEventListener("change", update);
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
    for (const [i, { chip, value, title, count }] of chips.entries()) {
      count.textContent = String(counts.get(value) ?? 0);
      if (compact)
        compact.options[i].textContent =
          `${value ? title : labels[col]} (${count.textContent})`;
      chip.setAttribute("aria-pressed", String(current === value));
    }
    if (compact) compact.value = current;
    const count = counts.get(current) ?? 0;
    message.className = count ? "sr-only" : "mb-4 text-sm text-stone-600";
    message.textContent = count
      ? `${count} ${count === 1 ? "match" : "matches"}`
      : "No matches. Try clearing a filter.";
  }

  update();
}
