import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThoughtWebPage } from './ThoughtWebPage'
import './thoughtWeb.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThoughtWebPage />
  </StrictMode>,
)
