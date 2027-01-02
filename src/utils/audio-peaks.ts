import { readFile } from "node:fs/promises";
import { join } from "node:path";
import decode from "@audio/decode";

/**
 * The waveform of a recording, computed at build time. Without it, drawing
 * the waveform makes every reader download and decode the whole file.
 */
export interface AudioPeaks {
  /** Loudest sample in each slice of the recording, 0–100. */
  peaks: number[];
  /** Length in seconds. */
  duration: number;
}

/**
 * The player draws a bar every 3px and is at most ~700px wide, so 600 slices
 * are more than it can show. They add about 2KB to the page.
 */
export const PEAK_COUNT = 600;

export function summarisePeaks(
  channels: ArrayLike<number>[],
  count = PEAK_COUNT,
): number[] {
  const samples = channels[0]?.length ?? 0;
  const maxima = new Array<number>(count).fill(0);
  for (const channel of channels) {
    for (let i = 0; i < samples; i++) {
      const slice = Math.floor((i * count) / samples);
      const level = Math.abs(channel[i]);
      if (level > maxima[slice]) maxima[slice] = level;
    }
  }
  // Scale to the loudest slice, so a quiet recording keeps its detail when
  // rounded to whole numbers.
  const loudest = Math.max(...maxima);
  return loudest === 0
    ? maxima
    : maxima.map((level) => Math.round((level / loudest) * 100));
}

// A poem's recording appears on its own page and on the poetry index.
const cache = new Map<string, Promise<AudioPeaks | undefined>>();

/**
 * Peaks for a file under public/ (`src` as written in frontmatter), or
 * undefined if it can't be read or decoded: the player then shows its
 * controls without a waveform, rather than failing the build.
 */
export function getAudioPeaks(src: string): Promise<AudioPeaks | undefined> {
  let result = cache.get(src);
  if (!result) {
    result = computePeaks(src);
    cache.set(src, result);
  }
  return result;
}

async function computePeaks(src: string): Promise<AudioPeaks | undefined> {
  try {
    const file = await readFile(
      join(process.cwd(), "public", decodeURIComponent(src)),
    );
    const { channelData, sampleRate } = await decode(file);
    if (!channelData[0]?.length) throw new Error("no audio in the file");
    return {
      peaks: summarisePeaks(channelData),
      duration: channelData[0].length / sampleRate,
    };
  } catch (error) {
    console.warn(`No waveform for ${src}:`, error);
    return undefined;
  }
}
