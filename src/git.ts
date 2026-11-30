/**
 * Finds and removes the stale git locks (the .lock files inside .git
 * directories) left in the workspace by interrupted jobs.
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
