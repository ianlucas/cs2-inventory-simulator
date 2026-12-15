/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Ian Lucas. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Usage: docker exec <container> node scripts/inspect-memory.mjs --snapshot > heap.heapsnapshot

import { createReadStream, readFileSync, statSync, unlinkSync } from "node:fs";
import { pipeline } from "node:stream/promises";

const TARGET_PID = Number(process.env.TARGET_PID ?? 1);
const INSPECTOR_URL = "http://127.0.0.1:9229/json/list";
const SNAPSHOT_HEAP_FACTOR = 3;
const SNAPSHOT_SCRIPT_OVERHEAD = 64 * 1048576;
const SNAPSHOT_PATH = "/tmp/inspect-memory.heapsnapshot";
const SAMPLING_INTERVAL_BYTES = 32768;
const TOP_SITES = 15;

const argv = process.argv.slice(2);
const args = new Set(argv);
const force = args.has("--force");

const log = (message) => process.stderr.write(`${message}\n`);
const mb = (bytes) =>
  bytes >= 1048576
    ? `${Math.round(bytes / 1048576)} MiB`
    : `${Math.round(bytes / 1024)} KiB`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const duration = (ms) =>
  ms >= 3600000
    ? `${(ms / 3600000).toFixed(1)}h`
    : ms >= 60000
      ? `${Math.round(ms / 60000)}m`
      : `${Math.round(ms / 1000)}s`;

async function findInspector() {
  try {
    const [target] = await (await fetch(INSPECTOR_URL)).json();
    return target?.webSocketDebuggerUrl;
  } catch {
    return undefined;
  }
}

async function openInspector() {
  let url = await findInspector();
  if (url !== undefined) {
    return url;
  }
  process.kill(TARGET_PID, "SIGUSR1");
  for (let attempt = 0; attempt < 50; attempt++) {
    await sleep(100);
    url = await findInspector();
    if (url !== undefined) {
      return url;
    }
  }
  throw new Error(`Inspector of PID ${TARGET_PID} did not open on port 9229.`);
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id !== undefined) {
      const callbacks = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) {
        callbacks?.reject(new Error(message.error.message));
      } else {
        callbacks?.resolve(message.result);
      }
    } else {
      listeners.get(message.method)?.(message.params);
    }
  });
  return {
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    on(method, listener) {
      listeners.set(method, listener);
    },
    close() {
      ws.close();
    }
  };
}

async function evaluate(session, expression) {
  const { result, exceptionDetails } = await session.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (exceptionDetails) {
    throw new Error(
      exceptionDetails.exception?.description ?? "Evaluation failed."
    );
  }
  return result.value;
}

function readNumber(path) {
  try {
    const value = readFileSync(path, "utf8").trim();
    return value === "max" ? Infinity : Number(value);
  } catch {
    return Infinity;
  }
}

function getHeadroom() {
  const meminfo = readFileSync("/proc/meminfo", "utf8");
  const available = Number(/MemAvailable:\s+(\d+) kB/.exec(meminfo)[1]) * 1024;
  const limit = readNumber("/sys/fs/cgroup/memory.max");
  const current = readNumber("/sys/fs/cgroup/memory.current");
  const containerHeadroom = limit === Infinity ? Infinity : limit - current;
  return {
    available,
    containerHeadroom,
    headroom: Math.min(available, containerHeadroom)
  };
}

async function printMemory(session) {
  const { memory, uptime } = await evaluate(
    session,
    "({ memory: process.memoryUsage(), uptime: process.uptime() })"
  );
  const { available, containerHeadroom, headroom } = getHeadroom();
  const snapshotNeeds =
    memory.heapUsed * SNAPSHOT_HEAP_FACTOR + SNAPSHOT_SCRIPT_OVERHEAD;
  log(`App uptime:     ${(uptime / 86400).toFixed(1)} days`);
  log(`rss:            ${mb(memory.rss)}`);
  log(
    `heapUsed:       ${mb(memory.heapUsed)} (of heapTotal ${mb(memory.heapTotal)})`
  );
  log(
    `external:       ${mb(memory.external)} (arrayBuffers ${mb(memory.arrayBuffers)})`
  );
  log(`Host available: ${mb(available)}`);
  if (containerHeadroom !== Infinity) {
    log(`Container left: ${mb(containerHeadroom)}`);
  }
  log(
    `Snapshot needs: ~${mb(snapshotNeeds)} free -> ${headroom >= snapshotNeeds ? "safe" : "NOT safe"}`
  );
  return headroom >= snapshotNeeds;
}

function parseDuration(value) {
  const match = /^(\d+(?:\.\d+)?)(s|m|h)$/.exec(value ?? "");
  if (!match) {
    throw new Error(
      "Pass a duration to --sample, e.g. --sample 30m or --sample 6h"
    );
  }
  return Number(match[1]) * { s: 1000, m: 60000, h: 3600000 }[match[2]];
}

async function sample(session, ms) {
  if (process.stdout.isTTY) {
    throw new Error(
      "Redirect stdout to a file, e.g. --sample 6h > leak.heapprofile"
    );
  }
  await session.send("HeapProfiler.enable");
  await session.send("HeapProfiler.startSampling", {
    samplingInterval: SAMPLING_INTERVAL_BYTES
  });
  const startedAt = Date.now();
  log(
    `Sampling for ${duration(ms)}. Finish early with: pkill -INT -f inspect-memory`
  );
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const finish = () => {
      clearTimeout(timer);
      resolve();
    };
    process.once("SIGINT", finish);
    process.once("SIGTERM", finish);
  });
  await session.send("HeapProfiler.collectGarbage");
  const { profile } = await session.send("HeapProfiler.stopSampling");
  await session.send("HeapProfiler.disable");
  await new Promise((resolve) =>
    process.stdout.write(JSON.stringify(profile), resolve)
  );
  log(`Sampled for ${duration(Date.now() - startedAt)}.`);
  printTopSites(profile);
}

function printTopSites(profile) {
  const sites = new Map();
  let total = 0;
  const visit = (node, stack) => {
    const { functionName, url, lineNumber, columnNumber } = node.callFrame;
    const frame =
      `${functionName || "(anonymous)"} ${url ? `${url}:${lineNumber + 1}:${columnNumber + 1}` : ""}`.trim();
    const nextStack = [frame, ...stack];
    if (node.selfSize > 0) {
      total += node.selfSize;
      const key = nextStack.slice(0, 6).join("\n");
      sites.set(key, (sites.get(key) ?? 0) + node.selfSize);
    }
    for (const child of node.children) {
      visit(child, nextStack);
    }
  };
  visit(profile.head, []);
  log(`\nStill-alive memory allocated while sampling: ~${mb(total)}`);
  log(`Top ${TOP_SITES} allocation sites:\n`);
  const top = [...sites].sort((a, b) => b[1] - a[1]).slice(0, TOP_SITES);
  for (const [stack, size] of top) {
    const [first, ...rest] = stack.split("\n");
    log(`${mb(size).padStart(9)}  ${first}`);
    for (const frame of rest) {
      log(`           <- ${frame}`);
    }
    log("");
  }
}

async function takeSnapshot(session) {
  if (process.stdout.isTTY) {
    throw new Error(
      "Redirect stdout to a file, e.g. --snapshot > heap.heapsnapshot"
    );
  }
  const startedAt = Date.now();
  log("Taking heap snapshot. The app is paused until it finishes.");
  try {
    await evaluate(
      session,
      `process.getBuiltinModule("node:v8").writeHeapSnapshot(${JSON.stringify(SNAPSHOT_PATH)})`
    );
    const size = statSync(SNAPSHOT_PATH).size;
    log(
      `Built ${mb(size)} in ${((Date.now() - startedAt) / 1000).toFixed(1)}s, sending...`
    );
    await pipeline(createReadStream(SNAPSHOT_PATH), process.stdout, {
      end: false
    });
    log("Done.");
  } finally {
    try {
      unlinkSync(SNAPSHOT_PATH);
    } catch {}
  }
}

async function main() {
  const session = await connect(await openInspector());
  try {
    const snapshotIsSafe = await printMemory(session);
    if (args.has("--sample")) {
      await sample(session, parseDuration(argv[argv.indexOf("--sample") + 1]));
    } else if (args.has("--snapshot")) {
      if (!snapshotIsSafe && !force) {
        throw new Error(
          "Not enough free memory for a snapshot, use --sample instead."
        );
      }
      await takeSnapshot(session);
    }
  } finally {
    await evaluate(
      session,
      "setTimeout(() => process.getBuiltinModule('node:inspector').close(), 1000).unref(), undefined"
    ).catch(() => {});
    session.close();
  }
}

main().catch((error) => {
  log(`Error: ${error.message}`);
  process.exitCode = 1;
});
