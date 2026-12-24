/** Module boundaries. docs/ARCHITECTURE.md explains them. */
/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    { name: "no-circular", severity: "error", from: {}, to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } } },
    { name: "no-unresolved", severity: "error", from: {}, to: { couldNotResolve: true } },
    {
      name: "service-never-imports-the-page",
      severity: "error",
      from: { path: "^(server|integrations)/" },
      to: { path: "^src/" },
    },
    {
      name: "page-sees-only-domain-types",
      comment: "The page talks to the service over HTTP and WebSocket.",
      severity: "error",
      from: { path: "^src/" },
      to: { path: "^(server|integrations)/", dependencyTypesNot: ["type-only"] },
    },
    {
      name: "rules-stay-pure",
      comment: "These hold the rules that tests rely on. They never load the renderer, React or a view.",
      severity: "error",
      from: { path: "^src/(navigation|game/(organisation|simulation|tower|worker-details|world-layout))\\.ts$" },
      to: {
        pathNot: "^src/(navigation|game/(organisation|simulation|tower|worker-details|world-layout))\\.ts$",
        dependencyTypesNot: ["type-only"],
      },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["types", "import", "default"] },
    tsConfig: { fileName: "tsconfig.json" },
  },
};
