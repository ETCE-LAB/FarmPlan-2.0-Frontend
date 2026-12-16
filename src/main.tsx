import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './theme';
import './i18n';
import App from './App.tsx';
import { BrowserRouter } from 'react-router';
import { restoreSession } from './store/useSessionStore';
import { loadSetupStatus } from './store/useSetupStore';

// Resume a signed-in session from the refresh cookie; protected routes wait until this answers.
void restoreSession();
// Ask whether this instance still needs first-start setup; until then the app shows a short wait.
void loadSetupStatus();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
