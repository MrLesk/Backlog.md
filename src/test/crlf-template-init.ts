/**
 * Child-process script for agent-instructions.test.ts. On Windows, Git checks the repository's Markdown out with
 * CRLF (`* text=auto` in .gitattributes), and a binary built there bundles cli-agent-nudge.md that way. This script
 * loads the real source with that file served in CRLF, runs init twice in the current folder and prints the actions.
 */
import { plugin } from "bun";

plugin({
	name: "crlf-cli-agent-nudge",
	setup(build) {
		build.onLoad({ filter: /cli-agent-nudge\.md$/ }, async ({ path }) => {
			const lf = (await Bun.file(path).text()).replaceAll("\r\n", "\n");
			return { exports: { default: lf.replaceAll("\n", "\r\n") }, loader: "object" };
		});
	},
});

// Imported after the plugin is registered, so the source bundles the CRLF template.
const { addAgentInstructions } = await import("../agent-instructions.ts");
const first = await addAgentInstructions(process.cwd());
const second = await addAgentInstructions(process.cwd());
console.log(JSON.stringify([first, second].map((results) => results.map((result) => result.action))));
