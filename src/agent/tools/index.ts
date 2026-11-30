import { openai } from "@ai-sdk/openai";

import { getDateTime } from "./dateTime.ts";
import { readFile, writeFile, listFiles, deleteFile } from "./file.ts";
import { webSearch } from "./webSearch.ts";

// All tools combined for the agent
export const tools = {
  getDateTime, //application defined tool
  webSearch, //provider defined tool
  readFile,
  writeFile,
  listFiles,
  deleteFile
};

//If only want to export files related tools
export const fileTools = {
  readFile,
  writeFile,
  listFiles,
  deleteFile
}

export const webSearchTools = {
  webSearch
}