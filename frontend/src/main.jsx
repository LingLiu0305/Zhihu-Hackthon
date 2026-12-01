import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { SnowhouseProvider } from './state/store.jsx'
import App from './App.jsx'
import './styles/v61-tokens.css'
import './styles/global.css'
import './styles/v61-components.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SnowhouseProvider>
      <App />
    </SnowhouseProvider>
  </StrictMode>
)
