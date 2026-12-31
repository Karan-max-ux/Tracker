import readline from "node:readline";
import { config as loadEnv } from "dotenv";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "../src/generated/prisma/client";

loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

function promptLine(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    if (!stdin.isTTY) {
      reject(
        new Error(
          "Hidden password input requires an interactive terminal (TTY).",
        ),
      );
      return;
    }

    stdout.write(question);
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let value = "";
    const cleanup = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(Boolean(wasRaw));
      stdin.pause();
    };

    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          cleanup();
          stdout.write("\n");
          resolve(value);
          return;
        }
        // Ctrl+C
        if (char === "\u0003") {
          cleanup();
          stdout.write("\n");
          reject(new Error("Cancelled."));
          return;
        }
        // Backspace / Delete
        if (char === "\u007f" || char === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
          }
          continue;
        }
        // Ignore other control characters
        if (char.charCodeAt(0) >= 32) {
          value += char;
        }
      }
    };

    stdin.on("data", onData);
  });
}

async function main() {
  const connectionString = process.env.DATABASE_URL?.trim();
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  const baseURL =
    process.env.BETTER_AUTH_URL?.trim() || "http://localhost:3000";

  if (!connectionString) {
    console.error("DATABASE_URL is missing. Configure .env.local first.");
    process.exit(1);
  }
  if (!secret || secret.length < 32) {
    console.error(
      "BETTER_AUTH_SECRET is missing or shorter than 32 characters.",
    );
    process.exit(1);
  }

  const nameInput = (await promptLine("Name (optional): ")).trim();
  const email = (await promptLine("Email: ")).trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Please enter a valid email address.");
    process.exit(1);
  }

  const password = await promptHidden("Password (min 8 characters, hidden): ");
  if (password.length < 8) {
    console.error("Password must be at least 8 characters.");
    process.exit(1);
  }

  const confirm = await promptHidden("Confirm password (hidden): ");
  if (password !== confirm) {
    console.error("Passwords do not match.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      console.error(`An account with email "${email}" already exists.`);
      process.exit(1);
    }

    // Local CLI-only Better Auth instance with disableSignUp: false so the
    // owner can provision an account while HTTP public signup stays disabled.
    const auth = betterAuth({
      database: prismaAdapter(prisma, { provider: "postgresql" }),
      secret,
      baseURL,
      trustedOrigins: [baseURL],
      emailAndPassword: {
        enabled: true,
        disableSignUp: false,
        minPasswordLength: 8,
        maxPasswordLength: 128,
      },
    });

    const displayName = nameInput || email.split("@")[0];
    const result = await auth.api.signUpEmail({
      body: {
        name: displayName,
        email,
        password,
      },
    });

    console.log(
      `Account created successfully for ${result.user.email} (id: ${result.user.id}).`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(
    "Failed to create user:",
    error instanceof Error ? error.message : "Unexpected error",
  );
  process.exit(1);
});
