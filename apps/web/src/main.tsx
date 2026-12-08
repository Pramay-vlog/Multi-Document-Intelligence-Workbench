import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HealthResponseSchema } from '@workbench/shared';

const info = HealthResponseSchema.safeParse({
  status: 'ok',
  provider: 'mock',
  timestamp: new Date().toISOString(),
});

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <main>{info.success ? 'Multi-Document Intelligence Workbench' : 'Init Error'}</main>
    </StrictMode>,
  );
}
