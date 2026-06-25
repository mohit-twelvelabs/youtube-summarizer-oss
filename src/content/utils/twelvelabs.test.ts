import { describe, expect, it } from "bun:test";
import { pickDirectMp4 } from "./twelvelabs";

describe("pickDirectMp4", () => {
  it("returns a progressive MP4 that has a direct URL", () => {
    const url = "https://r1.googlevideo.com/videoplayback?itag=18";
    expect(
      pickDirectMp4([{ url, mimeType: 'video/mp4; codecs="avc1.42001E"' }])
    ).toBe(url);
  });

  it("skips ciphered formats that have no url", () => {
    expect(
      pickDirectMp4([{ mimeType: "video/mp4" }, { mimeType: "video/webm" }])
    ).toBeNull();
  });

  it("ignores non-mp4 even when a url is present", () => {
    expect(
      pickDirectMp4([{ url: "https://x/y.webm", mimeType: "video/webm" }])
    ).toBeNull();
  });

  it("returns null for an empty format list", () => {
    expect(pickDirectMp4([])).toBeNull();
  });
});

// Live smoke test: exercises the real TwelveLabs /analyze streaming contract
// (Pegasus 1.5, video.type=url, NDJSON text_generation events) against a small
// public clip. Skipped automatically unless TWELVELABS_API_KEY is set so the
// suite stays green in CI without credentials.
const apiKey = process.env.TWELVELABS_API_KEY;
const liveIt = apiKey ? it : it.skip;

describe("TwelveLabs /analyze streaming", () => {
  liveIt(
    "streams text_generation events for a public video URL",
    async () => {
      const res = await fetch("https://api.twelvelabs.io/v1.3/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey as string,
        },
        body: JSON.stringify({
          prompt: "In one sentence, what happens in this video?",
          video: {
            type: "url",
            url: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4",
          },
          model_name: "pegasus1.5",
          max_tokens: 512,
          stream: true,
        }),
      });

      expect(res.ok).toBe(true);

      const body = await res.text();
      const events = body
        .split("\n")
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l));

      const text = events
        .filter((e) => e.event_type === "text_generation")
        .map((e) => e.text)
        .join("");

      expect(text.length).toBeGreaterThan(0);
    },
    120_000
  );
});
