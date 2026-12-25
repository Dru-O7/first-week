import { DAYS, PRACTICE } from '../../src/tasks';
import { checkSolutions } from './solutions';

// Real Git takes a while, so the tasks are spread over a few files that run side by side.
checkSolutions([...(DAYS[0]?.steps ?? []), ...PRACTICE.slice(0, 7)].filter((step) => step !== 'practice'));
