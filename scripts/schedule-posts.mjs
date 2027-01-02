import { mkdir, readFile, rm, writeFile } from "node:fs/promises";

// Netlify bundles .netlify/v1/functions after the build command. Only
// deploy a timer while there's work, and remove it on reused build trees.
const manifest = "dist/next-publication.json";
const directory = ".netlify/v1/functions";
const timer = directory + "/publish-scheduled.mjs";
const next = JSON.parse(await readFile(manifest, "utf8"));
await rm(manifest);

if (next === null) {
  await rm(timer, { force: true });
} else {
  // Cron uses UTC and minute precision. Check hourly at the first whole
  // minute at or after the post time. A missed or failed build retries
  // next hour. A successful deploy replaces this timer with the next one.
  const minute = new Date(Math.ceil(next / 60000) * 60000).getUTCMinutes();
  await mkdir(directory, { recursive: true });
  await writeFile(
    timer,
    `
    export const config = { schedule: "${minute} * * * *" };
    export default async () => {
      if (Date.now() < ${next}) return;
      const hook = process.env.SCHEDULED_POSTS_BUILD_HOOK;
      if (!hook) throw new Error("Missing SCHEDULED_POSTS_BUILD_HOOK");
      const response = await fetch(hook, { method: "POST", body: "{}" });
      if (!response.ok) throw new Error("Build hook failed: " + response.status);
    };
  `,
  );
}
