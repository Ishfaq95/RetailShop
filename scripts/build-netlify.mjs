import { execSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build as bundle } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, "dist", "netlify");

function build(workspace, args = "") {
  execSync(`npm run build --workspace=@retail/${workspace} ${args}`, { cwd: root, stdio: "inherit" });
}

build("shared");
build("backend");
// Bundle the API so Netlify does not have to follow the workspace link to @retail/shared.
await bundle({
  entryPoints: [join(root, "apps", "backend", "dist", "serverless.js")],
  outfile: join(root, "dist", "functions", "serverless.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  logLevel: "error",
});
build("customer-web", "-- --mode netlify");
build("web", "-- --mode netlify");

rmSync(output, { recursive: true, force: true });
cpSync(join(root, "apps", "customer-web", "dist"), output, { recursive: true });
cpSync(join(root, "apps", "web", "dist"), join(output, "admin"), { recursive: true });

// The bundled API cannot read Swagger UI assets from disk, so they are served as static files.
const swaggerDir = dirname(createRequire(join(root, "apps", "backend", "package.json")).resolve("swagger-ui-dist/package.json"));
mkdirSync(join(output, "api", "docs"), { recursive: true });
for (const file of ["swagger-ui.css", "swagger-ui-bundle.js", "swagger-ui-standalone-preset.js", "favicon-16x16.png", "favicon-32x32.png"]) {
  cpSync(join(swaggerDir, file), join(output, "api", "docs", file));
}
console.log(`Netlify site written to ${output}`);
