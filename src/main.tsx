import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { App } from './App'
import { Provider } from './store'
import { watchInstallPrompt } from './lib/push'
import { initTheme } from './lib/theme'
import { readySounds } from './lib/sounds'

watchInstallPrompt()
initTheme()
readySounds()

// A friend's invite link: keep the code until sign-up is done.
try {
  const code = new URLSearchParams(location.search).get('invite')
  if (code) {
    localStorage.setItem('ss-invite', code.toUpperCase().slice(0, 8))
    history.replaceState(null, '', location.pathname)
  }
} catch { /* storage blocked */ }

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider>
      <App />
    </Provider>
  </StrictMode>,
)
