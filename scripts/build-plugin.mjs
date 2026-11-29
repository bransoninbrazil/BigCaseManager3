import { build } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const dist = "dist";
mkdirSync(dist, { recursive: true });

// All three bundled Meta packages share the same MIT notice.
const resolve = createRequire(import.meta.url);
const reactDom = resolve.resolve("react-dom/package.json");
const notices = [
  resolve.resolve("react/package.json"),
  reactDom,
  createRequire(reactDom).resolve("scheduler/package.json"),
].map(path => readFileSync(join(dirname(path), "LICENSE"), "utf8").trimEnd());
const footer = "/* Bundled licenses for React, React DOM, and Scheduler\n"
  + [...new Set(notices)].join("\n\n") + "\n*/";

const reactDomClientFile = "react-dom/cjs/react-dom-client.production.js";
const replacements = [
  {
    name: "preinitScript",
    search: `function preinitScript(src, options) {
  previousDispatcher.X(src, options);
  var ownerDocument = globalDocument;
  if (ownerDocument && src) {
    var scripts = getResourcesFromRoot(ownerDocument).hoistableScripts,
      key = getScriptKey(src),
      resource = scripts.get(key);
    resource ||
      ((resource = ownerDocument.querySelector(getScriptSelectorFromKey(key))),
      resource ||
        ((src = assign({ src: src, async: !0 }, options)),
        (options = preloadPropsMap.get(key)) &&
          adoptPreloadPropsForScript(src, options),
        (resource = ownerDocument.createElement("script")),
        markNodeAsHoistable(resource),
        setInitialProperties(resource, "link", src),
        ownerDocument.head.appendChild(resource)),
      (resource = {
        type: "script",
        instance: resource,
        count: 1,
        state: null
      }),
      scripts.set(key, resource));
  }
}`,
    replace: `function preinitScript(src, options) {
  previousDispatcher.X(src, options);
}`,
  },
  {
    name: "preinitModuleScript",
    search: `function preinitModuleScript(src, options) {
  previousDispatcher.M(src, options);
  var ownerDocument = globalDocument;
  if (ownerDocument && src) {
    var scripts = getResourcesFromRoot(ownerDocument).hoistableScripts,
      key = getScriptKey(src),
      resource = scripts.get(key);
    resource ||
      ((resource = ownerDocument.querySelector(getScriptSelectorFromKey(key))),
      resource ||
        ((src = assign({ src: src, async: !0, type: "module" }, options)),
        (options = preloadPropsMap.get(key)) &&
          adoptPreloadPropsForScript(src, options),
        (resource = ownerDocument.createElement("script")),
        markNodeAsHoistable(resource),
        setInitialProperties(resource, "link", src),
        ownerDocument.head.appendChild(resource)),
      (resource = {
        type: "script",
        instance: resource,
        count: 1,
        state: null
      }),
      scripts.set(key, resource));
  }
}`,
    replace: `function preinitModuleScript(src, options) {
  previousDispatcher.M(src, options);
}`,
  },
  {
    name: "acquireResource script case",
    search: `      case "script":
        instance$274 = getScriptKey(props.src);
        if (
          (styleProps = hoistableRoot.querySelector(
            getScriptSelectorFromKey(instance$274)
          ))
        )
          return (
            (resource.instance = styleProps),
            markNodeAsHoistable(styleProps),
            styleProps
          );
        instance = props;
        if ((styleProps = preloadPropsMap.get(instance$274)))
          (instance = assign({}, props)),
            adoptPreloadPropsForScript(instance, styleProps);
        hoistableRoot = hoistableRoot.ownerDocument || hoistableRoot;
        styleProps = hoistableRoot.createElement("script");
        markNodeAsHoistable(styleProps);
        setInitialProperties(styleProps, "link", instance);
        hoistableRoot.head.appendChild(styleProps);
        return (resource.instance = styleProps);`,
    replace: `      case "script":
        return resource.instance;`,
  },
];

let patchCount = 0;
const reactDomPatchPlugin = {
  name: "react-dom-no-runtime-script",
  setup(build) {
    build.onLoad({ filter: /react-dom[\\/]cjs[\\/]react-dom-client\.production\.js$/ }, args => {
      patchCount++;
      let contents = readFileSync(args.path, "utf8");
      for (const { name, search, replace } of replacements) {
        const first = contents.indexOf(search);
        if (first === -1) {
          throw new Error(`react-dom patch "${name}" matched zero times`);
        }
        if (contents.indexOf(search, first + 1) !== -1) {
          throw new Error(`react-dom patch "${name}" matched more than once`);
        }
        contents = contents.slice(0, first) + replace + contents.slice(first + search.length);
      }
      if (contents.includes('createElement("script")')) {
        throw new Error('react-dom patch left createElement("script") in the bundle');
      }
      return { contents, loader: "js" };
    });
  },
};

const result = await build({
  entryPoints: ["src/app/main.ts"],
  outfile: join(dist, "main.js"),
  format: "cjs",
  bundle: true,
  splitting: false,
  platform: "browser",
  target: "es2022",
  external: ["obsidian"],
  jsx: "automatic",
  jsxImportSource: "react",
  define: { "process.env.NODE_ENV": '"production"' },
  minify: true,
  metafile: true,
  footer: { js: footer },
  plugins: [reactDomPatchPlugin],
});
if (patchCount !== 1) {
  throw new Error(`react-dom patch plugin ran ${patchCount} times, expected exactly once`);
}
for (const name of Object.keys(result.metafile.inputs)) {
  if (!name.startsWith("src/") && !name.startsWith("node_modules/")) {
    throw new Error(`Unexpected input outside the source and dependency folders: ${name}`);
  }
  if (name.startsWith("src/") && /\/(?:fixtures?|__tests__|tests)\/|(?:\.test\.|test-utils\.|\/testing\.)/.test(name)) {
    throw new Error(`Unexpected test fixture in runtime build: ${name}`);
  }
}
await build({
  entryPoints: ["src/styles/index.css"],
  outfile: join(dist, "styles.css"),
  bundle: true,
  minify: true,
});
copyFileSync("manifest.json", join(dist, "manifest.json"));
execFileSync(process.execPath, ["scripts/check-mobile.mjs"], { stdio: "inherit" });
