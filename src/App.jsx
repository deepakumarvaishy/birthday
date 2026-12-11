import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'

const API_BASE = import.meta.env.VITE_API_URL || ''
const DEFAULT_MESSAGE =
  "Today isn't just a date on the calendar. It's a celebration of everything you are. Every moment with you feels like the best scene in my favourite film, and I'm lucky to be in it. May this year give you back all the magic you bring to the people around you."
const DEFAULT_CAPTIONS = [
  'You make my world beautiful',
  'Our memories are forever',
  'Every day with you',
  'My favourite person',
  'Together is my favourite place',
  'Always and forever',
]
const INITIAL_CONFIG = {
  name: 'Sweta',
  message: DEFAULT_MESSAGE,
  captions: DEFAULT_CAPTIONS,
  photos: Array(6).fill(null),
}
const ADMIN_STORAGE = 'birthday-surprise-admin'
const INTRO_SLIDES = ['A little surprise is waiting…', "It's your special day", 'Music makes it better…']

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`)
  return result
}

function Icon({ name }) {
  const common = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  if (name === 'heart') return <svg {...common} fill="currentColor" stroke="none"><path d="M12 21s-7.5-4.6-9.6-9.2C.8 8.3 3 4.5 6.6 4.5c2 0 3.5 1 5.4 3 1.9-2 3.4-3 5.4-3 3.6 0 5.8 3.8 4.2 7.3C19.5 16.4 12 21 12 21Z" /></svg>
  if (name === 'camera') return <svg {...common}><path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13" r="3.6" /></svg>
  if (name === 'bulb') return <svg {...common}><path d="M9 21h6m-5-3h4m-2-16a7 7 0 0 0-4 12.7V18h8v-3.3A7 7 0 0 0 12 2Z" /></svg>
  if (name === 'balloon') return <svg {...common}><path d="M12 2a6.5 6.5 0 0 0-1.5 12.8L10 17h4l-.5-2.2A6.5 6.5 0 0 0 12 2Zm-1 17h2l-1 3-1-3Z" /></svg>
  if (name === 'star') return <svg {...common} fill="currentColor" stroke="none"><path d="m12 2 2.4 6.6L21 9l-5.2 4.2 1.7 6.8-5.5-3.7L6.5 20l1.7-6.8L3 9l6.6-.4L12 2Z" /></svg>
  if (name === 'sound') return <svg {...common}><path d="M11 5 6 9H2v6h4l5 4Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13" /></svg>
  return <svg {...common}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
}

function emptyConfig() {
  return { ...INITIAL_CONFIG, captions: [...INITIAL_CONFIG.captions], photos: [...INITIAL_CONFIG.photos] }
}

function readAdminToken(id) {
  try {
    const saved = JSON.parse(localStorage.getItem(ADMIN_STORAGE) || '{}')
    return saved[id] || ''
  } catch {
    return ''
  }
}

function saveAdminToken(id, token) {
  const saved = JSON.parse(localStorage.getItem(ADMIN_STORAGE) || '{}')
  saved[id] = token
  localStorage.setItem(ADMIN_STORAGE, JSON.stringify(saved))
}

async function photoToDataUrl(file) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
  if (file.size > 12 * 1024 * 1024) throw new Error('Please choose a photo smaller than 12 MB.')
  const image = await createImageBitmap(file)
  let width = Math.min(1200, image.width)
  let height = Math.round(image.height * width / image.width)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) {
    image.close()
    throw new Error('This photo could not be resized in your browser.')
  }
  let quality = 0.82
  let dataUrl
  for (let attempt = 0; attempt < 6; attempt += 1) {
    canvas.width = width
    canvas.height = height
    context.drawImage(image, 0, 0, width, height)
    dataUrl = canvas.toDataURL('image/jpeg', quality)
    if ((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75 <= 1.5 * 1024 * 1024) break
    if (attempt % 2 === 0) {
      width = Math.max(1, Math.round(width * 0.82))
      height = Math.max(1, Math.round(image.height * width / image.width))
    } else {
      quality = Math.max(0.5, quality - 0.1)
    }
  }
  image.close()
  if ((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75 > 1.5 * 1024 * 1024) {
    throw new Error('This photo could not be compressed enough. Choose another image.')
  }
  return dataUrl
}

function Editor({ value, onChange, onSubmit, busy, submitLabel, error }) {
  const update = (key, next) => onChange((current) => ({ ...current, [key]: next }))

  async function choosePhoto(index, file) {
    if (!file) return
    try {
      const photo = await photoToDataUrl(file)
      update('photos', value.photos.map((item, i) => (i === index ? photo : item)))
    } catch (issue) {
      onChange((current) => ({ ...current, formError: issue.message }))
    }
  }

  function removePhoto(index) {
    update('photos', value.photos.map((item, i) => (i === index ? null : item)))
  }

  return (
    <form className="editor-form" onSubmit={(event) => { event.preventDefault(); onSubmit(value) }}>
      <label className="field">
        <span>Who is this surprise for?</span>
        <input required maxLength={30} value={value.name} onChange={(event) => update('name', event.target.value)} placeholder="Their name" />
      </label>
      <label className="field">
        <span>Your birthday message</span>
        <textarea required maxLength={600} rows={5} value={value.message} onChange={(event) => update('message', event.target.value)} />
        <small>{value.message.length}/600 characters</small>
      </label>
      <div className="field">
        <span>Memory captions</span>
        <div className="caption-fields">
          {value.captions.map((caption, index) => (
            <input
              key={index}
              aria-label={`Memory caption ${index + 1}`}
              required
              maxLength={100}
              value={caption}
              onChange={(event) => update('captions', value.captions.map((item, i) => (i === index ? event.target.value : item)))}
              placeholder={`Memory ${index + 1}`}
            />
          ))}
        </div>
      </div>
      <div className="field">
        <span>Add up to six photos</span>
        <div className="photo-fields">
          {value.photos.map((photo, index) => (
            <div className="photo-picker" key={index}>
              {photo ? <img src={photo.startsWith('data:') ? photo : `${API_BASE}${photo}`} alt={`Selected memory ${index + 1}`} /> : <Icon name="camera" />}
              <label>
                <span>{photo ? 'Change photo' : 'Add photo'}</span>
                <input type="file" accept="image/*" onChange={(event) => choosePhoto(index, event.target.files?.[0])} />
              </label>
              {photo && <button className="remove-photo" type="button" aria-label={`Remove photo ${index + 1}`} onClick={() => removePhoto(index)}>×</button>}
            </div>
          ))}
        </div>
        <small>Photos are resized before upload. Maximum original photo size: 12 MB.</small>
      </div>
      {(error || value.formError) && <p className="form-error" role="alert">{error || value.formError}</p>}
      <button className="button primary wide" disabled={busy} type="submit">{busy ? 'Saving your surprise…' : submitLabel}</button>
    </form>
  )
}

function Creator({ onCreate, busy, error }) {
  const [config, setConfig] = useState(emptyConfig)

  return (
    <main className="creator-shell">
      <header className="brand"><span className="brand-mark"><Icon name="heart" /></span><span>little<span className="brand-accent">moments</span></span></header>
      <section className="creator-card">
        <p className="eyebrow">A memory they can keep</p>
        <h1>Make their day <span>unforgettable.</span></h1>
        <p className="intro-copy">Create a little birthday surprise, add your favourite memories, and share it with one special link.</p>
        <Editor value={config} onChange={setConfig} onSubmit={() => onCreate(config)} busy={busy} error={error} submitLabel="Create my surprise" />
        <p className="privacy-note"><span>♡</span> Your message and photos are saved for the shared page. We only count anonymous page views—never names, locations, or device details.</p>
      </section>
      <footer className="creator-footer">Made with love, for someone you love.</footer>
    </main>
  )
}

function Admin({ id, config, stats, onUpdate, onCopy, copyState, error, busy, onRefresh }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(config)
  const shareUrl = `${window.location.origin}/?id=${id}`

  return (
    <main className="creator-shell admin-shell">
      <header className="brand"><span className="brand-mark"><Icon name="heart" /></span><span>little<span className="brand-accent">moments</span></span></header>
      <section className="creator-card admin-card">
        <p className="eyebrow">Your surprise is ready</p>
        <h1>Share a little <span>happiness.</span></h1>
        <p className="intro-copy">Send this link to your special person. It opens on phones and computers.</p>
        <div className="share-box">
          <input aria-label="Share link" readOnly value={shareUrl} onFocus={(event) => event.target.select()} />
          <button type="button" className="button primary" onClick={onCopy}>{copyState === 'copied' ? 'Copied!' : 'Copy link'}</button>
        </div>
        {copyState === 'error' && <p className="form-error" role="alert">Could not copy automatically. Select and copy the link above.</p>}
        <div className="stats-card">
          <div className="stat-icon"><Icon name="heart" /></div>
          <div><span className="stat-number">{stats?.totalViews ?? '—'}</span><span className="stat-label">anonymous views</span></div>
          <button className="text-button" type="button" onClick={onRefresh}>Refresh</button>
        </div>
        <p className="privacy-note admin-privacy">Only the total and timestamps are saved. No visitor identity or personal information is collected.</p>
        <div className="admin-actions">
          <button className="button secondary" type="button" onClick={() => setEditing((current) => !current)}>{editing ? 'Close editor' : 'Edit surprise'}</button>
          <a className="button secondary" href={shareUrl} target="_blank" rel="noreferrer">Preview link</a>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {stats?.recentViews?.length > 0 && <p className="last-viewed">Last opened {new Date(stats.recentViews[0]).toLocaleString()}</p>}
        {editing && <div className="edit-panel"><Editor key={id} value={draft} onChange={setDraft} onSubmit={async (next) => { if (await onUpdate(next)) { setDraft(next); setEditing(false) } }} busy={busy} error={error} submitLabel="Save changes" /></div>}
      </section>
      <footer className="creator-footer">Keep this page to manage your surprise.</footer>
    </main>
  )
}

function makeMusic() {
  let context
  let master
  let timer
  let playing = false
  const notes = [392, 392, 440, 392, 523.25, 493.88, 392, 392, 440, 392, 587.33, 523.25]

  function schedule() {
    if (!playing) return
    const start = context.currentTime + 0.05
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'triangle'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, start + index * 0.42)
      gain.gain.linearRampToValueAtTime(0.12, start + index * 0.42 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + index * 0.42 + 0.38)
      oscillator.connect(gain)
      gain.connect(master)
      oscillator.start(start + index * 0.42)
      oscillator.stop(start + index * 0.42 + 0.4)
    })
    timer = window.setTimeout(schedule, notes.length * 420 + 500)
  }

  return {
    toggle() {
      if (!context) {
        const AudioContext = window.AudioContext || window.webkitAudioContext
        if (!AudioContext) throw new Error('Music is not supported by this browser.')
        context = new AudioContext()
        master = context.createGain()
        master.gain.value = 0.45
        master.connect(context.destination)
      }
      if (playing) {
        playing = false
        master.gain.value = 0
        window.clearTimeout(timer)
      } else {
        playing = true
        master.gain.value = 0.45
        context.resume()
        schedule()
      }
      return playing
    },
    stop() {
      playing = false
      window.clearTimeout(timer)
      if (context) context.close()
    },
  }
}

function Celebration({ id, config }) {
  const [stage, setStage] = useState('intro')
  const [slide, setSlide] = useState(0)
  const [action, setAction] = useState(0)
  const [lit, setLit] = useState(false)
  const [balloons, setBalloons] = useState(false)
  const [curtain, setCurtain] = useState(false)
  const [openPhoto, setOpenPhoto] = useState(-1)
  const [muted, setMuted] = useState(false)
  const [notice, setNotice] = useState('')
  const [hearts, setHearts] = useState([])
  const music = useRef(null)
  const countSent = useRef(false)
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    if (!countSent.current) {
      countSent.current = true
      request(`/api/surprises/${id}/views`, { method: 'POST' }).catch(() => setNotice('This visit could not be counted, but the surprise still works.'))
    }
    return () => music.current?.stop()
  }, [id])

  useEffect(() => {
    const interval = window.setInterval(() => {
      setHearts((current) => [...current.slice(-16), { id: Math.random(), left: Math.random() * 100, delay: Math.random() * 1.5, duration: 8 + Math.random() * 6 }])
    }, reduceMotion ? 4000 : 850)
    return () => window.clearInterval(interval)
  }, [reduceMotion])

  const actions = [
    { prompt: 'The stage is set…', label: 'Turn on the lights', icon: 'bulb' },
    { prompt: 'Let the colours fly!', label: 'Fly balloons', icon: 'balloon' },
    { prompt: 'Almost there…', label: 'Open your surprise', icon: 'star' },
  ]

  function continueIntro(withMusic) {
    if (withMusic) {
      try {
        music.current = music.current || makeMusic()
        music.current.toggle()
        setMuted(false)
      } catch (error) {
        setNotice(error.message)
      }
    }
    setStage('actions')
  }

  function runAction() {
    if (action === 0) setLit(true)
    if (action === 1) setBalloons(true)
    if (action === 2) {
      setCurtain(true)
      window.setTimeout(() => {
        setStage('message')
        window.setTimeout(() => setCurtain(false), 350)
      }, 850)
      return
    }
    window.setTimeout(() => setAction((current) => current + 1), action === 0 ? 1400 : 850)
  }

  function replay() {
    setStage('intro')
    setSlide(0)
    setAction(0)
    setLit(false)
    setBalloons(false)
    setCurtain(false)
    setOpenPhoto(-1)
  }

  function toggleMusic() {
    try {
      music.current = music.current || makeMusic()
      const playing = music.current.toggle()
      setMuted(!playing)
    } catch (error) {
      setNotice(error.message)
    }
  }

  const photoCount = config.photos.filter(Boolean).length

  return (
    <main className={`celebration ${lit ? 'is-lit' : ''} ${stage === 'gallery' ? 'is-gallery' : ''}`}>
      <div className="ambient-glow" />
      <div className="floating-hearts" aria-hidden="true">{hearts.map((heart) => <span key={heart.id} style={{ left: `${heart.left}%`, animationDelay: `${heart.delay}s`, animationDuration: `${heart.duration}s` }}>♥</span>)}</div>
      {balloons && <div className="balloon-field" aria-hidden="true">{Array.from({ length: 14 }, (_, index) => <span key={index} style={{ '--x': `${4 + (index * 37) % 91}%`, '--delay': `${index * 0.22}s`, '--size': `${42 + (index * 13) % 25}px`, '--colour': ['#ff4e70', '#ffd46c', '#9c8bff', '#67d8b1', '#ff96c8'][index % 5] }} />)}</div>}
      <div className={`string-lights ${lit ? 'lights-on' : ''}`} aria-hidden="true">{Array.from({ length: 18 }, (_, index) => <i key={index} style={{ '--i': index }} />)}</div>

      <section className={`scene ${stage === 'intro' ? 'scene-active' : ''}`} aria-live="polite">
        <div className="glass-card intro-card">
          <p className="eyebrow">A little surprise for {config.name}</p>
          <div className="slide-stack"><h1 key={slide}>{slide === 0 ? <>Hey <span>{config.name}</span>, have a look at this.</> : INTRO_SLIDES[slide]}</h1></div>
          {slide === 2 && <p className="soft-copy">Turn your sound on for the full surprise.</p>}
          <div className="slide-dots" aria-hidden="true">{INTRO_SLIDES.map((item, index) => <i className={index === slide ? 'active' : ''} key={item} />)}</div>
          {slide < INTRO_SLIDES.length - 1
            ? <button className="button primary" type="button" onClick={() => setSlide((current) => current + 1)}>Next <span aria-hidden="true">→</span></button>
            : <div className="button-row"><button className="button primary" type="button" onClick={() => continueIntro(true)}>Play music <span aria-hidden="true">♫</span></button><button className="text-button" type="button" onClick={() => continueIntro(false)}>Continue without music</button></div>}
        </div>
      </section>

      <section className={`scene action-scene ${stage === 'actions' ? 'scene-active' : ''}`}>
        <div className="action-content">
          <p>{actions[action]?.prompt}</p>
          <button className="button primary" type="button" onClick={runAction}><Icon name={actions[action]?.icon} />{actions[action]?.label}</button>
        </div>
      </section>

      <section className={`scene message-scene ${stage === 'message' ? 'scene-active' : ''}`}>
        <article className="glass-card message-card">
          <p className="eyebrow">A note, from the heart</p>
          <h2>My dearest {config.name},</h2>
          <p>{config.message}</p>
          <button className="button secondary" type="button" onClick={() => { setStage('gallery'); setBalloons(false) }}>Our memories <span aria-hidden="true">♡</span></button>
        </article>
      </section>

      <section className={`scene gallery-scene ${stage === 'gallery' ? 'scene-active' : ''}`}>
        <div className="gallery-content">
          <p className="eyebrow">The best moments</p>
          <h2>Moments in time</h2>
          {photoCount === 0 && <p className="soft-copy">A few favourite words for a few favourite memories.</p>}
          <div className="memory-grid">
            {config.captions.map((caption, index) => (
              <button className={`memory-tile ${openPhoto === index ? 'memory-open' : ''}`} key={`${caption}-${index}`} type="button" onClick={() => setOpenPhoto((current) => current === index ? -1 : index)} aria-label={`${caption}${config.photos[index] ? '' : ', no photo added'}`}>
                {config.photos[index] ? <img src={`${API_BASE}${config.photos[index]}`} alt="" /> : <span className="memory-placeholder"><Icon name="camera" /><small>A favourite moment</small></span>}
                <span className="memory-caption"><span>{caption}</span><Icon name="heart" /></span>
              </button>
            ))}
          </div>
          <div className="button-row gallery-actions"><button className="button secondary" type="button" onClick={replay}>Replay the surprise</button><span className="memory-count">{photoCount} {photoCount === 1 ? 'photo' : 'photos'} shared</span></div>
        </div>
      </section>

      <div className={`curtain ${curtain ? 'curtain-closed' : ''}`} aria-hidden="true"><i /><i /></div>
      {(stage === 'message' || stage === 'gallery') && <button className={`sound-button ${muted ? 'sound-muted' : ''}`} aria-label={muted ? 'Turn music on' : 'Turn music off'} type="button" onClick={toggleMusic}><Icon name="sound" /></button>}
      {notice && <p className="guest-notice" role="status">{notice}</p>}
      <a className="made-with-love" href="?">made with <span>♥</span> for you</a>
    </main>
  )
}

function App() {
  const params = new URLSearchParams(window.location.search)
  const sharedId = params.get('id')
  const manageId = params.get('manage')
  const [mode, setMode] = useState(sharedId ? 'loading' : manageId ? 'admin-loading' : 'create')
  const [config, setConfig] = useState(null)
  const [stats, setStats] = useState(null)
  const [adminToken, setAdminToken] = useState(() => manageId ? readAdminToken(manageId) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(() => manageId && !readAdminToken(manageId) ? 'Owner access is saved in the browser that created this surprise. Open the creator browser to manage it.' : '')
  const [copyState, setCopyState] = useState('')

  const loadAdmin = useCallback((id, token) => request(`/api/admin/${id}`, { headers: { Authorization: `Bearer ${token}` } }), [])

  useEffect(() => {
    if (sharedId) {
      request(`/api/surprises/${sharedId}`)
        .then((result) => { setConfig(result); setMode('guest') })
        .catch((issue) => { setError(issue.message); setMode('not-found') })
    } else if (manageId && adminToken) {
      loadAdmin(manageId, adminToken)
        .then((result) => {
          setConfig(result.config)
          setStats(result.stats)
          setError('')
          setMode('admin')
        })
        .catch((issue) => {
          setError(issue.message)
          setMode('admin')
        })
    }
  }, [sharedId, manageId, adminToken, loadAdmin])

  async function createSurprise(nextConfig) {
    setBusy(true)
    setError('')
    try {
      const result = await request('/api/surprises', { method: 'POST', body: JSON.stringify(nextConfig) })
      let accessWarning = ''
      try {
        saveAdminToken(result.id, result.adminToken)
      } catch {
        accessWarning = 'This browser could not save owner access. Keep this tab open to manage your surprise.'
      }
      setAdminToken(result.adminToken)
      window.history.replaceState({}, '', `?manage=${result.id}`)
      setConfig(result.config)
      setStats({ totalViews: 0, recentViews: [] })
      setError(accessWarning)
      setMode('admin')
    } catch (issue) {
      setError(issue.message)
    } finally {
      setBusy(false)
    }
  }

  async function updateSurprise(nextConfig) {
    setBusy(true)
    setError('')
    try {
      const result = await request(`/api/admin/${manageId}`, { method: 'PUT', headers: { Authorization: `Bearer ${adminToken}` }, body: JSON.stringify(nextConfig) })
      setConfig(result.config)
      return true
    } catch (issue) {
      setError(issue.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?id=${manageId}`)
      setCopyState('copied')
      window.setTimeout(() => setCopyState(''), 2200)
    } catch {
      setCopyState('error')
    }
  }

  if (mode === 'loading') return <main className="loading-screen"><span className="loader" />Opening the surprise…</main>
  if (mode === 'not-found') return <main className="not-found"><span className="brand-mark"><Icon name="heart" /></span><h1>This surprise isn't here.</h1><p>{error}</p><a className="button primary" href="/">Create a birthday surprise</a></main>
  if (mode === 'guest' && config) return <Celebration id={sharedId} config={config} />
  if (mode === 'admin-loading' && !error) return <main className="loading-screen"><span className="loader" />Opening your surprise…</main>
  if (mode === 'admin') return <Admin id={manageId} config={config || emptyConfig()} stats={stats} onUpdate={updateSurprise} onCopy={copyLink} copyState={copyState} error={error} busy={busy} onRefresh={async () => {
    try {
      const result = await loadAdmin(manageId, adminToken)
      setConfig(result.config)
      setStats(result.stats)
      setError('')
    } catch (issue) {
      setError(issue.message)
    }
  }} />
  if (mode === 'admin-loading') return <Admin id={manageId} config={config || emptyConfig()} stats={stats} onUpdate={updateSurprise} onCopy={copyLink} copyState={copyState} error={error} busy={busy} onRefresh={async () => {
    try {
      const result = await loadAdmin(manageId, adminToken)
      setConfig(result.config)
      setStats(result.stats)
      setError('')
    } catch (issue) {
      setError(issue.message)
    }
  }} />
  return <Creator onCreate={createSurprise} busy={busy} error={error} />
}

export default App
