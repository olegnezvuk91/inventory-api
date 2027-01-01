# Run TypeScript without a build step

Node runs the `.ts` files directly by stripping the types, in development and in production. There is no `dist/` folder, and `tsc` only checks types. We chose this over `tsx` for development plus a compiled production build because it removes a dependency and a build step, and because the code that runs is the code in the repository.

## Consequences

- The project requires Node 26 or later.
- TypeScript syntax that generates code, such as `enum`, `namespace` and parameter properties, is not allowed. The `erasableSyntaxOnly` compiler option enforces this.
- Relative imports must include the `.ts` extension.
- Node does not check types when it runs the code, so `npm run typecheck` must pass separately. CI runs it on every push.
