// Split across two files so they run in parallel.
import { expect, it } from 'vitest';
import { crowdStaysMobile } from './crowd';

it.each([1, 2, 3, 4, 5, 6])('never leaves anyone walking forever (seed %i)', (seed) => {
  expect(crowdStaysMobile(seed)).toEqual([]);
}, 30_000);
