import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { SnowhouseProvider } from './state/store.jsx'
import './styles/global.css'

// Use the verified server-backed workspace; presentation is migrated in its existing components.
const loadApp = import('./ClassicApp.jsx')
void loadApp.then(({ default: App }) => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SnowhouseProvider>
      <App />
    </SnowhouseProvider>
  </StrictMode>
))
