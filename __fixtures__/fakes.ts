/**
 * Fakes shared by the unit tests: a command runner and a removal that record
 * their calls, a temporary tree of files and the capture of the console.
 */

import { jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";

export type FakeExec = ((cmd: string) => Promise<{ stdout: string; stderr: string }>) & {
    calls: string[];
};

export type FakeRemove = ((targetPath: string) => Promise<void>) & { calls: string[] };

export type Captured = { log: string[]; warn: string[]; error: string[] };

export function makeFakeExec(
    result: { stdout: string; stderr: string } | Error = { stdout: "", stderr: "" }
): FakeExec {
    const calls: string[] = [];
    const fake = async (cmd: string) => {
        calls.push(cmd);
        if (result instanceof Error) throw result;
        return result;
    };
    return Object.assign(fake, { calls });
}

export function makeFakeRemove(failures: string[] = []): FakeRemove {
    const calls: string[] = [];
    const fake = async (targetPath: string) => {
        calls.push(targetPath);
        if (failures.includes(targetPath)) throw new Error("busy");
    };
    return Object.assign(fake, { calls });
}

export function makeTree(files: string[]): string {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cleanup-hosted-")));
    for (const name of files) {
        fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
        fs.writeFileSync(path.join(root, name), "");
    }
    return root;
}

export function captureConsole(): { captured: Captured; restore: () => void } {
    const captured: Captured = { log: [], warn: [], error: [] };
    const spies = (["log", "warn", "error"] as const).map(level =>
        jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
            captured[level].push(args.join(" "));
        })
    );
    return { captured, restore: () => spies.forEach(spy => spy.mockRestore()) };
}
