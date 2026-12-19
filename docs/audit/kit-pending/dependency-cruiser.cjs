// .dependency-cruiser.cjs — executable mirror of docs/architecture/snapshot.md §3.
// Run from the repo root:  npm --prefix bff run depcruise   (paths below are relative to bff/)
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'orchestrators-only-from-controllers',
      comment: 'Orchestrators sit above modules. Only API controllers and other orchestrators may call them.',
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/orchestrators/', '^src/Modules/[^/]+/[Aa]pi/'] },
      to: { path: '^src/orchestrators/' },
    },
    {
      name: 'dao-only-from-repository',
      comment: 'Inside a module, only the repository (or model folder) may import a DAO.',
      severity: 'error',
      // Tolerated (snapshot §7): Progress and Enrollement index.js barrels re-export their DAO.
      from: {
        path: '^src/Modules/',
        pathNot: ['^src/Modules/[^/]+/([Rr]epository|model|Model)/', '^src/Modules/(Progress|Enrollement)/index\\.js$'],
      },
      to: { path: '^src/Modules/[^/]+/.*dao/' },
    },
    {
      name: 'no-cross-module-dao',
      comment: "No module may reach into another module's DAO.",
      severity: 'error',
      from: { path: '^src/Modules/([^/]+)/' },
      to: { path: '^src/Modules/[^/]+/.*dao/', pathNot: '^src/Modules/$1/' },
    },
    {
      name: 'no-dao-outside-modules',
      comment: 'Orchestrators and infrastructure never touch DAOs directly.',
      severity: 'error',
      from: { pathNot: '^src/Modules/' },
      to: { path: '^src/Modules/[^/]+/.*dao/' },
    },
    {
      name: 'infrastructure-is-a-leaf',
      comment: 'core, utils, adapters and config must not depend on business modules or orchestrators.',
      severity: 'error',
      // Tolerated (snapshot §7): core/mappers/index.js is a barrel re-exporting module mappers.
      from: { path: '^src/(core|utils|adapters|config)/', pathNot: '^src/core/mappers/index\\.js$' },
      to: { path: '^src/(Modules|orchestrators)/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: 'node_modules' },
  },
};
