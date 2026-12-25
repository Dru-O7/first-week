import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint();

async function boundaryErrors(file: string, code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: file });
  return result?.messages.filter((m) => m.ruleId === 'boundaries/dependencies').length ?? 0;
}

describe('layers', () => {
  const wrong: [string, string][] = [
    ['src/engine/probe.ts', "import '../game/index';"],
    ['src/game/probe.ts', "import '../content/index';"],
    ['src/content/probe.ts', "import { createGame } from '../game/index'; createGame;"],
    ['src/content/probe.ts', "import type { Repo } from '../engine/index'; export type X = Repo;"],
    ['src/app/probe.ts', "import '../adapters/index';"],
    ['src/ui/probe.ts', "import '../game/index';"],
    ['src/ui/probe.ts', "import '../engine/index';"],
  ];
  it.each(wrong)('%s refuses %s', async (file, code) => {
    expect(await boundaryErrors(file, code)).toBe(1);
  });

  const right: [string, string][] = [
    ['src/game/probe.ts', "import '../engine/index';"],
    ['src/content/probe.ts', "import type { Content } from '../game/index'; export type X = Content;"],
    ['src/app/probe.ts', "import '../content/index';"],
    ['src/ui/probe.ts', "import '../app/index';"],
  ];
  it.each(right)('%s accepts %s', async (file, code) => {
    expect(await boundaryErrors(file, code)).toBe(0);
  });
});
