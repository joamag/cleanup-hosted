/**
 * Unit tests for the running of the commands, src/cmd.ts
 */

import { captureConsole, makeFakeExec } from "../__fixtures__/fakes.js";
import { runCmd } from "../src/cmd.js";

describe("cmd.ts", () => {
    it("runCmd executes the command and prints stdout/stderr", async () => {
        const exec = makeFakeExec({ stdout: "out", stderr: "warn" });
        const cap = captureConsole();
        try {
            await runCmd("echo hi", exec);
        } finally {
            cap.restore();
        }
        expect(exec.calls).toEqual(["echo hi"]);
        expect(cap.captured.log).toEqual(["out"]);
        expect(cap.captured.error).toEqual(["warn"]);
    });

    it("runCmd rethrows when exec rejects", async () => {
        const exec = makeFakeExec(new Error("boom"));
        const cap = captureConsole();
        try {
            await expect(runCmd("bad", exec)).rejects.toThrow(/boom/);
        } finally {
            cap.restore();
        }
        expect(cap.captured.error.length).toBe(1);
        expect(cap.captured.error[0]).toMatch(/boom/);
    });

    it("runCmd runs the command in the shell by default", async () => {
        const cap = captureConsole();
        try {
            await runCmd("echo cleanup-hosted");
        } finally {
            cap.restore();
        }
        expect(cap.captured.log.length).toBe(1);
        expect(cap.captured.log[0]).toMatch(/cleanup-hosted/);
    });
});
