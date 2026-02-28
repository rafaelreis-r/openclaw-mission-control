#!/usr/bin/env node
import net from "node:net";
import { spawn } from "node:child_process";

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
      ...options,
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (buf) => {
      const text = buf.toString();
      stdout += text;
      process.stdout.write(text);
    });
    child.stderr.on("data", (buf) => {
      const text = buf.toString();
      stderr += text;
      process.stderr.write(text);
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${command} ${args.join(" ")} exited with ${code}`));
      }
    });
  });
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Could not allocate free port")));
        return;
      }
      const { port } = address;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function parseRoutes(buildOutput) {
  const routes = new Set();
  const lines = buildOutput.split(/\r?\n/);
  const routeLine = /^\s*[├└]\s*[○ƒ]\s+(\/[^\s]*)\s*$/;

  for (const line of lines) {
    const match = line.match(routeLine);
    if (!match) continue;
    const route = match[1];
    if (route.startsWith("/api")) continue;
    if (route === "/_not-found") continue;
    if (route.includes("[name]")) {
      routes.add(route.replace("[name]", "test"));
      continue;
    }
    routes.add(route);
  }

  return [...routes];
}

async function main() {
  const { stdout, stderr } = await run("npm", ["run", "build"]);
  const buildOutput = `${stdout}\n${stderr}`;
  const routes = parseRoutes(buildOutput);

  if (routes.length === 0) {
    throw new Error("No app routes found in build output");
  }

  await run("npx", ["playwright", "install", "chromium"]);

  const port = await getFreePort();
  const env = {
    ...process.env,
    PLAYWRIGHT_BASE_URL: `http://127.0.0.1:${port}`,
    PLAYWRIGHT_WEB_SERVER_COMMAND: `npx next start -H 127.0.0.1 -p ${port}`,
    PLAYWRIGHT_ROUTES: JSON.stringify(routes),
  };

  console.log(`\nSmoke-testing ${routes.length} routes on port ${port}`);
  await run("npx", ["playwright", "test", "e2e/routes-smoke.spec.ts"], { env });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
