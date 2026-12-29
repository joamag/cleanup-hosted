/**
 * The main logic of the action: reads its inputs and runs each of the cleanups
 * they enable, keeping the mount points unless told otherwise.
 */

import * as core from "@actions/core";
import { Exec, execAsync } from "./cmd.js";
import { recoverPackageManager } from "./package-manager.js";
import { removeGitLocks, removeHalfCloned } from "./git.js";
import {
    Remove,
    readMountPoints,
    removeHomeCache,
    removeHomeColony,
    removePath,
    removeTemp,
    removeTools
} from "./remove.js";

export type GetInput = (name: string) => string;

export async function removeAll(
    getInput: GetInput = core.getInput,
    remove: Remove = removePath,
    exec: Exec = execAsync,
    mountInfoPath: string | undefined = undefined
): Promise<void> {
    // the mount points (eg: the persistent caches bind mounted into a
    // self-hosted runner) are kept, unless explicitly disabled
    const mountPoints = getInput("keep-mounts") === "false" ? [] : readMountPoints(mountInfoPath);
    if (getInput("recover-package-manager") === "true") {
        await recoverPackageManager(undefined, undefined, exec);
    }
    if (getInput("remove-temp") === "true") await removeTemp(undefined, remove, mountPoints);
    if (getInput("remove-home-cache") === "true") {
        await removeHomeCache(undefined, remove, mountPoints);
    }
    if (getInput("remove-home-colony") === "true") {
        await removeHomeColony(undefined, remove, mountPoints);
    }
    if (getInput("remove-tools") === "true") await removeTools(undefined, remove, mountPoints);
    if (getInput("remove-git-locks") === "true") await removeGitLocks(undefined, remove);
    if (getInput("remove-half-cloned") === "true") await removeHalfCloned(undefined, remove);
}

export async function run(): Promise<void> {
    try {
        await removeAll();
    } catch (error) {
        core.setFailed((error as Error).message);
    }
}
