/**
 * Recovers a dpkg left interrupted by a previous job, with dpkg --configure -a,
 * so that the next package installs do not fail.
 */

import process from "process";
import fs from "fs";
import path from "path";
import { Exec, execAsync, runCmd } from "./cmd.js";

export function isDpkgInterrupted(dpkgPath: string = "/var/lib/dpkg"): boolean {
    const updatesPath = path.join(dpkgPath, "updates");
    if (!fs.existsSync(updatesPath)) return false;
    return fs.readdirSync(updatesPath).some(name => /^[0-9]+$/.test(name));
}

export async function recoverPackageManager(
    platform: string = process.platform,
    dpkgPath: string = "/var/lib/dpkg",
    exec: Exec = execAsync
): Promise<void> {
    if (platform !== "linux") {
        console.warn(`Skipping package manager recovery, not supported on ${platform}`);
        return;
    }
    if (!fs.existsSync(dpkgPath)) {
        console.warn("Skipping package manager recovery, no supported package manager found");
        return;
    }
    if (!isDpkgInterrupted(dpkgPath)) {
        console.warn("Skipping package manager recovery, dpkg was not interrupted");
        return;
    }
    const sudo = process.getuid && process.getuid() !== 0 ? "sudo -n " : "";
    try {
        await runCmd(`${sudo}env DEBIAN_FRONTEND=noninteractive dpkg --configure -a`, exec);
    } catch (err) {
        console.warn(`Failed to recover the interrupted dpkg (${err})`);
        return;
    }
    console.warn("Recovered the interrupted dpkg (dpkg --configure -a)");
}
