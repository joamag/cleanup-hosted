/**
 * The removals of the action (the temporary directory, the home caches,
 * Colony's home and the tool cache), which keep the mount points of the runner.
 */

import process from "process";
import fs from "fs";
import os from "os";
import path from "path";

export type Remove = (targetPath: string) => Promise<void>;

export type RealPath = (targetPath: string) => string;

export type Rm = (targetPath: string, options: fs.RmOptions) => Promise<unknown>;

export async function removePath(targetPath: string, rm: Rm = fs.promises.rm): Promise<void> {
    await rm(targetPath, { recursive: true, force: true });
}

export function readMountPoints(mountInfoPath: string = "/proc/self/mountinfo"): string[] {
    if (!fs.existsSync(mountInfoPath)) return [];
    return fs
        .readFileSync(mountInfoPath, "utf8")
        .split("\n")
        .filter(line => line.trim())
        .map(line =>
            line
                .split(" ")[4]
                .replace(/\\([0-7]{3})/g, (_, code) => String.fromCharCode(parseInt(code, 8)))
        );
}

export function canonicalPath(targetPath: string, realpath: RealPath = fs.realpathSync): string {
    // the mount points are physical paths, so the parent of the target is
    // resolved to its real path, while the target itself is kept as it is,
    // so that a symbolic link is removed and not followed
    const resolved = path.resolve(targetPath);
    try {
        return path.join(realpath(path.dirname(resolved)), path.basename(resolved));
    } catch {
        return resolved;
    }
}

export async function removeKeepingMounts(
    targetPath: string,
    mountPoints: string[] = [],
    remove: Remove = removePath
): Promise<void> {
    const target = canonicalPath(targetPath);
    const inside = mountPoints.filter(
        mount => mount === target || mount.startsWith(target + path.sep)
    );
    if (inside.length === 0) {
        await remove(targetPath);
        return;
    }
    if (inside.includes(target)) {
        console.warn(`Keeping ${targetPath}, it is a mount point (eg: a persistent cache)`);
        return;
    }
    for (const name of fs.readdirSync(target)) {
        await removeKeepingMounts(path.join(target, name), inside, remove);
    }
}

export async function removeTemp(
    tempPath: string = os.tmpdir(),
    remove: Remove = removePath,
    mountPoints: string[] = []
): Promise<void> {
    if (!fs.existsSync(tempPath)) {
        console.warn(`Skipping temp removal, ${tempPath} does not exist`);
        return;
    }
    for (const name of fs.readdirSync(tempPath)) {
        try {
            await removeKeepingMounts(path.join(tempPath, name), mountPoints, remove);
        } catch (err) {
            console.warn(`Skipping ${path.join(tempPath, name)}, it could not be removed (${err})`);
        }
    }
    console.warn(`Removed the contents of ${tempPath} directory`);
}

export async function removeHomeCache(
    homeCachePath: string = path.join(os.homedir(), ".cache"),
    remove: Remove = removePath,
    mountPoints: string[] = []
): Promise<void> {
    await removeKeepingMounts(homeCachePath, mountPoints, remove);
    console.warn(`Removed ${homeCachePath} directory`);
}

export async function removeHomeColony(
    homeColonyPath: string = path.join(os.homedir(), ".colony"),
    remove: Remove = removePath,
    mountPoints: string[] = []
): Promise<void> {
    await removeKeepingMounts(homeColonyPath, mountPoints, remove);
    console.warn(`Removed ${homeColonyPath} directory`);
}

export async function removeTools(
    toolsEnv: string = "AGENT_TOOLSDIRECTORY",
    remove: Remove = removePath,
    mountPoints: string[] = []
): Promise<void> {
    const toolsPath = process.env[toolsEnv];
    if (toolsPath === undefined) {
        console.warn(`Skipping tools removal, ${toolsEnv} env does not exist`);
        return;
    }
    await removeKeepingMounts(toolsPath, mountPoints, remove);
    console.warn(`Removed tools directory using $${toolsEnv} (${toolsPath})`);
}
