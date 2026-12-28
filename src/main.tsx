import { createRoot } from 'react-dom/client'
import '@fontsource-variable/bricolage-grotesque/wght.css'
import '@fontsource-variable/noto-serif-display/wght.css'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/playfair-display/600.css'
import '@fontsource/dancing-script/700.css'
import '@fontsource/pacifico/400.css'
import './styles.css'
import { App } from './ui/App'

document.documentElement.dataset.theme = localStorage.getItem('theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
createRoot(document.getElementById('root')!).render(<App />)
