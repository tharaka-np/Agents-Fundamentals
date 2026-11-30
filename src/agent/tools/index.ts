import { openai } from "@ai-sdk/openai";

import { getDateTime } from "./dateTime.ts";
import { readFile, writeFile, listFiles, deleteFile } from "./file.ts";

// All tools combined for the agent
export const tools = {
  getDateTime, //application defined tool
  //webSearch: openai.tools.webSearch() //provider defined tool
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