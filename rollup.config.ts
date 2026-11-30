/**
 * The Rollup configuration, bundling the action from src/index.ts, with its
 * dependencies, into the single ES module dist/index.js that the runner runs.
 */

import commonjs from "@rollup/plugin-commonjs";
import nodeResolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";

const config = {
    input: "src/index.ts",
    output: {
        esModule: true,
        file: "dist/index.js",
        format: "es",
        sourcemap: true
    },
    plugins: [typescript(), nodeResolve({ preferBuiltins: true }), commonjs()]
};

export default config;
