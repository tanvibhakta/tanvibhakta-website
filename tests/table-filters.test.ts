// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { addTableFilters, filterPriority } from "../src/scripts/table-filters";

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
  const change = (index: number, value: string) => {
    const select = wrap.querySelectorAll("select")[index];
    select.value = value;
    select.dispatchEvent(new Event("change"));
  };
  return {
    visible: () =>
      rows.filter((r) => !r.hidden).map((r) => r.cells[0].textContent),
    counts: () => buttons.map((b) => b.textContent),
    buttons,
    place: (value: string) => change(0, value),
    type: (value: string) => change(1, value),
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

test("an unheaded first table only appears under All places", () => {
  document.body.innerHTML = `<div data-group="Place">
    <table><tbody><tr><td>Wanted</td></tr></tbody></table>
    <h2>Japan</h2>
    <table><tbody><tr><td>Wanted</td></tr></tbody></table>
  </div>`;
  const wrap = document.querySelector("div")!;
  addTableFilters(wrap, ["Status"], 0, -1);
  const select = wrap.querySelector("select")!;
  expect(
    [...select.querySelectorAll("option")].map((o) => o.textContent),
  ).toEqual(["All places", "Japan"]);
  expect(wrap.querySelector("button")!.textContent).toBe("All 2");
  select.value = "Japan";
  select.dispatchEvent(new Event("change"));
  expect(wrap.querySelector("section")!.hidden).toBe(true);
  expect(wrap.querySelector("button")!.textContent).toBe("All 1");
});
