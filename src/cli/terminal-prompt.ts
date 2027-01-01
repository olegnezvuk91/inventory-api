import { createInterface } from "node:readline";
import { Writable } from "node:stream";

export interface TerminalPrompt {
  ask(question: string): Promise<string>;
  /** Asks without showing what is typed. */
  askHidden(question: string): Promise<string>;
  close(): void;
}

interface PendingQuestion {
  resolve: (answer: string) => void;
  reject: (error: Error) => void;
}

/** Requires a terminal, because only a terminal can hide what is typed. */
export function openTerminalPrompt(): TerminalPrompt {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("This command needs an interactive terminal");
  }

  // Readline prints every typed character to this stream. It is silent except
  // during a visible question.
  let isVisible = false;
  const output = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      if (isVisible) process.stdout.write(chunk);
      callback();
    },
  });
  const readline = createInterface({
    input: process.stdin,
    output,
    terminal: true,
    // Otherwise the arrow keys could bring back a hidden answer.
    historySize: 0,
  });

  // Several answers can arrive at once, for example when they are pasted
  // together. Lines that come early wait here for their own question. If they
  // were dropped, a password could end up in a visible question.
  const earlyLines: string[] = [];
  let pending: PendingQuestion | undefined;
  let isClosed = false;

  readline.on("line", (line) => {
    isVisible = false;
    if (pending) {
      pending.resolve(line);
      pending = undefined;
    } else {
      earlyLines.push(line);
    }
  });

  // Ctrl+C and Ctrl+D close the interface without an answer.
  readline.on("close", () => {
    isVisible = false;
    isClosed = true;
    if (pending) process.stdout.write("\n");
    pending?.reject(new Error("Cancelled"));
    pending = undefined;
  });

  function readLine(prompt: string, visible: boolean): Promise<string> {
    return new Promise((resolve, reject) => {
      if (isClosed) {
        reject(new Error("Cancelled"));
        return;
      }
      pending = { resolve, reject };
      isVisible = visible;
      readline.setPrompt(prompt);
      // Keeps the text that was typed before the question appeared.
      readline.prompt(true);
    });
  }

  return {
    async ask(question) {
      const early = earlyLines.shift();
      if (early === undefined) return readLine(question, true);
      process.stdout.write(`${question}${early}\n`);
      return early;
    },
    async askHidden(question) {
      process.stdout.write(question);
      const answer = earlyLines.shift() ?? (await readLine("", false));
      process.stdout.write("\n");
      return answer;
    },
    close() {
      readline.close();
    },
  };
}
