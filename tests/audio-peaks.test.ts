import { describe, expect, test, vi } from "vitest";
import {
  getAudioPeaks,
  PEAK_COUNT,
  summarisePeaks,
} from "../src/utils/audio-peaks";

describe("summarisePeaks", () => {
  test("keeps the loudest sample of each slice, scaled to the loudest", () => {
    expect(summarisePeaks([[0.1, -0.5, 0.25, 0]], 2)).toEqual([100, 50]);
  });

  test("takes the louder of two channels", () => {
    expect(
      summarisePeaks(
        [
          [0.1, 0.4],
          [-0.2, 0.1],
        ],
        2,
      ),
    ).toEqual([50, 100]);
  });

  test("silence stays flat", () => {
    expect(summarisePeaks([[0, 0, 0, 0]], 2)).toEqual([0, 0]);
  });
});

describe("getAudioPeaks", () => {
  test("decodes a real recording", async () => {
    const audio = await getAudioPeaks("/media/audio/megel-ghara-kaani.ogg");
    expect(audio?.peaks).toHaveLength(PEAK_COUNT);
    expect(Math.max(...audio!.peaks)).toBe(100);
    expect(audio?.duration).toBeCloseTo(55.6, 0);
  });

  test("a file it can't read gives no waveform instead of an error", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await getAudioPeaks("/media/audio/missing.ogg")).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
