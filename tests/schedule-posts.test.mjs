import { afterEach, expect, it, vi } from "vitest";
import { readFile, rm, writeFile } from "node:fs/promises";

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn(),
  readFile: vi.fn(),
  rm: vi.fn(),
  writeFile: vi.fn(),
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("removes the timer from a reused build directory when the queue empties", async () => {
  readFile.mockResolvedValue("null");
  await import("../scripts/schedule-posts.mjs");
  expect(rm).toHaveBeenCalledWith(
    ".netlify/v1/functions/publish-scheduled.mjs",
    { force: true },
  );
  expect(writeFile).not.toHaveBeenCalled();
});

it("runs the generated timer across an hour boundary without publishing early", async () => {
  const due = Date.parse("2030-06-03T10:29:30+05:30"); // 04:59:30 UTC
  readFile.mockResolvedValue(JSON.stringify(due));
  await import("../scripts/schedule-posts.mjs");
  const [, source] = writeFile.mock.calls[0];
  const timer = await import(
    "data:text/javascript," + encodeURIComponent(source)
  );
  expect(timer.config.schedule).toBe("0 * * * *");

  const hook = "https://example.invalid/build";
  vi.stubEnv("SCHEDULED_POSTS_BUILD_HOOK", hook);
  const post = vi.fn().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", post);
  vi.useFakeTimers();
  vi.setSystemTime(due - 1);
  await timer.default();
  expect(post).not.toHaveBeenCalled();
  vi.setSystemTime(due + 30000);
  await timer.default();
  expect(post).toHaveBeenCalledExactlyOnceWith(
    hook,
    expect.objectContaining({ method: "POST" }),
  );
});
