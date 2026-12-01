import "dotenv/config";
import { streamText, type ModelMessage } from "ai";
import { openai } from "@ai-sdk/openai";
import { Laminar, getTracer } from "@lmnr-ai/lmnr";

import { SYSTEM_PROMPT } from "./system/prompt.js";
import type { AgentCallbacks, ToolCallInfo } from "../types.js";
import { tools } from "./tools/index.ts";
import { executeTool } from "./executeTool.ts";
import { filterCompatibleMessages } from "./system/filterMessages.ts";
import {
  getModelLimits,
  estimateMessagesTokens,
  isOverThreshold,
  calculateUsagePercentage,
  compactConversation,
  DEFAULT_THRESHOLD
} from "./context/index.ts";

const MODEL_NAME = "gpt-5-mini";

Laminar.initialize({
  projectApiKey: process.env.LMNR_PROJECT_API_KEY
});

export async function runAgent(
  userMessage: string,
  conversationHistory: ModelMessage[] = [],
  callbacks?: AgentCallbacks,
): Promise<ModelMessage[]> {

  const modelLimits = getModelLimits(MODEL_NAME);
  const workingHistory = filterCompatibleMessages(conversationHistory);
  let messages: ModelMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...workingHistory,
    { role: "user", content: userMessage }
  ];

  //Checking the current token count of the messages history
  const currentTokenCount = estimateMessagesTokens(messages);

  //Checking the current token count exceeded the model context window
  if(isOverThreshold(currentTokenCount.total, modelLimits.contextWindow)) {
    messages = await compactConversation(workingHistory, MODEL_NAME);
  }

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

    const reportTokenUsage = () => {
      if(callbacks?.onTokenUsage) {
        const usage = estimateMessagesTokens(messages);
        callbacks.onTokenUsage({
          inputTokens: usage.input,
          outputTokens: usage.output,
          totalTokens: usage.total,
          contextWindow: modelLimits.contextWindow,
          threshold: DEFAULT_THRESHOLD,
          percentage: calculateUsagePercentage(usage.total, modelLimits.contextWindow)
        })
      }
    }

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
      reportTokenUsage();
      break;
    }

    // Demo purpose only:
    // Provider-hosted tools such as webSearch must retain the AI SDK-generated
    // call/result messages. For local-only tool steps, automatic results are
    // excluded so execution can be demonstrated manually. In production, prefer
    // letting the AI SDK execute tools and manage their result messages.
    const hasProviderToolCall = toolCalls.some(
      (toolCall) => toolCall.toolName === "webSearch",
    );

    if (hasProviderToolCall) {
      // Provider tools execute on OpenAI's side. Preserve their complete
      // call/result messages and let the next model step consume them.
      messages.push(...responseMessages.messages);
      reportTokenUsage();
      continue;
    }

    const assistantMessages = responseMessages.messages.filter(
      (message) => message.role !== "tool",
    );

    messages.push(...assistantMessages);
    reportTokenUsage();

    //Executing tools
    for (const tc of toolCalls) {
      if (tc.toolName === "webSearch") {
        continue;
      }

      const result = await executeTool(
        tc.toolName,
        tc.args,
        {
          requestApproval: callbacks?.onToolApproval,
        },
      );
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
      reportTokenUsage();
    }
  }
  callbacks?.onComplete(fullResponse);
  return messages;
}