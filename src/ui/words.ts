import { GLOSSARY } from '../app/index';
import type { EnemyView, ForeseenMove, Scene } from '../app/index';

export type Piece =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'word'; readonly text: string; readonly word: string };

// Built from the game's own word list, never from anything typed.
const WORDS = new RegExp(`\\b(${GLOSSARY.map(({ word }) => word).join('|')})(e?s)?\\b`, 'gi');

function findWords(text: string): readonly Piece[] {
  const pieces: Piece[] = [];
  let at = 0;
  for (const found of text.matchAll(WORDS)) {
    if (found[1] === 'head' || found[1] === 'Head') continue; // a hydra's, not Git's
    if (found.index > at) pieces.push({ kind: 'text', text: text.slice(at, found.index) });
    const base = (found[1] ?? '').toLowerCase();
    const word = GLOSSARY.find((entry) => entry.word.toLowerCase() === base)?.word ?? base;
    pieces.push({ kind: 'word', text: found[0], word });
    at = found.index + found[0].length;
  }
  if (at < text.length) pieces.push({ kind: 'text', text: text.slice(at) });
  return pieces;
}

/** Splits help text into plain text, `code`, and words the glossary explains. */
export function piecesOf(text: string): readonly Piece[] {
  return text.split('`').flatMap((part, i): readonly Piece[] => {
    if (part === '') return [];
    return i % 2 === 1 ? [{ kind: 'code', text: part }] : findWords(part);
  });
}

export const plain = (text: string): string => text.replace(/`/g, '');
export const meaningOf = (word: string): string => GLOSSARY.find((entry) => entry.word === word)?.meaning ?? '';

export const tellMove = ({ when, who, label, effect }: ForeseenMove): string => plain(`${when}${who === null ? '' : `, from ${who}`}: ${label}. ${effect}`);

export function tellEnemy({ name, branch, locked, beaten, hp, maxHp, armour, waiting }: EnemyView): string {
  const place = `${name} on ${branch}${locked ? ', which is protected' : ''}`;
  if (beaten) return `${place}: beaten.`;
  return `${place}: HP ${hp} of ${maxHp}${armour > 0 ? `, armour ${armour}` : ''}.${waiting ? ` Merging ${waiting.from} would do ${waiting.damage} damage.` : ''}`;
}

/** The fight in sentences, for the live region. */
export const tellFight = (scene: Extract<Scene, { kind: 'fight' }>): readonly string[] => [...scene.enemies.map(tellEnemy), ...scene.foe.moves.map(tellMove)];
