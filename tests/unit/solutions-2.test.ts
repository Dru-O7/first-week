import { DAYS, PRACTICE } from '../../src/tasks';
import { checkSolutions } from './solutions';

checkSolutions([...(DAYS[1]?.steps ?? []), ...PRACTICE.slice(7, 15)].filter((step) => step !== 'practice'));
