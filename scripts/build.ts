import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import tailwind from "bun-plugin-tailwind";

type PackageJson = {
	version: string;
};

const packageJson = (await Bun.file("package.json").json()) as PackageJson;
const outfile = process.env.BACKLOG_BUILD_OUTFILE ?? "dist/backlog";
const outdir = process.env.BACKLOG_BUILD_OUTDIR;
const version = process.env.BACKLOG_BUILD_VERSION ?? packageJson.version;
const target = process.env.BACKLOG_BUILD_TARGET;
const executablePath = process.env.BACKLOG_BUILD_EXECUTABLE_PATH;
if (!outdir && target && !executablePath) {
	throw new Error("Cross-target builds require a checksum-verified BACKLOG_BUILD_EXECUTABLE_PATH");
}
const hostTarget = `bun-${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;
// Bun 1.5 added ahead-of-time compilation (AOT) and trimming. AOT only builds for the platform it runs on,
// so cross-target builds use bytecode. Their trimming removes only the embedded `bun` command line, which
// Backlog never runs.
const bunSupportsAotAndTrim = Bun.semver.satisfies(Bun.version, ">=1.5.0");
const useAot = bunSupportsAotAndTrim && (!target || target === hostTarget);
const outputDirectory = outdir ?? dirname(outfile);

if (outputDirectory !== ".") {
	await mkdir(outputDirectory, { recursive: true });
}

const result = await Bun.build({
	entrypoints: ["src/cli.ts"],
	target: "bun",
	minify: true,
	// Native builds otherwise turn the Markdown in AGENTS.md and the CLI guides into HTML.
	loader: { ".md": "text" },
	define: {
		__EMBEDDED_VERSION__: JSON.stringify(version),
		"process.env.NODE_ENV": JSON.stringify("production"),
	},
	plugins: [tailwind],
	features: ["embedded-browser"],
	...(outdir
		? { outdir }
		: {
				format: "esm",
				bytecode: !useAot,
				compile: {
					...(useAot ? { aot: true } : {}),
					...(bunSupportsAotAndTrim ? { trim: true } : {}),
					outfile,
					autoloadBunfig: false,
					autoloadDotenv: false,
					...(executablePath ? { executablePath } : {}),
					...(target ? { target: target as Bun.Build.CompileTarget } : {}),
				},
			}),
	throw: false,
});

if (!result.success) {
	for (const log of result.logs) {
		console.error(log);
	}
	process.exit(1);
}
if (!outdir) {
	console.log(
		`Built ${outfile} for ${target ?? hostTarget} with ${useAot ? "AOT" : "bytecode"}, ${bunSupportsAotAndTrim ? "trimmed" : "untrimmed"}`,
	);
}
