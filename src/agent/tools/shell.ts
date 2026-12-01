import { tool } from "ai";
import { z } from "zod";
import shell from "shelljs";

import type { AgentToolContext } from "../../types.ts";

/**
 * Run a shell command
 */
export const runCommand = tool({
  description:
    "Execute a shell or terminal command and return its output. Use this for system operations, running scripts, or interacting with the operating system.",
  inputSchema: z.object({
    command: z.string().describe("The shell command to execute"),
  }),
  execute: async (
    { command },
    { experimental_context },
  ) => {

    const context = experimental_context as AgentToolContext | undefined;

    const approved =
      await context?.requestApproval?.("runCommand", {
        command,
      }) ?? false;

    if (!approved) {
      return `Command execution rejected by the user: ${command}`;
    }

    //Start executing the command
    const result = shell.exec(command, { silent: true });

    let output = "";
    if (result.stdout) {
      output += result.stdout;
    }
    if (result.stderr) {
      output += result.stderr;
    }

    if (result.code !== 0) {
      return `Command failed (exit code ${result.code}):\n${output}`;
    }

    return output || "Command completed successfully (no output)";
  },
});