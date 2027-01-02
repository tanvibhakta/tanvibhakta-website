import { getCollection } from "astro:content";
import { publicationState, SCHEDULED_COLLECTIONS } from "../utils/collections";

// Netlify consumes and removes this file before deploying the static site.
export async function GET() {
  let next: number | null = null;
  for (const name of SCHEDULED_COLLECTIONS) {
    for (const entry of await getCollection(name)) {
      if (publicationState(entry) !== "scheduled") continue;
      const time = entry.data.publishedOn.getTime();
      if (next === null || time < next) next = time;
    }
  }
  return Response.json(next);
}
