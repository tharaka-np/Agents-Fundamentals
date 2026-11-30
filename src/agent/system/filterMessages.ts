import type { ModelMessage } from "ai";
/**
 * Filter conversation history to only include compatible message formats.
 * Provider tools (like webSearch) may return messages with formats that
 * cause issues when passed back to subsequent API calls.
 */
export const filterCompatibleMessages = (
  messages: ModelMessage[],
): ModelMessage[] => {
  return messages.filter((msg) => {
    // Keep user and system messages
    if (msg.role === "user" || msg.role === "system") {
      return true;
    }

    // Keep assistant messages that have text or tool-call content. Tool-call
    // messages must remain paired with their corresponding tool results.
    if (msg.role === "assistant") {
      const content = msg.content;
      if (typeof content === "string" && content.trim()) {
        return true;
      }

      if (Array.isArray(content)) {
        const hasCompatibleContent = content.some((part: unknown) => {
          if (typeof part === "string" && part.trim()) return true;

          if (typeof part !== "object" || part === null) {
            return false;
          }

          if (
            "type" in part &&
            (part as { type?: unknown }).type === "tool-call"
          ) {
            return true;
          }

          if ("text" in part) {
            const textPart = part as { text?: string };
            return Boolean(textPart.text?.trim());
          }

          return false;
        });

        return hasCompatibleContent;
      }
    }

    // Keep tool messages
    if (msg.role === "tool") {
      return true;
    }

    return false;
  });
};
