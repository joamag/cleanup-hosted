/**
 * Unit tests for the removal of the stale git locks and of the half cloned
 * submodules, src/git.ts
 */

import fs from "fs";
import os from "os";
import path from "path";
import { captureConsole, makeFakeRemove, makeTree } from "../__fixtures__/fakes.js";
import {
    findGitLocks,
    findHalfCloned,
    isHalfCloned,
    removeGitLocks,
    removeHalfCloned
} from "../src/git.js";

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

    it("isHalfCloned is only true for a HEAD whose branch does not exist", () => {
        const root = makeTree([
            "half/HEAD",
            "commit/HEAD",
            "branch/HEAD",
            "branch/refs/heads/master",
            "packed/HEAD",
            "packed/packed-refs",
            "reftable/HEAD",
            "reftable/reftable/tables.list",
            "empty/config"
        ]);
        for (const name of ["half", "branch", "packed", "reftable"]) {
            fs.writeFileSync(path.join(root, name, "HEAD"), "ref: refs/heads/master\n");
        }
        fs.writeFileSync(path.join(root, "commit", "HEAD"), `${"a".repeat(40)}\n`);
        try {
            const halfCloned = fs
                .readdirSync(root)
                .filter(name => isHalfCloned(path.join(root, name)));
            expect(halfCloned).toEqual(["half"]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("findHalfCloned ignores the git directories outside of the path", () => {
        const root = makeTree(["libs/pushi/.git"]);
        const other = makeTree(["HEAD"]);
        fs.writeFileSync(path.join(other, "HEAD"), "ref: refs/heads/.invalid\n");
        fs.writeFileSync(path.join(root, "libs", "pushi", ".git"), `gitdir: ${other}\n`);
        try {
            expect(isHalfCloned(other)).toBe(true);
            expect(findHalfCloned(root)).toEqual([]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
            fs.rmSync(other, { recursive: true, force: true });
        }
    });

    it("removeHalfCloned skips when env var is unset", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const varName = "TEST_WORKSPACE_UNSET";
        delete process.env[varName];
        try {
            await removeHalfCloned(varName, remove);
        } finally {
            cap.restore();
        }
        expect(remove.calls).toEqual([]);
        expect(cap.captured.warn.length).toBe(1);
        expect(cap.captured.warn[0]).toMatch(/Skipping half cloned removal/);
    });

    it("removeHalfCloned skips when the path does not exist", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const varName = "TEST_WORKSPACE_MISSING";
        process.env[varName] = path.join(os.tmpdir(), "cleanup-hosted-missing");
        try {
            await removeHalfCloned(varName, remove);
        } finally {
            cap.restore();
            delete process.env[varName];
        }
        expect(remove.calls).toEqual([]);
        expect(cap.captured.warn.length).toBe(1);
        expect(cap.captured.warn[0]).toMatch(/Skipping half cloned removal, .* does not exist/);
    });

    it("removeHalfCloned removes only the submodules that were left half cloned", async () => {
        const cap = captureConsole();
        const varName = "TEST_WORKSPACE_REAL";
        const files: Record<string, [string, boolean]> = {
            ".git/HEAD": ["ref: refs/heads/master", false],
            ".git/modules/libs/pushi/HEAD": ["ref: refs/heads/.invalid", true],
            ".git/modules/libs/pushi/config": ["", true],
            ".git/modules/libs/uxf/HEAD": ["ref: refs/heads/.invalid", true],
            ".git/modules/libs/jquery/HEAD": ["b".repeat(40), false],
            "libs/pushi/.git": ["gitdir: ../../.git/modules/libs/pushi", true],
            "libs/jquery/.git": ["gitdir: ../../.git/modules/libs/jquery", false],
            "libs/jquery/jquery.js": ["", false],
            "libs/former/.git": ["gitdir: ../../.git/modules/libs/former", false],
            "package.json": ["", false]
        };
        const workspace = makeTree([...Object.keys(files), "libs/uxf/.git"]);
        const uxfPath = path.join(workspace, ".git", "modules", "libs", "uxf");
        for (const [name, [contents]] of Object.entries(files)) {
            fs.writeFileSync(path.join(workspace, name), `${contents}\n`);
        }
        fs.writeFileSync(path.join(workspace, "libs", "uxf", ".git"), `gitdir: ${uxfPath}\n`);
        process.env[varName] = workspace;
        try {
            await removeHalfCloned(varName);
            for (const [name, [, removed]] of Object.entries(files)) {
                expect([name, fs.existsSync(path.join(workspace, name))]).toEqual([name, !removed]);
            }
            expect(fs.readdirSync(path.join(workspace, "libs", "uxf"))).toEqual([]);
        } finally {
            cap.restore();
            delete process.env[varName];
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    });
});
