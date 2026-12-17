import { createRoot } from 'react-dom/client'
import './styles.css'
import { Ball } from './pages/ball/Ball'
import { OrbitMenu } from './pages/ball/Menu'

const page = location.hash.replace('#', '') || 'ball'
document.documentElement.style.background = 'transparent'
createRoot(document.getElementById('root')!).render(page === 'menu' ? <OrbitMenu /> : <Ball />)
