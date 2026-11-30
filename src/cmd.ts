/**
 * Runs the shell commands of the action, logging their output and failing on
 * their errors.
 */

import util from "util";
import childProcess from "child_process";

export type Exec = (cmd: string) => Promise<{ stdout: string; stderr: string }>;

export const execAsync: Exec = util.promisify(childProcess.exec);

export async function runCmd(cmd: string, exec: Exec = execAsync): Promise<void> {
    try {
        const { stdout, stderr } = await exec(cmd);
        if (stdout) console.log(stdout);
        if (stderr) console.error(stderr);
    } catch (err) {
        console.error(`There was an error: ${err}`);
        throw err;
    }
}
