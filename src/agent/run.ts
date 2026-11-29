import "dotenv/config";
import { generateText, type ModelMessage } from "ai";
import { openai } from "@ai-sdk/openai";
import { Laminar, getTracer } from "@lmnr-ai/lmnr";

import { SYSTEM_PROMPT } from "./system/prompt.js";
import type { AgentCallbacks } from "../types.js";
import { tools } from "./tools/index.ts";
import { executeTool } from "./executeTool.ts";

const MODEL_NAME = "gpt-5-mini";

Laminar.initialize({
  projectApiKey: process.env.LMNR_PROJECT_API_KEY
});

export async function runAgent(
  userMessage: string,
  conversationHistory: ModelMessage[] = [],
  callbacks?: AgentCallbacks,
): Promise<ModelMessage[]> {
  const messages: ModelMessage[] = [
    ...conversationHistory,
    { role: "user", content: userMessage },
  ];

  const { text, toolCalls } = await generateText({
    model: openai(MODEL_NAME),
    messages,
    system: SYSTEM_PROMPT,
    tools,
    experimental_telemetry: {
      isEnabled: true,
      tracer: getTracer(),
    },
  });

  for (const tc of toolCalls) {
    callbacks?.onToolCallStart(tc.toolName, tc.input);

    const approved = callbacks
      ? await callbacks.onToolApproval(tc.toolName, tc.input)
      : true;
    if (!approved) {
      callbacks?.onToolCallEnd(tc.toolName, "Tool call rejected by user");
      continue;
    }

    const result = await executeTool(tc.toolName, tc.input);
    callbacks?.onToolCallEnd(tc.toolName, result);
  }

  if (text) {
    callbacks?.onToken(text);
  }
  callbacks?.onComplete(text);

  //Flushing all logs to the Laminar at the end without wait
  Laminar.flush();

  return [...messages, { role: "assistant", content: text }];
}
