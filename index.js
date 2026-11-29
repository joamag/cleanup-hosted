const util = require("util");
const process = require("process");
const childProcess = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const core = require("@actions/core");

const execAsync = util.promisify(childProcess.exec);

async function runCmd(cmd, exec = execAsync) {
    try {
        const { stdout, stderr } = await exec(cmd);
        if (stdout) console.log(stdout);
        if (stderr) console.error(stderr);
    } catch (err) {
        console.error(`There was an error: ${err}`);
        throw err;
    }
}

async function removePath(targetPath, rm = fs.promises.rm) {
    await rm(targetPath, { recursive: true, force: true });
}

function readMountPoints(mountInfoPath = "/proc/self/mountinfo") {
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

function canonicalPath(targetPath, realpath = fs.realpathSync) {
    // the mount points are physical paths, so the parent of the target is
    // resolved to its real path, while the target itself is kept as it is,
    // so that a symbolic link is removed and not followed
    const resolved = path.resolve(targetPath);
    try {
        return path.join(realpath(path.dirname(resolved)), path.basename(resolved));
    } catch (err) {
        return resolved;
    }
}

async function removeKeepingMounts(targetPath, mountPoints = [], remove = removePath) {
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

async function removeTemp(tempPath = os.tmpdir(), remove = removePath, mountPoints = []) {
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

async function removeHomeCache(
    homeCachePath = path.join(os.homedir(), ".cache"),
    remove = removePath,
    mountPoints = []
) {
    await removeKeepingMounts(homeCachePath, mountPoints, remove);
    console.warn(`Removed ${homeCachePath} directory`);
}

async function removeHomeColony(
    homeColonyPath = path.join(os.homedir(), ".colony"),
    remove = removePath,
    mountPoints = []
) {
    await removeKeepingMounts(homeColonyPath, mountPoints, remove);
    console.warn(`Removed ${homeColonyPath} directory`);
}

async function removeTools(toolsEnv = "AGENT_TOOLSDIRECTORY", remove = removePath, mountPoints = []) {
    const toolsPath = process.env[toolsEnv];
    if (toolsPath === undefined) {
        console.warn(`Skipping tools removal, ${toolsEnv} env does not exist`);
        return;
    }
    await removeKeepingMounts(toolsPath, mountPoints, remove);
    console.warn(`Removed tools directory using $${toolsEnv} (${toolsPath})`);
}

function findGitLocks(dirPath, inGit = false) {
    const locks = [];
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

async function removeGitLocks(workspaceEnv = "GITHUB_WORKSPACE", remove = removePath) {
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

function isDpkgInterrupted(dpkgPath = "/var/lib/dpkg") {
    const updatesPath = path.join(dpkgPath, "updates");
    if (!fs.existsSync(updatesPath)) return false;
    return fs.readdirSync(updatesPath).some(name => /^[0-9]+$/.test(name));
}

async function recoverPackageManager(
    platform = process.platform,
    dpkgPath = "/var/lib/dpkg",
    exec = execAsync
) {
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

async function removeAll(
    getInput = core.getInput,
    remove = removePath,
    exec = execAsync,
    mountInfoPath = undefined
) {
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
}

async function action() {
    try {
        await removeAll();
    } catch (error) {
        core.setFailed(error.message);
    }
}

if (require.main === module) {
    action();
}

module.exports = {
    runCmd,
    removePath,
    readMountPoints,
    canonicalPath,
    removeKeepingMounts,
    removeTemp,
    removeHomeCache,
    removeHomeColony,
    removeTools,
    findGitLocks,
    removeGitLocks,
    isDpkgInterrupted,
    recoverPackageManager,
    removeAll,
    action
};
