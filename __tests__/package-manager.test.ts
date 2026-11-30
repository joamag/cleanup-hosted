/**
 * Unit tests for the recovery of the package manager, src/package-manager.ts
 */

import fs from "fs";
import os from "os";
import path from "path";
import { captureConsole, makeFakeExec, makeTree } from "../__fixtures__/fakes.js";
import { isDpkgInterrupted, recoverPackageManager } from "../src/package-manager.js";

describe("package-manager.ts", () => {
    it("isDpkgInterrupted is false without an updates directory", () => {
        const root = makeTree(["status"]);
        try {
            expect(isDpkgInterrupted(root)).toBe(false);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("isDpkgInterrupted is false for an updates directory with no journal file", () => {
        const root = makeTree(["status"]);
        fs.mkdirSync(path.join(root, "updates"));
        try {
            expect(isDpkgInterrupted(root)).toBe(false);
            fs.writeFileSync(path.join(root, "updates", "tmp.i"), "");
            expect(isDpkgInterrupted(root)).toBe(false);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("isDpkgInterrupted is true with a journal file in the updates directory", () => {
        const root = makeTree(["updates/0000"]);
        try {
            expect(isDpkgInterrupted(root)).toBe(true);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("recoverPackageManager skips on the platforms other than linux", async () => {
        const exec = makeFakeExec();
        const cap = captureConsole();
        const root = makeTree(["updates/0000"]);
        try {
            await recoverPackageManager("win32", root, exec);
            await recoverPackageManager("darwin", root, exec);
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
        expect(exec.calls).toEqual([]);
        expect(cap.captured.warn[0]).toMatch(/not supported on win32/);
        expect(cap.captured.warn[1]).toMatch(/not supported on darwin/);
    });

    it("recoverPackageManager skips when there's no dpkg", async () => {
        const exec = makeFakeExec();
        const cap = captureConsole();
        try {
            await recoverPackageManager(
                "linux",
                path.join(os.tmpdir(), "cleanup-hosted-missing"),
                exec
            );
        } finally {
            cap.restore();
        }
        expect(exec.calls).toEqual([]);
        expect(cap.captured.warn[0]).toMatch(/no supported package manager found/);
    });

    it("recoverPackageManager skips when dpkg was not interrupted", async () => {
        const exec = makeFakeExec();
        const cap = captureConsole();
        const root = makeTree(["status"]);
        try {
            await recoverPackageManager("linux", root, exec);
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
        expect(exec.calls).toEqual([]);
        expect(cap.captured.warn[0]).toMatch(/dpkg was not interrupted/);
    });

    it("recoverPackageManager configures the pending packages of an interrupted dpkg", async () => {
        const exec = makeFakeExec();
        const cap = captureConsole();
        const root = makeTree(["updates/0000"]);
        const sudo = process.getuid && process.getuid() !== 0 ? "sudo -n " : "";
        try {
            await recoverPackageManager("linux", root, exec);
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
        expect(exec.calls).toEqual([`${sudo}env DEBIAN_FRONTEND=noninteractive dpkg --configure -a`]);
        expect(cap.captured.warn[0]).toMatch(/Recovered the interrupted dpkg/);
    });

    it("recoverPackageManager warns and does not fail when the recovery fails", async () => {
        const exec = makeFakeExec(new Error("sudo: a password is required"));
        const cap = captureConsole();
        const root = makeTree(["updates/0000"]);
        try {
            await recoverPackageManager("linux", root, exec);
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
        expect(exec.calls.length).toBe(1);
        expect(cap.captured.warn[0]).toMatch(
            /Failed to recover the interrupted dpkg \(Error: sudo: a password is required\)/
        );
    });
});
