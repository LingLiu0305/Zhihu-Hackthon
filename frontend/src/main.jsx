import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { SnowhouseProvider } from './state/store.jsx'
import App from './App.jsx'
import './styles/global.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SnowhouseProvider>
      <App />
    </SnowhouseProvider>
  </StrictMode>
)
