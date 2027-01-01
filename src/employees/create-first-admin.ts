import { openTerminalPrompt } from "../cli/terminal-prompt.ts";
import { loadConfig } from "../config.ts";
import { closeDatabase, openDatabase } from "../db/database.ts";
import { createFirstAdmin, type FirstAdminInput } from "./first-admin.ts";

async function askForInput(): Promise<FirstAdminInput> {
  const prompt = openTerminalPrompt();
  try {
    return {
      name: await prompt.ask("Name: "),
      email: await prompt.ask("Email: "),
      password: await prompt.askHidden(
        "Password (15 to 128 characters, not shown): ",
      ),
    };
  } finally {
    prompt.close();
  }
}

try {
  const { databasePath } = loadConfig(process.env);
  const input = await askForInput();
  const db = openDatabase(databasePath);
  try {
    await createFirstAdmin(db, input);
  } finally {
    closeDatabase(db);
  }
  console.log("Admin created");
} catch (error) {
  const reason = error instanceof Error ? error.message : "Unknown error";
  console.error(`The admin was not created:\n${reason}`);
  process.exitCode = 1;
}
