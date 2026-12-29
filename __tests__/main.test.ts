/**
 * Unit tests for the action's main functionality, src/main.ts
 *
 * The core module is mocked, so that the actual '@actions/core' module is
 * not imported, with the mock declared before the module being tested is
 * imported (dynamically), so that it is used in place of the dependency.
 */

import { jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";
import * as core from "../__fixtures__/core.js";
import { captureConsole, makeFakeExec, makeFakeRemove, makeTree } from "../__fixtures__/fakes.js";

jest.unstable_mockModule("@actions/core", () => core);

const { removeAll, run } = await import("../src/main.js");

describe("main.ts", () => {
    afterEach(() => {
        jest.resetAllMocks();
    });

    it("removeAll runs only the steps whose input is 'true'", async () => {
        const remove = makeFakeRemove();
        const exec = makeFakeExec();
        const cap = captureConsole();
        const inputs: Record<string, string> = {
            "remove-temp": "false",
            "remove-home-cache": "true",
            "remove-home-colony": "true",
            "remove-tools": "false",
            "remove-git-locks": "false",
            "recover-package-manager": "false"
        };
        const getInput = (name: string) => inputs[name];
        try {
            await removeAll(getInput, remove, exec);
        } finally {
            cap.restore();
        }
        expect(remove.calls).toEqual([
            path.join(os.homedir(), ".cache"),
            path.join(os.homedir(), ".colony")
        ]);
        expect(exec.calls).toEqual([]);
    });

    it("removeAll runs nothing when all inputs are 'false'", async () => {
        const remove = makeFakeRemove();
        const exec = makeFakeExec();
        const cap = captureConsole();
        const getInput = () => "false";
        try {
            await removeAll(getInput, remove, exec);
        } finally {
            cap.restore();
        }
        expect(remove.calls).toEqual([]);
        expect(exec.calls).toEqual([]);
        expect(cap.captured.warn).toEqual([]);
    });

    it("removeAll removes the contents of the temp directory when its input is 'true'", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const getInput = (name: string) => (name === "remove-temp" ? "true" : "false");
        try {
            await removeAll(getInput, remove, makeFakeExec());
        } finally {
            cap.restore();
        }
        for (const targetPath of remove.calls) {
            expect(path.dirname(targetPath)).toBe(os.tmpdir());
        }
        expect(cap.captured.warn.at(-1)).toBe(`Removed the contents of ${os.tmpdir()} directory`);
    });

    it("removeAll removes the tools directory when its input is 'true'", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const toolsPath = path.join(os.tmpdir(), "cleanup-hosted-tools");
        const previous = process.env.AGENT_TOOLSDIRECTORY;
        process.env.AGENT_TOOLSDIRECTORY = toolsPath;
        const getInput = (name: string) => (name === "remove-tools" ? "true" : "false");
        try {
            await removeAll(getInput, remove, makeFakeExec());
        } finally {
            cap.restore();
            if (previous === undefined) delete process.env.AGENT_TOOLSDIRECTORY;
            else process.env.AGENT_TOOLSDIRECTORY = previous;
        }
        expect(remove.calls).toEqual([toolsPath]);
        expect(cap.captured.warn).toEqual([
            `Removed tools directory using $AGENT_TOOLSDIRECTORY (${toolsPath})`
        ]);
    });

    it("removeAll removes the git locks of the workspace when its input is 'true'", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const workspace = makeTree([".git/index.lock", "yarn.lock"]);
        const previous = process.env.GITHUB_WORKSPACE;
        process.env.GITHUB_WORKSPACE = workspace;
        const getInput = (name: string) => (name === "remove-git-locks" ? "true" : "false");
        try {
            await removeAll(getInput, remove);
        } finally {
            cap.restore();
            if (previous === undefined) delete process.env.GITHUB_WORKSPACE;
            else process.env.GITHUB_WORKSPACE = previous;
            fs.rmSync(workspace, { recursive: true, force: true });
        }
        expect(remove.calls).toEqual([path.join(workspace, ".git", "index.lock")]);
    });

    it("removeAll removes the half cloned submodules when its input is 'true'", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const workspace = makeTree([".git/modules/libs/HEAD", "libs/.git"]);
        const gitPath = path.join(workspace, ".git", "modules", "libs");
        fs.writeFileSync(path.join(gitPath, "HEAD"), "ref: refs/heads/.invalid\n");
        fs.writeFileSync(path.join(workspace, "libs", ".git"), `gitdir: ${gitPath}\n`);
        const previous = process.env.GITHUB_WORKSPACE;
        process.env.GITHUB_WORKSPACE = workspace;
        const getInput = (name: string) => (name === "remove-half-cloned" ? "true" : "false");
        try {
            await removeAll(getInput, remove);
        } finally {
            cap.restore();
            if (previous === undefined) delete process.env.GITHUB_WORKSPACE;
            else process.env.GITHUB_WORKSPACE = previous;
            fs.rmSync(workspace, { recursive: true, force: true });
        }
        expect(remove.calls).toEqual([path.join(workspace, "libs", ".git"), gitPath]);
    });

    it("removeAll recovers the package manager when its input is 'true'", async () => {
        const exec = makeFakeExec();
        const cap = captureConsole();
        const getInput = (name: string) => (name === "recover-package-manager" ? "true" : "false");
        try {
            await removeAll(getInput, makeFakeRemove(), exec);
        } finally {
            cap.restore();
        }
        expect(cap.captured.warn.length).toBe(1);
        expect(cap.captured.warn[0]).toMatch(/package manager recovery|interrupted dpkg/);
    });

    it("removeAll keeps the mount points of the mountinfo file", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const root = makeTree([]);
        const mountInfoPath = path.join(root, "mountinfo");
        const homeCachePath = path.join(fs.realpathSync(os.homedir()), ".cache");
        fs.writeFileSync(mountInfoPath, `35 22 252:0 /pip ${homeCachePath} rw - ext4 /dev/vda rw\n`);
        const inputs: Record<string, string> = { "remove-home-cache": "true", "keep-mounts": "true" };
        const getInput = (name: string) => inputs[name] || "false";
        try {
            await removeAll(getInput, remove, makeFakeExec(), mountInfoPath);
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
        expect(remove.calls).toEqual([]);
    });

    it("removeAll removes the mount points too when keep-mounts is 'false'", async () => {
        const remove = makeFakeRemove();
        const cap = captureConsole();
        const root = makeTree([]);
        const mountInfoPath = path.join(root, "mountinfo");
        const homeCachePath = path.join(os.homedir(), ".cache");
        fs.writeFileSync(mountInfoPath, `35 22 252:0 /pip ${homeCachePath} rw - ext4 /dev/vda rw\n`);
        const inputs: Record<string, string> = {
            "remove-home-cache": "true",
            "keep-mounts": "false"
        };
        const getInput = (name: string) => inputs[name] || "false";
        try {
            await removeAll(getInput, remove, makeFakeExec(), mountInfoPath);
        } finally {
            cap.restore();
            fs.rmSync(root, { recursive: true, force: true });
        }
        expect(remove.calls).toEqual([homeCachePath]);
    });

    it("run does not fail when every step is disabled", async () => {
        core.getInput.mockImplementation(() => "false");
        await run();
        expect(core.getInput).toHaveBeenCalledWith("keep-mounts");
        expect(core.setFailed).not.toHaveBeenCalled();
    });

    it("run marks the action as failed with the message of the error", async () => {
        core.getInput.mockImplementation(() => {
            throw new Error("Input required and not supplied: keep-mounts");
        });
        await run();
        expect(core.setFailed).toHaveBeenNthCalledWith(
            1,
            "Input required and not supplied: keep-mounts"
        );
    });
});
