import "dotenv/config";
import { generateText, streamText, type ModelMessage } from "ai";
import { openai } from "@ai-sdk/openai";
import { Laminar, getTracer } from "@lmnr-ai/lmnr";

import { SYSTEM_PROMPT } from "./system/prompt.js";
import type { AgentCallbacks, ToolCallInfo } from "../types.js";
import { tools } from "./tools/index.ts";
import { executeTool } from "./executeTool.ts";
import { filterCompatibleMessages } from "./system/filterMessages.ts";

const MODEL_NAME = "gpt-5-mini";

Laminar.initialize({
  projectApiKey: process.env.LMNR_PROJECT_API_KEY
});

export async function runAgent(
  userMessage: string,
  conversationHistory: ModelMessage[] = [],
  callbacks?: AgentCallbacks,
): Promise<ModelMessage[]> {

  const workingHistory = filterCompatibleMessages(conversationHistory);
  const messages: ModelMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...workingHistory,
    { role: "user", content: userMessage }
  ];

  let fullResponse = "";

  while (true) {
    const result = streamText({
      model: openai(MODEL_NAME),
      messages,
      tools,
      experimental_telemetry: {
        isEnabled: true,
        tracer: getTracer()
      }
    });

    const toolCalls: ToolCallInfo[] = [];
    let currentText = "";
    let streamError: Error | null = null;

    try {
      for await (const chunk of result.fullStream) {
        if(chunk.type === "text-delta") { //text-delta -> new token came in
          currentText += chunk.text;
          callbacks?.onToken(chunk.text);
        }

        if(chunk.type === "tool-call") { //Model request a tool call
          const input = 'input' in chunk ? chunk.input : {};
          toolCalls.push({
            toolCallId: chunk.toolCallId,
            toolName: chunk.toolName,
            args: input as any
          });
          callbacks?.onToolCallStart(chunk.toolName, input);
        }
      }
    } catch (e) {
      streamError = e as Error;
      if (!currentText && !streamError.message.includes('No output generated')) {
        throw streamError;
      }
    }

    fullResponse += currentText;

    // 1st Break case: If there's an error comes from the model
    if(streamError && !currentText) {
      fullResponse = "I apologize, but I wasn't able to generate a response. Could you please try rephrasing your message?";
      callbacks?.onToken(fullResponse);
      break;
    }

    const responseMessages = await result.response;
    const finishReason = await result.finishReason;

    // 2nd Break case: There's no any tool calls so the model is ready to answer
    if(finishReason !== "tool-calls" || toolCalls.length === 0) {
      messages.push(...responseMessages.messages);
      break;
    }
        
    messages.push(...responseMessages.messages);

    //Executing tools
    for (const tc of toolCalls) {
      const result = await executeTool(tc.toolName, tc.args);
      callbacks?.onToolCallEnd(tc.toolName, result);
      messages.push({
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: tc.toolCallId,
            toolName: tc.toolName,
            output: { type: "text", value: result }
          }
        ]
      });
    }
  }
  callbacks?.onComplete(fullResponse);
  return messages;
}