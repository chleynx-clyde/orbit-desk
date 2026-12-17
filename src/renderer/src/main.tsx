import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'
import './styles.css'
import { ToastHost } from './components/ui'
import { useTheme } from './lib/ipc'

const SearchApp = lazy(() => import('./pages/search/SearchApp'))
const LifeApp = lazy(() => import('./pages/life/LifeApp'))
const StashApp = lazy(() => import('./pages/stash/StashApp'))
const SettingsApp = lazy(() => import('./pages/settings/SettingsApp'))

const route = location.hash.replace('#', '') || 'search'
const [page, ...rest] = route.split('/')
const sub = rest.join('/') || undefined
document.documentElement.dataset.page = page

function Root() {
  useTheme()
  let el: React.ReactNode = null
  if (page === 'search') el = <SearchApp />
  else if (page === 'life') el = <LifeApp initial={sub} />
  else if (page === 'stash') el = <StashApp initial={sub} />
  else if (page === 'settings') el = <SettingsApp initial={sub} />
  return (
    <Suspense fallback={null}>
      {el}
      <ToastHost />
    </Suspense>
  )
}

createRoot(document.getElementById('root')!).render(<Root />)
