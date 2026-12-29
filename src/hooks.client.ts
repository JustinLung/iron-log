import { z } from 'zod';

// Zod tries `eval` to see whether it may compile its parsers. The CSP forbids that, so it is told
// not to ask. This file runs before any page, and so before any schema is made.
z.config({ jitless: true });
