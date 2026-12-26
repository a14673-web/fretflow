import { Route, Routes } from 'react-router-dom'
import { useApp } from './lib/store'
import { Layout } from './components/Layout'
import { AuthPage } from './pages/Auth'
import { HomePage } from './pages/Home'
import { MyMusicPage } from './pages/MyMusic'
import { SongDetailPage } from './pages/SongDetail'
import { ProgressPage } from './pages/Progress'
import { ChordsPage } from './pages/Chords'
import { ChordDetailPage } from './pages/ChordDetail'
import { LearnPage } from './pages/Learn'
import { ImprovisePage } from './pages/Improvise'
import { ToolsPage } from './pages/Tools'
import { SettingsPage } from './pages/Settings'
import { ArtistPage } from './pages/Artist'
import { WorkPage } from './pages/Work'
import { RhythmsPage } from './pages/Rhythms'
import { SearchPage } from './pages/Search'
import { RecordingPage } from './pages/Recording'
import { AnalysisPage } from './pages/Analysis'
import { LibraryPage } from './pages/Library'
import { ProgressionsPage } from './pages/Progressions'
import { TabsPage } from './pages/Tabs'
import { BrowsePage, CollectionsPage, CollectionPage, DiscoverPage } from './pages/Browse'

export function App() {
  const { ready, needsSetup, user, offlineShell, retry } = useApp()

  if (!ready) {
    return (
      <div className="auth-wrap">
        <div className="stack" style={{ width: 260 }}>
          <div className="brand" style={{ justifyContent: 'center' }}>
            <div className="brand-mark">FF</div>
            <div className="brand-name">FretFlow</div>
          </div>
          <div className="skeleton" style={{ height: 10 }} />
          <div className="skeleton" style={{ height: 10, width: '70%' }} />
        </div>
      </div>
    )
  }

  if (offlineShell && !user) {
    return (
      <div className="auth-wrap">
        <div className="auth-card card" style={{ textAlign: 'center', padding: 26 }}>
          <div className="brand" style={{ justifyContent: 'center', marginBottom: 14 }}>
            <div className="brand-mark">FF</div>
            <div>
              <div className="brand-name">FretFlow</div>
              <div className="brand-sub">Sem ligação</div>
            </div>
          </div>
          <h2 style={{ fontSize: '1.1rem', marginBottom: 8 }}>Servidor inacessível</h2>
          <p className="muted" style={{ fontSize: '0.88rem' }}>
            A aplicação está instalada, mas os teus dados vivem no servidor PostgreSQL e precisam de ligação.
            Verifica a rede e tenta novamente.
          </p>
          <button className="btn primary block" onClick={() => void retry()}>Tentar novamente</button>
        </div>
      </div>
    )
  }

  if (needsSetup) return <AuthPage mode="setup" />
  if (!user) return <AuthPage mode="login" />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/explore" element={<DiscoverPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/recordings/:mbid" element={<RecordingPage />} />
        <Route path="/artists/:slug" element={<ArtistPage />} />
        <Route path="/works/:id" element={<WorkPage />} />
        <Route path="/rhythms" element={<RhythmsPage />} />
        <Route path="/riffs" element={<BrowsePage kind="riff" />} />
        <Route path="/solos" element={<BrowsePage kind="solo" />} />
        <Route path="/songs-catalog" element={<BrowsePage kind="song" />} />
        <Route path="/collections" element={<CollectionsPage />} />
        <Route path="/collections/:id" element={<CollectionPage />} />
        <Route path="/music" element={<MyMusicPage />} />
        <Route path="/songs/:id" element={<SongDetailPage />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/chords" element={<ChordsPage />} />
        <Route path="/chords/:id" element={<ChordDetailPage />} />
        <Route path="/learn" element={<LearnPage />} />
        <Route path="/improvise" element={<ImprovisePage />} />
        <Route path="/tools" element={<ToolsPage />} />
        <Route path="/analysis" element={<AnalysisPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/progressions" element={<ProgressionsPage />} />
        <Route path="/tabs" element={<TabsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<HomePage />} />
      </Route>
    </Routes>
  )
}
