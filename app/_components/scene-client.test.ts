/**
 * scene-client.ts: how a scene worker's error before its hello is read —
 * a script or chunk that did not arrive is the network's — and how a
 * rejection nobody caught in it is heard.
 */
import { describe, expect, test } from "bun:test";
import { errorOutcome, workerRejection } from "./scene-client";

describe("errorOutcome", () => {
  test("a bare error event before alive: the script did not load", () => {
    expect(errorOutcome(false, undefined)).toBe("unloaded");
    expect(errorOutcome(false, "")).toBe("unloaded");
  });

  test("a chunk the bootstrap's importScripts could not fetch", () => {
    expect(
      errorOutcome(
        false,
        "Uncaught NetworkError: Failed to execute 'importScripts' on 'WorkerGlobalScope': The script at 'https://x/_next/static/chunks/a.js' failed to load."
      )
    ).toBe("unloaded");
  });

  test("an exception before alive threw", () => {
    expect(errorOutcome(false, "Uncaught TypeError: x is undefined")).toBe(
      "threw"
    );
  });

  test("anything after alive threw", () => {
    expect(errorOutcome(true, undefined)).toBe("threw");
    expect(errorOutcome(true, "Uncaught NetworkError: failed to load")).toBe(
      "threw"
    );
  });
});

describe("workerRejection", () => {
  test("the GPU refusing is a failed allocation, not an error", () => {
    // what a browser rejects a lost device's popErrorScope with
    expect(
      workerRejection({ name: "OperationError", message: "the scope is gone" })
    ).toEqual({
      kind: "alloc-failed",
      detail: "worker rejection OperationError: the scope is gone",
    });
  });

  test("anything else is an error with its name and its own stack", () => {
    const heard = workerRejection({
      name: "TypeError",
      message: "x is undefined",
      stack: "build@scene.js:1:2",
    });
    expect(heard.kind).toBe("error");
    if (heard.kind === "error") {
      expect(heard.message).toBe(
        "scene worker: unhandled rejection: TypeError: x is undefined"
      );
      expect(heard.reason.name).toBe("TypeError");
      expect(heard.reason.stack).toBe("build@scene.js:1:2");
    }
  });

  test("an error that crossed without a stack gets none of the page's", () => {
    const heard = workerRejection({ name: "Error", message: "no" });
    expect(heard.kind === "error" && heard.reason.stack).toBe("");
    expect(heard.kind === "error" && heard.message).toBe(
      "scene worker: unhandled rejection: no"
    );
  });
});
