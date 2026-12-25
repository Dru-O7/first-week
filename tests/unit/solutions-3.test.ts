import { DAYS } from '../../src/tasks';
import { checkSolutions } from './solutions';

checkSolutions((DAYS[2]?.steps ?? []).filter((step) => step !== 'practice'));
