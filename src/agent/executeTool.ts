import { tools } from "./tools/index.ts";
import type { AgentToolContext } from "../types.ts";

export type ToolName = keyof typeof tools;

export async function executeTool(
  name: string,
  args: any, //Record<string, unknown>,
  context: AgentToolContext = {},
): Promise<string> {
  const tool = tools[name as ToolName];
  
  if (!tool) {
    return `Unknown tool: ${name}`;
  }

  const execute = tool.execute;
  if (!execute) {
    // Provider tools (like webSearch) are executed by OpenAI, not us
    return `Provider tool ${name} - executed by model provider`;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = await execute(args as any, {
    toolCallId: "",
    messages: [],
    experimental_context: context,

  });

  return String(result);
}