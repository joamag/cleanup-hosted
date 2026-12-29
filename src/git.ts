/**
 * Finds and removes the stale git locks (the .lock files inside .git
 * directories) and the half cloned submodules left in the workspace by
 * interrupted jobs.
 */

import process from "process";
import fs from "fs";
import path from "path";
import { Remove, removePath } from "./remove.js";

export function findGitLocks(dirPath: string, inGit: boolean = false): string[] {
    const locks: string[] = [];
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const entryPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            locks.push(...findGitLocks(entryPath, inGit || entry.name === ".git"));
        } else if (inGit && entry.isFile() && entry.name.endsWith(".lock")) {
            locks.push(entryPath);
        }
    }
    return locks;
}

export async function removeGitLocks(
    workspaceEnv: string = "GITHUB_WORKSPACE",
    remove: Remove = removePath
): Promise<void> {
    const workspacePath = process.env[workspaceEnv];
    if (workspacePath === undefined) {
        console.warn(`Skipping git locks removal, ${workspaceEnv} env does not exist`);
        return;
    }
    if (!fs.existsSync(workspacePath)) {
        console.warn(`Skipping git locks removal, ${workspacePath} does not exist`);
        return;
    }
    for (const lockPath of findGitLocks(workspacePath)) {
        await remove(lockPath);
    }
    console.warn(`Removed git locks using $${workspaceEnv} (${workspacePath})`);
}

export function isHalfCloned(gitPath: string): boolean {
    // the HEAD of an interrupted clone is still the initial one, a branch that
    // does not exist, while the one of a submodule in use is a commit
    const headPath = path.join(gitPath, "HEAD");
    if (!fs.existsSync(headPath)) return false;
    const head = fs.readFileSync(headPath, "utf8").trim();
    if (!head.startsWith("ref: ")) return false;
    return !["packed-refs", "reftable", head.slice(5)].some(name =>
        fs.existsSync(path.join(gitPath, name))
    );
}

export function findHalfCloned(dirPath: string, rootPath: string = dirPath): string[] {
    const paths: string[] = [];
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const entryPath = path.join(dirPath, entry.name);
        if (entry.isDirectory() && entry.name !== ".git") {
            paths.push(...findHalfCloned(entryPath, rootPath));
        } else if (entry.isFile() && entry.name === ".git") {
            // the .git file of a submodule has the path of its git directory,
            // and git only clones the submodule again without both of them, the
            // directories outside of the root never being part of the result
            const contents = fs.readFileSync(entryPath, "utf8").trim();
            const gitPath = path.resolve(dirPath, contents.replace("gitdir: ", ""));
            if (!gitPath.startsWith(rootPath + path.sep)) continue;
            if (isHalfCloned(gitPath)) paths.push(entryPath, gitPath);
        }
    }
    return paths;
}

export async function removeHalfCloned(
    workspaceEnv: string = "GITHUB_WORKSPACE",
    remove: Remove = removePath
): Promise<void> {
    const workspacePath = process.env[workspaceEnv];
    if (workspacePath === undefined) {
        console.warn(`Skipping half cloned removal, ${workspaceEnv} env does not exist`);
        return;
    }
    if (!fs.existsSync(workspacePath)) {
        console.warn(`Skipping half cloned removal, ${workspacePath} does not exist`);
        return;
    }
    for (const targetPath of findHalfCloned(workspacePath)) {
        await remove(targetPath);
    }
    console.warn(`Removed half cloned submodules using $${workspaceEnv} (${workspacePath})`);
}
