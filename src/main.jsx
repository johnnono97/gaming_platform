import React, { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Trophy, User, LogOut, Send, Search, Users, ShieldAlert } from 'lucide-react'
import { api } from './api.js'
import MatchRoom from './Chess.jsx'
import './styles.css'

function App() {
  const [token, setToken] = useState(localStorage.getItem('gp_token') || '')
  const [user, setUser] = useState(null)
  const [message, setMessage] = useState('')
  const [gameMode, setGameMode] = useState('one_vs_one')
  const [coinWager, setCoinWager] = useState(50)

  useEffect(() => {
    if (!token) return
    api('/me', { token })
      .then(setUser)
      .catch(() => {
        localStorage.removeItem('gp_token')
        setToken('')
        setUser(null)
      })
  }, [token])

  function saveSession(authResponse) {
    localStorage.setItem('gp_token', authResponse.token)
    setToken(authResponse.token)
    setUser(authResponse.user)
    setMessage('Signed in successfully.')
  }

  function logout() {
    localStorage.removeItem('gp_token')
    setToken('')
    setUser(null)
    setMessage('Logged out.')
  }

  return (
    <main>
      <header className="topbar">
        <div className="brand"><Trophy /> <span>Gaming Platform</span></div>
        {user && <button className="ghost" onClick={logout}><LogOut size={18}/> Log out</button>}
      </header>

      {message && <div className="toast">{message}</div>}

      {!user ? <AuthScreen onAuth={saveSession} onMessage={setMessage} /> : <Dashboard user={user} token={token} onUser={setUser} onMessage={setMessage} />}
    </main>
  )
}

function AuthScreen({ onAuth, onMessage }) {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ username: 'conrad', email: 'conrad@test.com', password: 'password123' })
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setLoading(true)
    try {
      const path = mode === 'login' ? '/login' : '/register'
      const body = mode === 'login' ? { username: form.username, password: form.password } : form
      const data = await api(path, { method: 'POST', body })
      onAuth(data)
    } catch (err) {
      onMessage(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="auth-card">
      <h1>{mode === 'login' ? 'Welcome back' : 'Create account'}</h1>
      <p>Sign in to test your Go backend with a real browser UI.</p>
      <form onSubmit={submit}>
        <label>Username<input value={form.username} onChange={e => setForm({ ...form, username: e.target.value })}/></label>
        {mode === 'register' && <label>Email<input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}/></label>}
        <label>Password<input type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })}/></label>
        <button disabled={loading}>{loading ? 'Working...' : mode === 'login' ? 'Log in' : 'Register'}</button>
      </form>
      <button className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? 'Need an account? Register' : 'Already have an account? Log in'}
      </button>
    </section>
  )
}

function Dashboard({ user, token, onUser, onMessage }) {
  const [queue, setQueue] = useState(null)
  const [post, setPost] = useState({ title: 'First post', body: 'Testing the gaming platform frontend.' })
  const [posts, setPosts] = useState([])
  const [lookup, setLookup] = useState({ tournamentID: '', matchID: '', postID: '' })
  const [result, setResult] = useState(null)
  const [activeMatch, setActiveMatch] = useState(null)

  const record = useMemo(() => `${user.total_wins}-${user.total_losses}`, [user])

  // Once we're seated at a match, stop polling until the player exits it -
  // the live board itself (via websocket) is authoritative from then on.
  useEffect(() => {
    if (activeMatch) return
    let cancelled = false
    async function poll() {
      try {
        const m = await api('/matches/mine', { token })
        if (!cancelled) {
          setActiveMatch(m)
          setQueue(null)
        }
      } catch {
        // no active match yet; keep polling
      }
    }
    poll()
    const id = setInterval(poll, 2500)
    return () => { cancelled = true; clearInterval(id) }
  }, [token, activeMatch])

  async function refreshMe() {
    const data = await api('/me', { token })
    onUser(data)
    onMessage('Profile refreshed.')
  }

  async function joinQueue() {
  try {
    const data = await api('/matchmaking/queue', {
      token,
      method: 'POST',
      body: {
        game_type: 'chess',
        game_mode: gameMode,
        coin_wager: Number(coinWager),
        min_elo: 800,
        max_elo: 2000
      }
    })

    setQueue(data)

    const modeName =
      gameMode === 'tournament'
        ? '4-player tournament'
        : '1v1 match'

    onMessage(`Joined the ${modeName} queue.`)
  } catch (err) {
    onMessage(err.message)
  }
}

  async function cancelQueue() {
    if (!queue?.queue_id) return
    try {
      await api(`/matchmaking/queue/${queue.queue_id}`, { token, method: 'DELETE' })
      setQueue(null)
      onMessage('Queue entry cancelled.')
    } catch (err) { onMessage(err.message) }
  }

  async function createPost(e) {
    e.preventDefault()
    try {
      const data = await api('/posts', { token, method: 'POST', body: post })
      setPosts([data, ...posts])
      onMessage('Post created.')
    } catch (err) { onMessage(err.message) }
  }

  async function loadMyPosts() {
    try {
      const data = await api(`/users/${user.user_id}/posts`, { token })
      setPosts(data)
      onMessage('Posts loaded.')
    } catch (err) { onMessage(err.message) }
  }

  async function fetchThing(type) {
    try {
      const id = lookup[`${type}ID`]
      if (!id) return onMessage(`Enter a ${type} ID first.`)
      const data = await api(`/${type}s/${id}`, { token })
      setResult(data)
    } catch (err) { onMessage(err.message) }
  }

  return (
  <div className="card matchmaking-card">
    <div className="section-heading">
      <div>
        <h2><Users /> Choose a Game Mode</h2>
        <p>Select how you want to compete before entering matchmaking.</p>
      </div>
  
      <div className="coin-balance">
        <span>Coin balance</span>
        <strong>{user.coin_balance ?? 0} 🪙</strong>
      </div>
    </div>
  
    <div className="mode-grid">
      <button
        type="button"
        className={`mode-card ${gameMode === 'one_vs_one' ? 'selected' : ''}`}
        onClick={() => setGameMode('one_vs_one')}
        disabled={!!queue || !!activeMatch}
      >
        <div className="mode-icon">♟</div>
        <div>
          <h3>1v1 Match</h3>
          <p>Get matched directly against one opponent.</p>
          <span className="mode-detail">Fastest matchmaking</span>
        </div>
      </button>
  
      <button
        type="button"
        className={`mode-card ${gameMode === 'tournament' ? 'selected' : ''}`}
        onClick={() => setGameMode('tournament')}
        disabled={!!queue || !!activeMatch}
      >
        <div className="mode-icon">🏆</div>
        <div>
          <h3>4-Player Tournament</h3>
          <p>Win a semifinal and final to become champion.</p>
          <span className="mode-detail">Includes bonus coin rewards</span>
        </div>
      </button>
    </div>
  
    <label className="wager-field">
      Virtual coin wager
      <select
        value={coinWager}
        onChange={event => setCoinWager(Number(event.target.value))}
        disabled={!!queue || !!activeMatch}
      >
        <option value={25}>25 coins</option>
        <option value={50}>50 coins</option>
        <option value={100}>100 coins</option>
        <option value={250}>250 coins</option>
      </select>
    </label>
  
    {gameMode === 'tournament' && (
      <div className="reward-banner">
        <Trophy size={18} />
        Tournament champions receive the combined prize pool plus a bonus reward.
      </div>
    )}
  
    {queue ? (
      <div className="queue-status">
        <div className="queue-spinner" />
  
        <div>
          <b>Searching for players...</b>
          <p>
            {gameMode === 'tournament'
              ? 'Waiting for four compatible players'
              : 'Waiting for one compatible opponent'}
          </p>
          <span>
            Wager: {queue.coin_wager ?? coinWager} coins · Status: {queue.status}
          </span>
        </div>
      </div>
    ) : (
      <p className="muted">
        {activeMatch
          ? 'You are currently in a match.'
          : 'Choose a mode and wager to begin.'}
      </p>
    )}
  
    <div className="row">
      <button
        onClick={joinQueue}
        disabled={!!queue || !!activeMatch || coinWager > (user.coin_balance ?? 0)}
      >
        {gameMode === 'tournament'
          ? 'Join Tournament Queue'
          : 'Find 1v1 Opponent'}
      </button>
  
      <button
        className="danger"
        onClick={cancelQueue}
        disabled={!queue}
      >
        Cancel Queue
      </button>
    </div>
  
    {coinWager > (user.coin_balance ?? 0) && (
      <p className="form-error">
        You do not have enough coins for this wager.
      </p>
    )}
  </div>

function Stat({ label, value }) {
  return <div className="stat"><span>{label}</span><strong>{value}</strong></div>
}

createRoot(document.getElementById('root')).render(<App />)
