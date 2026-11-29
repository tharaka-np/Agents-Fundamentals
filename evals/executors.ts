import { generateText, stepCountIs, tool, type ToolSet } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";

import type {
  EvalData,
  SingleTurnResult,
  MultiTurnEvalData,
  MultiTurnResult,
} from "./types.ts";
import { buildMessages, buildMockedTools } from "./utils.ts";


const TOOL_DEFINITION: Record<string, { description: string, parameters: z.ZodObject<z.ZodRawShape>}> = {
  // File tools
  readFile: {
    description: "Read the contents of a file at the specified path",
    parameters: z.object({
      path: z.string().describe("The path to the file to read"),
    }),
  },
  writeFile: {
    description: "Write content to a file at the specified path",
    parameters: z.object({
      path: z.string().describe("The path to the file to write"),
      content: z.string().describe("The content to write to the file"),
    }),
  },
  listFiles: {
    description: "List all files in a directory",
    parameters: z.object({
      path: z.string().describe("The directory path to list files from"),
    }),
  },
  deleteFile: {
    description: "Delete a file from a directory",
    parameters: z.object({
      path: z.string().describe("The path to the file to delete"),
    }),
  },
  // Shell tools
  runCommand: {
    description: "Execute a shell command and return its output",
    parameters: z.object({
      command: z.string().describe("The shell command to execute"),
    }),
  },
}

export async function singleTurnExecutorWithMocks(
  data: EvalData
): Promise<SingleTurnResult> {

  const messages = buildMessages(data);

  //Build mocked tools from definition
  const tools: ToolSet = {};
  for (const toolName of data.tools) {
    const def = TOOL_DEFINITION[toolName];
    if(def) {
      tools[toolName] = tool({
        description: def.description,
        inputSchema: def.parameters
      });
    }
  }

  const result = await generateText({
    model: openai("gpt-4o-mini"),
    //model: openai("gpt-5-mini"),
    messages,
    tools,
    stopWhen: stepCountIs(1),
  });

  const toolCalls = (result.toolCalls ?? []).map(tc => ({
    toolName: tc.toolName,
    args: "args" in tc ? tc.args : {}
  }));

  const toolNames = toolCalls.map(tc => tc.toolName);

  return {
    toolCalls,
    toolNames,
    selectedAny: toolNames.length > 0
  }
}

