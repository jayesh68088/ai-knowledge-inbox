import { run } from "./sites-env.mjs";
import { validateArtifact } from "./validate-artifact.mjs";

console.log("Running bounded vinext build...");
await run("vinext", ["build"], { timeoutMs: 180_000 });
await validateArtifact();
