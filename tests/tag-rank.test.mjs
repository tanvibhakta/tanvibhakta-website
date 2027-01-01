import { expect, it } from "vitest";
import { suggest, vocabulary } from "../scripts/tag-review/rank.mjs";
const note = (text, tags = []) => ({ title: "", text, tags });
const doc = note("Learning with LLMs");
const earlier = note("learning learning", ["ai-usage"]);
const third = note("How to learn");
const embed = async (text) =>
  text === "learning" || text === "languages"
    ? [1, 0]
    : text.startsWith("Using AI")
      ? [0.6, 0.8]
      : [1, 0];
it("prefers existing tags, adds one recurring idea only when three posts support it", async () => {
  expect(await suggest(doc, vocabulary([doc, earlier], ""), embed)).toEqual({
    tags: ["ai-usage"],
  });
  const v = vocabulary([doc, earlier, third], "");
  expect(await suggest(doc, v, embed)).toEqual({
    tags: ["ai-usage", "learning"],
  });
  expect(await suggest({ ...doc, tags: ["ai-usage"] }, v, embed)).toEqual({
    tags: ["learning"],
  });
  expect(await suggest(note(""), v, embed)).toEqual({ tags: [] });
});
it("doesn't infer Konkani from a note about learning Kannada", async () => {
  const p = note("Learning Kannada and languages");
  const v = vocabulary(
    [p, note("languages", ["konkani"]), note("languages")],
    "",
  );
  expect(await suggest(p, v, embed)).toEqual({ tags: ["languages"] });
});
