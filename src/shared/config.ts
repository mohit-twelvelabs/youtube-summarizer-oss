export interface AIProvider {
  name: string;
  baseUrl: string;
  model: string;
  isLocal?: boolean;
  defaultBaseUrl?: string;
  customBaseUrl?: string;
  supportsModelList?: boolean;
  requiresModelInput?: boolean;
  // TwelveLabs Pegasus analyzes the actual video instead of the transcript,
  // so it uses a different request/response shape than the OpenAI-compatible
  // providers above. This flag opts that provider into the dedicated path.
  isTwelveLabs?: boolean;
}

export const providers: AIProvider[] = [
  {
    name: "ChatGPT",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4",
    supportsModelList: true,
  },
  {
    name: "Google AI",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.0-flash-exp",
    supportsModelList: true,
  },
  {
    name: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.1-8b-instant",
    supportsModelList: true,
  },
  {
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4-turbo",
    supportsModelList: true,
  },
  {
    name: "Ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    defaultBaseUrl: "http://127.0.0.1:11434/v1",
    model: "llama2",
    isLocal: true,
    supportsModelList: true,
  },
  {
    name: "LM Studio",
    baseUrl: "http://127.0.0.1:1234/v1",
    defaultBaseUrl: "http://127.0.0.1:1234/v1",
    model: "default",
    isLocal: true,
    supportsModelList: true,
  },
  {
    name: "TwelveLabs (Pegasus)",
    baseUrl: "https://api.twelvelabs.io/v1.3",
    model: "pegasus1.5",
    isTwelveLabs: true,
  },
  {
    name: "Other OpenAI Compatible",
    baseUrl: "",
    model: "",
    isLocal: true,
    requiresModelInput: true,
  },
];
