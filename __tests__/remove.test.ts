/**
 * Unit tests for the removals that keep the mount points, src/remove.ts
 */

import fs from "fs";
import os from "os";
import path from "path";
import { captureConsole, makeFakeRemove, makeTree } from "../__fixtures__/fakes.js";
import {
    canonicalPath,
    readMountPoints,
    removeHomeCache,
    removeHomeColony,
    removeKeepingMounts,
    removePath,
    removeTemp,
    removeTools
} from "../src/remove.js";

const itUnix = process.platform === "win32" ? it.skip : it;

describe("remove.ts", () => {
    it("removePath removes a directory with its contents", async () => {
        const root = makeTree(["a/b/c.txt", "d.txt"]);
        try {
            await removePath(root);
            expect(fs.existsSync(root)).toBe(false);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("removePath ignores a path that does not exist", async () => {
        await expect(
            removePath(path.join(os.tmpdir(), "cleanup-hosted-missing"))
        ).resolves.toBeUndefined();
    });

    it("removePath removes recursively and with force", async () => {
        const calls: unknown[][] = [];
        const rm = async (...args: unknown[]) => calls.push(args);
        await removePath("/some/path", rm);
        expect(calls).toEqual([["/some/path", { recursive: true, force: true }]]);
    });

    it("readMountPoints reads the mount points of a mountinfo file", () => {
        const root = makeTree([]);
        const mountInfoPath = path.join(root, "mountinfo");
        fs.writeFileSync(
            mountInfoPath,
            [
                "22 1 0:21 / / rw,relatime - overlay overlay rw",
                "35 22 252:0 /cache/pip /root/.cache/pip rw,relatime - ext4 /dev/vda rw",
                "36 22 252:0 /cache/my\\040tools /opt/my\\040tools rw,relatime - ext4 /dev/vda rw",
                ""
            ].join("\n")
        );
        try {
            expect(readMountPoints(mountInfoPath)).toEqual([
                "/",
                "/root/.cache/pip",
                "/opt/my tools"
            ]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("readMountPoints is empty without a mountinfo file", () => {
        expect(readMountPoints(path.join(os.tmpdir(), "cleanup-hosted-no-mountinfo"))).toEqual([]);
    });

    itUnix("canonicalPath resolves the parent of a path to its real path", () => {
        const root = makeTree(["real/a"]);
        fs.symlinkSync(path.join(root, "real"), path.join(root, "linked"));
        try {
            expect(canonicalPath(path.join(root, "linked", "a"))).toBe(path.join(root, "real", "a"));
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    itUnix("canonicalPath keeps the path itself when it is a symbolic link", () => {
        const root = makeTree(["real/a"]);
        fs.symlinkSync(path.join(root, "real"), path.join(root, "linked"));
        try {
            expect(canonicalPath(path.join(root, "linked"))).toBe(path.join(root, "linked"));
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("canonicalPath falls back to the resolved path when the parent does not exist", () => {
        const missingPath = path.join(os.tmpdir(), "cleanup-hosted-missing", "a");
        expect(canonicalPath(missingPath)).toBe(path.resolve(missingPath));
        expect(
            canonicalPath("relative/a", () => {
                throw new Error("denied");
            })
        ).toBe(path.resolve("relative/a"));
    });

    it("removeKeepingMounts removes a path with no mount point in it", async () => {
        const remove = makeFakeRemove();
        await removeKeepingMounts("/home/.cache", ["/", "/data"], remove);
        expect(remove.calls).toEqual(["/home/.cache"]);
    });

    it("removeKeepingMounts removes a real tree when there is no mount point", async () => {
        const root = makeTree(["a/b/c.txt", "d.txt"]);
        try {
            await removeKeepingMounts(root);
            expect(fs.existsSync(root)).toBe(false);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("removeKeepingMounts keeps a path that is a mount point", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const toolsPath = path.resolve("/opt/hostedtoolcache");
        try {
            await removeKeepingMounts(toolsPath, [path.resolve("/"), toolsPath], remove);
        } finally {
            cap.restore();
        }
        expect(remove.calls).toEqual([]);
        expect(cap.captured.warn[0]).toMatch(/Keeping .*hostedtoolcache, it is a mount point/);
    });

    it("removeKeepingMounts removes the entries around a mount point, keeping it", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const root = makeTree(["pip/http/a", "ms-playwright/chromium/b", "black/c", "file"]);
        const mounts = ["/", path.join(root, "pip"), path.join(root, "ms-playwright", "chromium")];
        try {
            await removeKeepingMounts(root, mounts, remove);
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
        expect(remove.calls.sort()).toEqual(
            [path.join(root, "black"), path.join(root, "file")].sort()
        );
        expect(cap.captured.warn.length).toBe(2);
    });

    itUnix("removeKeepingMounts keeps a mount point below a symbolic link", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const root = makeTree(["real/.cache/pip/a", "real/.cache/other/b"]);
        fs.symlinkSync(path.join(root, "real"), path.join(root, "home"));
        try {
            await removeKeepingMounts(
                path.join(root, "home", ".cache"),
                [path.join(root, "real", ".cache", "pip")],
                remove
            );
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
        expect(remove.calls).toEqual([path.join(root, "real", ".cache", "other")]);
        expect(cap.captured.warn[0]).toMatch(/Keeping .*pip, it is a mount point/);
    });

    it("removeTemp uses the temp directory of the system by default", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        try {
            await removeTemp(undefined, remove);
        } finally {
            cap.restore();
        }
        for (const targetPath of remove.calls) {
            expect(path.dirname(targetPath)).toBe(os.tmpdir());
        }
        expect(cap.captured.warn.at(-1)).toBe(`Removed the contents of ${os.tmpdir()} directory`);
    });

    it("removeTemp removes the contents of a custom path, keeping the path", async () => {
        const root = makeTree(["a/b.txt", "c.txt"]);
        const cap = captureConsole();
        try {
            await removeTemp(root);
            expect(fs.existsSync(root)).toBe(true);
            expect(fs.readdirSync(root)).toEqual([]);
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("removeTemp keeps going when an entry can not be removed", async () => {
        const root = makeTree(["a.txt", "b.txt"]);
        const remove = makeFakeRemove([path.join(root, "a.txt")]);
        const cap = captureConsole();
        try {
            await removeTemp(root, remove);
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
        expect(remove.calls.sort()).toEqual([path.join(root, "a.txt"), path.join(root, "b.txt")]);
        expect(cap.captured.warn.length).toBe(2);
        expect(cap.captured.warn[0]).toMatch(/a\.txt, it could not be removed \(Error: busy\)/);
    });

    it("removeTemp skips when the path does not exist", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        try {
            await removeTemp(path.join(os.tmpdir(), "cleanup-hosted-missing"), remove);
        } finally {
            cap.restore();
        }
        expect(remove.calls).toEqual([]);
        expect(cap.captured.warn[0]).toMatch(/Skipping temp removal, .* does not exist/);
    });

    it("removeHomeCache uses the .cache directory of the home by default", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        try {
            await removeHomeCache(undefined, remove);
        } finally {
            cap.restore();
        }
        expect(remove.calls).toEqual([path.join(os.homedir(), ".cache")]);
    });

    it("removeHomeCache keeps the mount points in the .cache directory", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const root = makeTree(["pip/a", "other/b"]);
        try {
            await removeHomeCache(root, remove, [path.join(root, "pip")]);
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
        expect(remove.calls).toEqual([path.join(root, "other")]);
    });

    it("removeHomeColony uses the .colony directory of the home by default", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        try {
            await removeHomeColony(undefined, remove);
        } finally {
            cap.restore();
        }
        expect(remove.calls).toEqual([path.join(os.homedir(), ".colony")]);
    });

    it("removeHomeColony propagates a failure of the removal", async () => {
        const remove = makeFakeRemove(["/home/.colony"]);
        await expect(removeHomeColony("/home/.colony", remove)).rejects.toThrow(/busy/);
    });

    it("removeTools skips when env var is unset", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const varName = "TEST_TOOLS_DIR_UNSET";
        delete process.env[varName];
        try {
            await removeTools(varName, remove);
        } finally {
            cap.restore();
        }
        expect(remove.calls).toEqual([]);
        expect(cap.captured.warn.length).toBe(1);
        expect(cap.captured.warn[0]).toMatch(/Skipping tools removal/);
    });

    it("removeTools removes the path when env var is set", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const varName = "TEST_TOOLS_DIR_SET";
        process.env[varName] = path.join(os.tmpdir(), "hostedtoolcache");
        try {
            await removeTools(varName, remove);
        } finally {
            cap.restore();
            delete process.env[varName];
        }
        expect(remove.calls).toEqual([path.join(os.tmpdir(), "hostedtoolcache")]);
    });

    it("removeTools keeps the tools directory when it is a mount point", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const varName = "TEST_TOOLS_DIR_MOUNTED";
        const toolsPath = path.join(fs.realpathSync(os.tmpdir()), "hostedtoolcache");
        process.env[varName] = toolsPath;
        try {
            await removeTools(varName, remove, [toolsPath]);
        } finally {
            cap.restore();
            delete process.env[varName];
        }
        expect(remove.calls).toEqual([]);
        expect(cap.captured.warn[0]).toMatch(/Keeping .*hostedtoolcache, it is a mount point/);
    });
});
