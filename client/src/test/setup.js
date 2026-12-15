import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { resetReferenceCache } from '../lib/useReference.js';

afterEach(() => {
  cleanup();
  resetReferenceCache(); // each test mocks its own /api/reference
});
