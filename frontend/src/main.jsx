import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { SnowhouseProvider } from './state/store.jsx'
import './styles/global.css'

const loadApp = new URLSearchParams(window.location.search).get('view') === 'classic'
  ? import('./ClassicApp.jsx')
  : import('./App.jsx')

void loadApp.then(({ default: App }) => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SnowhouseProvider>
      <App />
    </SnowhouseProvider>
  </StrictMode>
))
