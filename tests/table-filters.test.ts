// @vitest-environment happy-dom
import { expect, test } from "vitest";
import {
  addTableFilters,
  compareTableRows,
  filterPriority,
} from "../src/scripts/table-filters";

function table(grouped = true) {
  document.body.innerHTML = `<div>
    <h2>Hong Kong<a class="anchor-link"> #</a></h2>
    <table><tbody>
      <tr><td>Peanuts</td><td>Wanted, Fulfilled</td><td>Mule</td></tr>
      <tr><td>Tea</td><td>Wanted</td><td>Mule</td></tr>
    </tbody></table>
    <p>Shopping tip</p>
    <h2>General</h2>
    <table><tbody>
      <tr><td>Soap</td><td>Fulfilled</td><td>Physical gift</td></tr>
    </tbody></table>
  </div>`;
  const wrap = document.querySelector("div")!;
  if (grouped) wrap.dataset.group = "Place";
  const rows = [...wrap.querySelectorAll("tr")];
  addTableFilters(wrap, ["Wish", "Status", "Type"], 1, grouped ? 2 : -1);
  const buttons = [...wrap.querySelectorAll("button")];
  const change = (label: string, value: string) => {
    const select = wrap.querySelector<HTMLSelectElement>(
      `select[aria-label="Filter by ${label}"]`,
    )!;
    select.value = value;
    select.dispatchEvent(new Event("change"));
  };
  return {
    visible: () =>
      rows.filter((r) => !r.hidden).map((r) => r.cells[0].textContent),
    counts: () => buttons.map((b) => b.textContent),
    buttons,
    place: (value: string) => change("Place", value),
    type: (value: string) => change("Type", value),
  };
}

test("place narrows the counts and intersects with the current chip", () => {
  const { buttons, visible, counts, place } = table();
  expect(counts()).toEqual(["All 3", "Wanted 2", "Fulfilled 2"]);
  buttons[2].click();
  expect(visible()).toEqual(["Peanuts", "Soap"]);
  place("Hong Kong");
  expect(counts()).toEqual(["All 2", "Wanted 2", "Fulfilled 1"]);
  expect(visible()).toEqual(["Peanuts"]);
  expect(buttons[2].getAttribute("aria-pressed")).toBe("true");
  buttons[0].click();
  expect(visible()).toEqual(["Peanuts", "Tea"]);
  place("");
  expect(visible()).toHaveLength(3);
});

test("an empty combination can be cleared without losing the place", () => {
  const { buttons, visible, place } = table();
  place("General");
  expect(document.querySelector("p")!.closest("section")!.hidden).toBe(true);
  buttons[1].click();
  expect(visible()).toEqual([]);
  const message = document.querySelector('[role="status"]')!;
  expect(message.textContent).toContain("No matches");
  buttons[0].click();
  expect(visible()).toEqual(["Soap"]);
  expect(message.textContent).toBe("1 match");
});

test("a chip-only table still filters without a place dropdown", () => {
  const { buttons, visible } = table(false);
  expect(document.querySelector("select")).toBeNull();
  buttons[1].click();
  expect(visible()).toEqual(["Peanuts", "Tea"]);
});

test("both dropdowns and the status chip must match the same row", () => {
  const { type, place, visible, buttons, counts } = table();
  type("Physical gift");
  place("Hong Kong");
  expect(visible()).toEqual([]);
  expect(counts()).toEqual(["All 0", "Wanted 0", "Fulfilled 0"]);
  type("Mule");
  buttons[2].click();
  expect(visible()).toEqual(["Peanuts"]);
  type("");
  place("");
  expect(visible()).toEqual(["Peanuts", "Soap"]);
});

test("priority sorting is stable for repeat wishes and confined to each table", () => {
  table();
  const compare = filterPriority(1, "Wanted,Fulfilled,Retired")!;
  const [first, second] = document.querySelectorAll("tbody");
  for (const value of ["Fulfilled", "Retired"]) {
    const row = first.insertRow(0);
    row.insertCell().textContent = value;
    row.insertCell().textContent = value;
  }
  first.append(...[...first.querySelectorAll("tr")].sort(compare));
  expect(
    [...first.querySelectorAll("tr")].map((row) => row.cells[0].textContent),
  ).toEqual(["Peanuts", "Tea", "Fulfilled", "Retired"]);
  expect(second.querySelector("td")!.textContent).toBe("Soap");
});

test("date sorting keeps repeat wishes active and finished wishes at the bottom", () => {
  document.body.innerHTML = `<table><tbody>
    <tr><td>Fulfilled</td><td data-sort-value="2026-12">Dec 2026</td></tr>
    <tr><td>Wanted</td><td data-sort-value="2025-07">Jul 2025</td></tr>
    <tr><td>Retired</td><td data-sort-value="2026-12-31">31 Dec 2026</td></tr>
    <tr><td>Wanted</td><td data-empty>—</td></tr>
    <tr><td>Wanted, Fulfilled</td><td data-sort-value="2026-11">Nov 2026</td></tr>
    <tr><td>Wanted</td><td data-sort-value="2026-01-05">5 Jan 2026</td></tr>
  </tbody></table>`;
  const rows = [...document.querySelectorAll("tr")];
  const priority = filterPriority(0, "Wanted,Fulfilled,Retired");
  const sorted = (dir: 1 | -1) =>
    rows
      .sort(compareTableRows(1, dir, 0, priority))
      .map((row) => row.cells[1].textContent);
  expect(sorted(-1)).toEqual([
    "Nov 2026",
    "5 Jan 2026",
    "Jul 2025",
    "—",
    "Dec 2026",
    "31 Dec 2026",
  ]);
  expect(sorted(1)).toEqual([
    "Jul 2025",
    "5 Jan 2026",
    "Nov 2026",
    "—",
    "Dec 2026",
    "31 Dec 2026",
  ]);
});

test("an unheaded first table only appears under All places", () => {
  document.body.innerHTML = `<div data-group="Place">
    <table><tbody><tr><td>Wanted</td></tr></tbody></table>
    <h2>Japan</h2>
    <table><tbody><tr><td>Wanted</td></tr></tbody></table>
  </div>`;
  const wrap = document.querySelector("div")!;
  addTableFilters(wrap, ["Status"], 0, -1);
  const select = wrap.querySelector<HTMLSelectElement>(
    'select[aria-label="Filter by Place"]',
  )!;
  expect(
    [...select.querySelectorAll("option")].map((o) => o.textContent),
  ).toEqual(["All places", "Japan"]);
  expect(wrap.querySelector("button")!.textContent).toBe("All 2");
  select.value = "Japan";
  select.dispatchEvent(new Event("change"));
  expect(wrap.querySelector("section")!.hidden).toBe(true);
  expect(wrap.querySelector("button")!.textContent).toBe("All 1");
});

test("the compact status menu and desktop buttons share selection and counts", () => {
  const { buttons, place, visible } = table();
  const status = document.querySelector<HTMLSelectElement>(
    'select[aria-label="Filter by Status"]',
  )!;
  buttons[1].click();
  expect(status.value).toBe("wanted");
  status.value = "fulfilled";
  status.dispatchEvent(new Event("change"));
  expect(buttons[2].getAttribute("aria-pressed")).toBe("true");
  place("Hong Kong");
  expect(visible()).toEqual(["Peanuts"]);
  expect(status.options[2].textContent).toBe("Fulfilled (1)");
});
