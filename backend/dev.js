import { spawn } from "node:child_process";

const processes = [
  {
    name: "API",
    args: ["--use-system-ca", "--watch", "index.js"],
  },
  {
    name: "LiveKit agent",
    args: ["--use-system-ca", "livekit/agent.js", "dev"],
  },
];

let shuttingDown = false;
const children = [];

const stopProcesses = (code) => {
  if (shuttingDown) return;

  shuttingDown = true;
  process.exitCode = code;

  for (const child of children) {
    if (child.exitCode === null) {
      child.kill();
    }
  }
};

for (const processInfo of processes) {
  console.info(`[dev] Starting ${processInfo.name}`);

  const child = spawn(process.execPath, processInfo.args, {
    stdio: "inherit",
    windowsHide: true,
  });

  children.push(child);

  child.on("error", (error) => {
    console.error(`[dev] Could not start ${processInfo.name}:`, error);
    stopProcesses(1);
  });

  child.on("exit", (code, signal) => {
    if (!shuttingDown) {
      console.error(
        `[dev] ${processInfo.name} exited (code: ${code}, signal: ${signal})`,
      );
      stopProcesses(code === 0 ? 1 : code ?? 1);
    }
  });
}

process.on("SIGINT", () => stopProcesses(0));
process.on("SIGTERM", () => stopProcesses(0));
