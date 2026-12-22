import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { trackFetchActivity } from './lib/progress'
import { installFieldProblems } from "./lib/fieldProblem";

trackFetchActivity()

installFieldProblems();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
