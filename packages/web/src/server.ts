import { shelfInfo } from '@harnessshelf/core';

const port = Number(process.env.PORT ?? 4317);

console.log(`HarnessShelf web UI starting on port ${port}`);
console.log(`Core: ${shelfInfo().name} v${shelfInfo().version}`);
