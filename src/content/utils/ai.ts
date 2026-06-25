import type { AIProvider } from "../../shared/config";
import { proxyFetch, proxyFetchStream } from "../../shared/utils/proxy";
import { fetchGoogleAIModels } from "../../shared/utils/googleAI";
import { extractVideoUrl, streamPegasusAnalysis } from "./twelvelabs";

interface Message {
  role: "user" | "assistant" | "system";
  content: string;
}

interface StreamResponse {
  ok: boolean;
  error?: string;
  chunks?: Array<{
    choices?: Array<{
      delta?: {
        content?: string;
      };
    }>;
  }>;
}

export interface AIModel {
  id: string;
  name?: string;
}

interface ModelsResponse {
  data?: any[];
  models?: any[];
}

// Pegasus reads the actual video rather than a text transcript, so its summary
// and chat both reduce to "analyze this video URL with a prompt". This builds
// that prompt, resolves the current video's direct media URL, and streams.
async function* streamPegasus(
  provider: AIProvider,
  prompt: string
): AsyncGenerator<string, void, unknown> {
  const { apiKey } = await chrome.storage.sync.get(["apiKey"]);
  if (!apiKey) {
    throw new Error(
      "API key not found. Please set your TwelveLabs API key in the extension settings."
    );
  }

  const videoUrl = await extractVideoUrl();
  if (!videoUrl) {
    throw new Error(
      "Could not resolve a direct video URL for Pegasus to analyze."
    );
  }

  yield* streamPegasusAnalysis(prompt, videoUrl, provider, apiKey);
}

async function* streamCompletion(
  provider: AIProvider,
  messages: Message[]
): AsyncGenerator<string, void, unknown> {
  const { apiKey, selectedModel, customBaseUrl } =
    await chrome.storage.sync.get(["apiKey", "selectedModel", "customBaseUrl"]);

  if (!apiKey && !provider.isLocal) {
    throw new Error(
      "API key not found. Please set your API key in the extension settings."
    );
  }

  const requestBody = {
    model: selectedModel || provider.model,
    messages,
    stream: true,
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  // Only add Authorization header if API key is provided
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const baseUrl = provider.isLocal
    ? customBaseUrl || provider.defaultBaseUrl || provider.baseUrl
    : provider.baseUrl;

  try {
    for await (const chunk of proxyFetchStream(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody),
    })) {
      yield chunk;
    }
  } catch (error) {
    console.error("Error in streamCompletion:", error);
    throw error;
  }
}

export async function* generateSummary(
  transcript: string,
  provider: AIProvider
): AsyncGenerator<string, void, unknown> {
  const prompt = `Provide a concise summary of this YouTube video transcript using markdown formatting:

${transcript}

Required format:
# TLDR
[2-3 sentence overview]

# Key Points
[Main content summary formatted as markdown]

Formatting rules:
- Use bullet points for key points
- Use **bold** for important terms
- Use *italic* for emphasis
- Use > for notable quotes
- Use --- for section breaks
- Use \`code\` for technical terms
- Use [text](link) for any references

Be direct and concise. Do not use introductory phrases like "Here's a summary" or "Let me summarize".`;

  try {
    // Pegasus watches the video directly, so it ignores the transcript and
    // answers the prompt from the video itself.
    const tokens = provider.isTwelveLabs
      ? streamPegasus(provider, prompt)
      : streamCompletion(provider, [{ role: "user", content: prompt }]);
    for await (const token of tokens) {
      yield token;
    }
  } catch (error) {
    console.error("Error generating summary:", error);
    throw error;
  }
}

export async function* askQuestion(
  question: string,
  summary: string,
  provider: AIProvider,
  chatHistory: Message[] = []
): AsyncGenerator<string, void, unknown> {
  const systemMessage: Message = {
    role: "system",
    content: `You are a friendly and helpful AI assistant discussing a YouTube video. Here is the video's summary for context:

${summary}

If the user asks something that isn't covered in the summary, you can say so while still trying to be helpful based on the context you have. Be direct and concise in your responses.`,
  };

  const userMessage: Message = { role: "user", content: question };
  const messages = [systemMessage, ...chatHistory, userMessage];

  try {
    if (provider.isTwelveLabs) {
      // Re-analyze the video to answer the follow-up, anchoring the model with
      // the summary it already produced so the chat stays consistent.
      const prompt = `Based on this YouTube video and the summary below, answer the user's question. Be direct and concise.\n\nSummary:\n${summary}\n\nQuestion: ${question}`;
      for await (const token of streamPegasus(provider, prompt)) {
        yield token;
      }
      return;
    }
    for await (const token of streamCompletion(provider, messages)) {
      yield token;
    }
  } catch (error) {
    console.error("Error answering question:", error);
    throw error;
  }
}

export async function fetchModels(
  provider: AIProvider,
  apiKey: string | null,
  customBaseUrl?: string
): Promise<AIModel[]> {
  if (!provider.supportsModelList) {
    return [];
  }

  if (provider.name === "Google AI") {
    return fetchGoogleAIModels(apiKey || "");
  }

  const baseUrl = provider.isLocal
    ? customBaseUrl || provider.defaultBaseUrl || provider.baseUrl
    : provider.baseUrl;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  // Only add Authorization header if API key is provided
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const response = (await proxyFetch(`${baseUrl}/models`, {
      headers,
    })) as ModelsResponse;
    const models = response.data || response.models || [];
    return models.map((m: any) => ({
      id: m.id,
      name: m.name || m.id,
    }));
  } catch (error) {
    console.error("Error fetching models:", error);
    throw error;
  }
}
