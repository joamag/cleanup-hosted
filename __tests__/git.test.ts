/**
 * Unit tests for the removal of the stale git locks, src/git.ts
 */

import fs from "fs";
import os from "os";
import path from "path";
import { captureConsole, makeFakeRemove, makeTree } from "../__fixtures__/fakes.js";
import { findGitLocks, removeGitLocks } from "../src/git.js";

const itUnix = process.platform === "win32" ? it.skip : it;

describe("git.ts", () => {
    it("findGitLocks finds only the lock files of the git directories", () => {
        const root = makeTree([
            ".git/index.lock",
            ".git/refs/heads/master.lock",
            ".git/modules/libs/pushi/index.lock",
            ".git/HEAD",
            ".git/modules/libs/pushi/config",
            "libs/pushi/.git",
            "libs/pushi/yarn.lock",
            "yarn.lock"
        ]);
        try {
            expect(findGitLocks(root).sort()).toEqual([
                path.join(root, ".git", "index.lock"),
                path.join(root, ".git", "modules", "libs", "pushi", "index.lock"),
                path.join(root, ".git", "refs", "heads", "master.lock")
            ]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    itUnix("findGitLocks does not follow symbolic links", () => {
        const root = makeTree([".git/index.lock"]);
        const other = makeTree([".git/index.lock"]);
        fs.symlinkSync(other, path.join(root, "linked"));
        fs.symlinkSync(root, path.join(root, ".git", "loop"));
        try {
            expect(findGitLocks(root)).toEqual([path.join(root, ".git", "index.lock")]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
            fs.rmSync(other, { recursive: true, force: true });
        }
    });

    it("removeGitLocks skips when env var is unset", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const varName = "TEST_WORKSPACE_UNSET";
        delete process.env[varName];
        try {
            await removeGitLocks(varName, remove);
        } finally {
            cap.restore();
        }
        expect(remove.calls).toEqual([]);
        expect(cap.captured.warn.length).toBe(1);
        expect(cap.captured.warn[0]).toMatch(/Skipping git locks removal/);
    });

    it("removeGitLocks skips when the path does not exist", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const varName = "TEST_WORKSPACE_MISSING";
        process.env[varName] = path.join(os.tmpdir(), "cleanup-hosted-missing");
        try {
            await removeGitLocks(varName, remove);
        } finally {
            cap.restore();
            delete process.env[varName];
        }
        expect(remove.calls).toEqual([]);
        expect(cap.captured.warn.length).toBe(1);
        expect(cap.captured.warn[0]).toMatch(/Skipping git locks removal, .* does not exist/);
    });

    it("removeGitLocks removes only the lock files of the git directories", async () => {
        const cap = captureConsole();
        const varName = "TEST_WORKSPACE_REAL";
        const files: Record<string, boolean> = {
            ".git/index.lock": true,
            ".git/refs/heads/master.lock": true,
            ".git/modules/libs/pushi/index.lock": true,
            ".git/HEAD": false,
            ".git/modules/libs/pushi/config": false,
            "libs/pushi/.git": false,
            "libs/pushi/yarn.lock": false,
            "yarn.lock": false
        };
        const workspace = makeTree(Object.keys(files));
        process.env[varName] = workspace;
        try {
            await removeGitLocks(varName);
            for (const [name, removed] of Object.entries(files)) {
                expect([name, fs.existsSync(path.join(workspace, name))]).toEqual([name, !removed]);
            }
        } finally {
            cap.restore();
            delete process.env[varName];
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    });
});
