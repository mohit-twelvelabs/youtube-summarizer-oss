import type { AIProvider } from "../../shared/config";
import { proxyFetchStream } from "../../shared/utils/proxy";

// TwelveLabs Pegasus understands the actual video frames + audio, not just the
// transcript. Its /analyze endpoint takes a direct media URL and streams the
// answer back as newline-delimited JSON events instead of OpenAI-style chunks,
// so it needs its own small request/parse path.
//
// Docs: https://docs.twelvelabs.io/v1.3/api-reference/analyze-videos/analyze

interface PegasusVideoFormat {
  url?: string;
  mimeType?: string;
}

interface PegasusPlayerResponse {
  streamingData?: {
    formats?: PegasusVideoFormat[];
  };
}

/**
 * Pick a progressive MP4 with a directly fetchable URL. Formats behind a
 * `signatureCipher` carry no `url`, so filtering on `url` also skips those.
 * Exported for unit testing.
 */
export function pickDirectMp4(
  formats: PegasusVideoFormat[]
): string | null {
  const direct = formats.find(
    (f) => f.url && (f.mimeType || "").includes("mp4")
  );
  return direct?.url || null;
}

/**
 * Extract a direct, un-ciphered MP4 URL for the current YouTube video.
 *
 * Pegasus needs a raw media URL (a `youtube.com/watch?v=` share link is
 * rejected). YouTube exposes a progressive MP4 (itag 18, 360p) in the page's
 * `ytInitialPlayerResponse` whose `url` field is usually already signed and
 * directly fetchable — that's what we hand to TwelveLabs.
 */
export async function extractVideoUrl(): Promise<string | null> {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const videoId = urlParams.get("v");
    if (!videoId) {
      throw new Error("Could not find video ID");
    }

    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`);
    const html = await response.text();

    const playerResponseMatch = html.match(
      /ytInitialPlayerResponse\s*=\s*({.+?});/
    );
    if (!playerResponseMatch) {
      throw new Error("Could not find player response");
    }

    const playerResponse: PegasusPlayerResponse = JSON.parse(
      playerResponseMatch[1]
    );
    const formats = playerResponse?.streamingData?.formats || [];
    return pickDirectMp4(formats);
  } catch (error) {
    console.error("Error extracting video URL:", error);
    return null;
  }
}

/**
 * Stream a Pegasus analysis of `videoUrl` for the given `prompt`.
 *
 * Reuses the extension's background proxy so the call obeys the same
 * cross-origin and streaming plumbing as every other provider; the background
 * parser already knows how to surface Pegasus `text_generation` events.
 */
export async function* streamPegasusAnalysis(
  prompt: string,
  videoUrl: string,
  provider: AIProvider,
  apiKey: string
): AsyncGenerator<string, void, unknown> {
  const { selectedModel } = await chrome.storage.sync.get(["selectedModel"]);

  const requestBody = {
    prompt,
    video: { type: "url", url: videoUrl },
    model_name: selectedModel || provider.model,
    max_tokens: 2048,
    stream: true,
  };

  for await (const chunk of proxyFetchStream(`${provider.baseUrl}/analyze`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify(requestBody),
  })) {
    yield chunk;
  }
}
