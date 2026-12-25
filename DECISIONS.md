# Decisions

Choices made where [prd.md](prd.md) leaves something open, and places where the build differs from it.

## Project

- **Sprites are hand-drawn.** kenney.nl refuses automated downloads (HTTP 403), so the sprites are 16×16 string arrays behind a `Sprite` component, as the PRD allows. They can be swapped later.
- **Function complexity** is checked with ESLint's built-in `complexity` rule at 15. That measures cyclomatic complexity, which is close to SonarQube's cognitive complexity but not the same. The exact rule needs a plugin that isn't in the PRD's stack.
- **Lint runs inside `npm run build`**, so a wrong import between layers fails the build.
- **Only the regular weight of JetBrains Mono ships.** Emphasis comes from colour and size.
