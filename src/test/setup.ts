import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';

beforeEach(() => {
  try {
    window.sessionStorage.clear();
  } catch {
    // node unit environment has no window
  }
});

afterEach(() => cleanup());
