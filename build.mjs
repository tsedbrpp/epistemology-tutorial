import { mkdirSync, copyFileSync } from 'node:fs';
mkdirSync('dist', { recursive: true });
for (const page of ['index.html', 'retrospective-answerability.html']) {
  copyFileSync(page, 'dist/' + page);
}
