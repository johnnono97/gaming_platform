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
        body: { game_type: 'chess', entry_fee: 1.0, min_elo: 800, max_elo: 2000 }
      })
      setQueue(data)
      onMessage('Joined matchmaking queue.')
    } catch (err) { onMessage(err.message) }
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
    <section className="grid">
      <div className="card profile">
        <div className="avatar"><User /></div>
        <div>
          <h2>{user.username}</h2>
          <p>{user.email}</p>
        </div>
        <div className="stats">
          <Stat label="Elo" value={user.current_elo}/>
          <Stat label="Record" value={record}/>
          <Stat label="Balance" value={`$${user.account_balance}`}/>
          <Stat label="Status" value={user.account_status}/>
        </div>
        <button onClick={refreshMe}>Refresh Profile</button>
      </div>

      <div className="card">
        <h2><Users/> Matchmaking</h2>
        <p>Join a $1 chess queue. The backend creates tournaments once 4 compatible players are waiting.</p>
        {queue ? (
            <div className="post">
              <b>Searching for players...</b>
              <span>Game: {queue.game_type} · Entry fee: ${queue.entry_fee}</span>
              <p>Status: {queue.status}</p>
            </div>
          ) : (
            <p className="muted">{activeMatch ? 'You are in a match below.' : 'Not currently queued.'}</p>
          )}
        <div className="row">
          <button onClick={joinQueue} disabled={!!activeMatch}>Join Queue</button>
          <button className="danger" onClick={cancelQueue} disabled={!queue}>Cancel Queue</button>
        </div>
      </div>

      {activeMatch && (
        <MatchRoom
          matchId={activeMatch.match_id}
          token={token}
          userId={user.user_id}
          onExit={() => setActiveMatch(null)}
        />
      )}

      <div className="card">
        <h2><Send/> Social Post</h2>
        <form onSubmit={createPost}>
          <label>Title<input value={post.title} onChange={e => setPost({ ...post, title: e.target.value })}/></label>
          <label>Body<textarea value={post.body} onChange={e => setPost({ ...post, body: e.target.value })}/></label>
          <div className="row"><button>Create Post</button><button type="button" onClick={loadMyPosts}>Load My Posts</button></div>
        </form>
        {posts.map(p => <article className="post" key={p.post_id}><b>{p.title}</b><span>#{p.post_id} · {p.status}</span><p>{p.body}</p></article>)}
      </div>

      <div className="card">
        <h2><Search/> Lookups</h2>
        <div className="lookup"><input placeholder="Tournament ID" value={lookup.tournamentID} onChange={e => setLookup({...lookup, tournamentID:e.target.value})}/><button onClick={() => fetchThing('tournament')}>Get</button></div>
        <div className="lookup"><input placeholder="Match ID" value={lookup.matchID} onChange={e => setLookup({...lookup, matchID:e.target.value})}/><button onClick={() => fetchThing('match')}>Get</button></div>
        <div className="lookup"><input placeholder="Post ID" value={lookup.postID} onChange={e => setLookup({...lookup, postID:e.target.value})}/><button onClick={() => fetchThing('post')}>Get</button></div>
        {result && <pre>{JSON.stringify(result, null, 2)}</pre>}
      </div>

      <div className="card wide">
        <h2><ShieldAlert/> Notes</h2>
        <p>Join the queue to get matched into a tournament; once paired, your live chess board appears above and connects automatically over WebSocket.</p>
      </div>
    </section>
  )
}

function Stat({ label, value }) {
  return <div className="stat"><span>{label}</span><strong>{value}</strong></div>
}

createRoot(document.getElementById('root')).render(<App />)
