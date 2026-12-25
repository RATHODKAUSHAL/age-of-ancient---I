// Split across two files so they run in parallel.
import { expect, it } from 'vitest';
import { crowdStaysMobile } from './crowd';

it.each([7, 8, 9, 10, 11, 12])('never leaves anyone walking forever (seed %i)', (seed) => {
  expect(crowdStaysMobile(seed)).toEqual([]);
}, 30_000);
