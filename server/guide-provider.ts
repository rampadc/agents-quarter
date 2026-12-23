import { once } from "node:events";
import http from "node:http";
import https from "node:https";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const efforts = ["low", "medium", "high"] as const;
export const presetNames = ["quick", "standard", "deep"] as const;
export type Effort = (typeof efforts)[number];
export type PresetName = (typeof presetNames)[number];
/** The most each preset may write. This is separate from how hard the model thinks. */
export const outputCaps: Record<PresetName, number> = { quick: 256, standard: 768, deep: 1536 };

const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
const choice = z.object({ model: z.string().min(1).max(180), effort: z.enum(efforts).optional() }).strict();
export const providerConfigSchema = z.object({
  version: z.literal(1),
  url: z.url().refine((value) => {
    const { protocol, hostname, username, password } = new URL(value);
    return /^https?:$/.test(protocol) && loopback.has(hostname) && !username && !password;
  }, "The address must be on this computer."),
  models: z.array(z.object({
    id: z.string().min(1).max(180),
    contextTokens: z.number().int().min(2048).max(4_000_000),
    /** The effort levels this model accepts. Leave empty when it has no such setting. */
    efforts: z.array(z.enum(efforts)).default([]),
  }).strict()).min(1).max(20),
  presets: z.object({ quick: choice, standard: choice, deep: choice }).strict(),
  dailyOutputTokens: z.number().int().min(256).max(10_000_000).default(20_000),
  timeoutSeconds: z.number().int().min(1).max(300).default(60),
}).strict();
export type ProviderConfig = z.infer<typeof providerConfigSchema>;

export type Completion = { text: string; outputTokens: number | null; truncated: boolean };
export type ModelRequest = { model: string; effort?: Effort; maxOutputTokens: number; system: string; prompt: string };
export type GuideProvider = {
  config: ProviderConfig;
  complete(request: ModelRequest, signal: AbortSignal): Promise<Completion>;
};

/** Reads `guide.json` from the private data directory. No file means no provider, and no traffic. */
export function readProvider(dataDirectory: string, key = process.env.AGENT_QUARTER_GUIDE_KEY): GuideProvider | { problem: string } | null {
  const path = join(dataDirectory, "guide.json");
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) return null;
  if (!info.isFile() || info.size > 64 * 1024) return { problem: "guide.json must be an ordinary file under 64 KB." };
  try {
    return localEndpoint(providerConfigSchema.parse(JSON.parse(readFileSync(path, "utf8"))), key);
  } catch (error) {
    const detail = error instanceof z.ZodError
      ? error.issues.map((issue) => `${issue.path.join(".") || "file"}: ${issue.message}`).join(" ")
      : "It is not valid JSON.";
    return { problem: `guide.json could not be used. ${detail}` };
  }
}

const reply = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }), finish_reason: z.string().nullish() })).min(1),
  usage: z.object({ completion_tokens: z.number().int().min(0) }).nullish(),
});
const maxReplyBytes = 1024 * 1024;

/** Connects directly. Unlike `fetch`, its own agent ignores proxy settings, and nothing follows a redirect. */
async function post(url: string, key: string | undefined, signal: AbortSignal, body: object) {
  signal.throwIfAborted();
  const { request, Agent } = url.startsWith("https:") ? https : http;
  const outgoing = request(url, {
    method: "POST", signal, agent: new Agent(),
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
  });
  outgoing.end(JSON.stringify(body));
  const [response] = await once(outgoing, "response", { signal }) as [http.IncomingMessage];
  if (response.statusCode !== 200) {
    response.destroy();
    throw new Error(`The model service answered with HTTP ${response.statusCode}.`);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxReplyBytes) throw new Error("The model service sent too much.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}

/** A chat completions endpoint on this computer, as Ollama, LM Studio and llama.cpp provide. One attempt, no retries. */
export function localEndpoint(config: ProviderConfig, key?: string): GuideProvider {
  return {
    config,
    async complete({ model, effort, maxOutputTokens, system, prompt }, signal) {
      const body = await post(config.url, key, signal, {
        model,
        messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
        max_tokens: maxOutputTokens,
        stream: false,
        ...(effort ? { reasoning_effort: effort } : {}),
      });
      const { choices: [first], usage } = reply.parse(JSON.parse(body));
      return { text: first.message.content, outputTokens: usage?.completion_tokens ?? null, truncated: first.finish_reason === "length" };
    },
  };
}
