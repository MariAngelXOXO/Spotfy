import { useEffect, useMemo, useRef, useState } from "react";

async function api(path, options) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: { ...(options?.body ? { "Content-Type": "application/json" } : {}), ...options?.headers }
  });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    const error = new Error(data?.error || "Não foi possível concluir a solicitação.");
    error.status = response.status;
    throw error;
  }
  return data;
}

function Icon({ name, size = 20 }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  const paths = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
    library: <><path d="M4 5v14M8 5v14M12 5v14M17 7v12M21 5v14" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    heart: <path d="M20.8 8.7c0 5.1-8.8 10-8.8 10s-8.8-4.9-8.8-10a4.5 4.5 0 0 1 8.8-1.6 4.5 4.5 0 0 1 8.8 1.6Z" />,
    play: <path d="m8 5 12 7-12 7V5Z" fill="currentColor" stroke="none" />,
    pause: <><path d="M8 5v14M16 5v14" strokeWidth="3" /></>,
    next: <><path d="m5 5 10 7-10 7V5ZM19 5v14" /></>,
    previous: <><path d="m19 5-10 7 10 7V5ZM5 5v14" /></>,
    shuffle: <><path d="m3 18 6-6-6-6M15 6h2a4 4 0 0 1 4 4M15 18h2a4 4 0 0 0 4-4M9 12l3 3" /><path d="m18 3 3 3-3 3M18 15l3 3-3 3" /></>,
    repeat: <><path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /></>,
    volume: <><path d="M11 5 6 9H3v6h3l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    music: <><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>,
    trash: <><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5" /></>
  };
  return <svg {...common}>{paths[name]}</svg>;
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "0:00";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function AuthScreen({ onAuthenticated, initialError }) {
  const [registering, setRegistering] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (registering && password !== confirmation) {
      setError("As senhas não coincidem.");
      return;
    }
    setSubmitting(true);
    try {
      const user = await api(registering ? "/auth/register" : "/auth/login", {
        method: "POST",
        body: JSON.stringify(registering ? { displayName, email, password } : { email, password })
      });
      onAuthenticated(user);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <a className="brand auth-brand" href="#"><span className="brand-mark"><Icon name="music" size={23} /></span> spotfy</a>
        <span className="eyebrow">{registering ? "SUA MÚSICA COMEÇA AQUI" : "BEM-VINDA DE VOLTA"}</span>
        <h1>{registering ? "Crie sua conta" : "Entre para ouvir"}</h1>
        <p className="auth-subtitle">{registering ? "Monte sua biblioteca e encontre a trilha do seu momento." : "Acesse suas playlists e músicas favoritas."}</p>
        <div className="auth-tabs">
          <button className={!registering ? "selected" : ""} onClick={() => { setRegistering(false); setError(""); }}>Entrar</button>
          <button className={registering ? "selected" : ""} onClick={() => { setRegistering(true); setError(""); }}>Criar conta</button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          {registering && <label>Nome<input autoComplete="name" required maxLength={60} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Como podemos te chamar?" /></label>}
          <label>E-mail<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="voce@exemplo.com" /></label>
          <label>Senha<input type="password" autoComplete={registering ? "new-password" : "current-password"} required minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Pelo menos 8 caracteres" /></label>
          {registering && <label>Confirme a senha<input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Digite a senha novamente" /></label>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          <button className="auth-submit" type="submit" disabled={submitting}>{submitting ? "Aguarde…" : registering ? "Criar conta" : "Entrar"}</button>
        </form>
        <p className="auth-terms">Ao continuar, seus dados são armazenados com segurança neste aplicativo.</p>
      </section>
    </main>
  );
}

function ProfileDialog({ user, onClose, onUpdated, onLogout, onDeleted }) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveProfile(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const updated = await api("/me", { method: "PATCH", body: JSON.stringify({ displayName, email }) });
      onUpdated(updated);
      setMessage("Perfil atualizado.");
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await api("/me/password", { method: "PUT", body: JSON.stringify({ currentPassword, newPassword }) });
      setCurrentPassword("");
      setNewPassword("");
      setMessage("Senha atualizada.");
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount() {
    if (!window.confirm("Excluir sua conta, playlists e músicas favoritas permanentemente?")) return;
    setError("");
    setBusy(true);
    try {
      await api("/me", { method: "DELETE" });
      onDeleted();
    } catch (cause) {
      setError(cause.message);
      setBusy(false);
    }
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-title">
        <div className="dialog-heading"><div><span className="eyebrow">SUA CONTA</span><h2 id="profile-title">Perfil e segurança</h2></div><button className="icon-button" aria-label="Fechar" onClick={onClose}><Icon name="close" /></button></div>
        <form className="profile-form" onSubmit={saveProfile}>
          <label>Nome<input required maxLength={60} value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
          <label>E-mail<input type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <button className="auth-submit" disabled={busy}>Salvar perfil</button>
        </form>
        <form className="profile-form password-form" onSubmit={changePassword}>
          <h3>Alterar senha</h3>
          <label>Senha atual<input type="password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
          <label>Nova senha<input type="password" required minLength={8} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
          <button className="outline-button" disabled={busy}>Atualizar senha</button>
        </form>
        {error && <div className="auth-error" role="alert">{error}</div>}
        {message && <div className="profile-success" role="status">{message}</div>}
        <div className="account-actions"><button className="outline-button" disabled={busy} onClick={onLogout}>Sair da conta</button><button className="danger-button" disabled={busy} onClick={deleteAccount}>Excluir conta</button></div>
      </section>
    </div>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileLibraryOpen, setMobileLibraryOpen] = useState(false);
  const [tracks, setTracks] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [current, setCurrent] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [repeatEnabled, setRepeatEnabled] = useState(false);
  const [activeView, setActiveView] = useState("home");
  const [selectedPlaylist, setSelectedPlaylist] = useState(null);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [volume, setVolume] = useState(0.75);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const audioRef = useRef(null);

  useEffect(() => {
    api("/me")
      .then(setUser)
      .catch((cause) => {
        if (cause.status !== 401) setAuthError(cause.message);
      })
      .finally(() => setAuthLoading(false));
  }, []);

  async function refresh() {
    const [trackData, playlistData, favoriteData] = await Promise.all([
      api(`/tracks${search ? `?search=${encodeURIComponent(search)}` : ""}`),
      api("/playlists"),
      api("/favorites")
    ]);
    setTracks(trackData);
    setPlaylists(playlistData);
    setFavorites(favoriteData);
    if (selectedPlaylist) {
      setSelectedPlaylist(playlistData.find((playlist) => playlist.id === selectedPlaylist.id) || null);
    }
  }

  useEffect(() => {
    if (!user) return;
    refresh()
      .catch((cause) => setError(cause.message))
      .finally(() => setLoading(false));
  }, [search, user]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current) return;
    audio.src = current.audioUrl;
    audio.volume = volume;
    audio.play()
      .then(() => setIsPlaying(true))
      .catch(() => {
        setIsPlaying(false);
        setError("Não foi possível reproduzir a amostra de áudio. Tente outra música.");
      });
  }, [current]);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = volume;
    audioRef.current.loop = repeatEnabled;
  }, [volume, repeatEnabled]);

  const visibleTracks = useMemo(() => {
    if (activeView === "favorites") return favorites;
    if (activeView === "playlist" && selectedPlaylist) return selectedPlaylist.tracks;
    return tracks;
  }, [activeView, favorites, selectedPlaylist, tracks]);

  const title = activeView === "favorites"
    ? "Músicas curtidas"
    : activeView === "playlist" && selectedPlaylist
      ? selectedPlaylist.name
      : search ? `Resultados para “${search}”` : "Boa música, bons momentos";

  async function toggleFavorite(track) {
    const liked = favorites.some((item) => item.id === track.id);
    try {
      const result = await api(`/favorites/${track.id}`, { method: liked ? "DELETE" : "POST" });
      setFavorites(result);
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function createPlaylist() {
    const name = window.prompt("Qual será o nome da playlist?");
    if (!name?.trim()) return;
    try {
      const playlist = await api("/playlists", { method: "POST", body: JSON.stringify({ name }) });
      setPlaylists((currentPlaylists) => [playlist, ...currentPlaylists]);
      setSelectedPlaylist(playlist);
      setActiveView("playlist");
      setMobileLibraryOpen(false);
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function addToPlaylist(track) {
    if (!playlists.length) {
      setError("Crie uma playlist antes de adicionar músicas.");
      return;
    }
    const choice = window.prompt(`Digite o número da playlist:\n${playlists.map((playlist, index) => `${index + 1}. ${playlist.name}`).join("\n")}`);
    const index = Number(choice) - 1;
    if (!Number.isInteger(index) || !playlists[index]) return;
    try {
      const updated = await api(`/playlists/${playlists[index].id}/tracks/${track.id}`, { method: "POST" });
      setPlaylists((items) => items.map((item) => item.id === updated.id ? updated : item));
      if (selectedPlaylist?.id === updated.id) setSelectedPlaylist(updated);
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function deletePlaylist(playlist) {
    if (!window.confirm(`Excluir a playlist “${playlist.name}”?`)) return;
    try {
      await api(`/playlists/${playlist.id}`, { method: "DELETE" });
      setPlaylists((items) => items.filter((item) => item.id !== playlist.id));
      if (selectedPlaylist?.id === playlist.id) {
        setSelectedPlaylist(null);
        setActiveView("home");
      }
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function renamePlaylist(playlist) {
    const name = window.prompt("Novo nome da playlist:", playlist.name);
    if (!name?.trim() || name.trim() === playlist.name) return;
    try {
      const updated = await api(`/playlists/${playlist.id}`, { method: "PATCH", body: JSON.stringify({ name }) });
      setPlaylists((items) => items.map((item) => item.id === updated.id ? updated : item));
      if (selectedPlaylist?.id === updated.id) setSelectedPlaylist(updated);
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function removeFromPlaylist(track) {
    if (!selectedPlaylist) return;
    try {
      const updated = await api(`/playlists/${selectedPlaylist.id}/tracks/${track.id}`, { method: "DELETE" });
      setSelectedPlaylist(updated);
      setPlaylists((items) => items.map((item) => item.id === updated.id ? updated : item));
    } catch (cause) {
      setError(cause.message);
    }
  }

  function playTrack(track) {
    setError("");
    if (current?.id === track.id) {
      togglePlayback();
      return;
    }
    setCurrent(track);
  }

  function togglePlayback() {
    if (!audioRef.current || !current) {
      if (visibleTracks[0]) setCurrent(visibleTracks[0]);
      return;
    }
    if (audioRef.current.paused) {
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => setError("Não foi possível reproduzir esta amostra."));
    } else {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  }

  function skip(direction) {
    const list = visibleTracks.length ? visibleTracks : tracks;
    if (!list.length) return;
    const index = list.findIndex((track) => track.id === current?.id);
    const nextIndex = index < 0
      ? direction > 0 ? 0 : list.length - 1
      : (index + direction + list.length) % list.length;
    setCurrent(list[nextIndex]);
  }

  function shuffleTrack() {
    const list = visibleTracks.length ? visibleTracks : tracks;
    const candidates = list.filter((track) => track.id !== current?.id);
    if (candidates.length) playTrack(candidates[Math.floor(Math.random() * candidates.length)]);
  }

  function submitSearch(event) {
    event.preventDefault();
    setActiveView("home");
    setSelectedPlaylist(null);
    setSearch(query.trim());
  }

  const inPlaylist = activeView === "playlist" && selectedPlaylist;
  const likedIds = new Set(favorites.map((track) => track.id));

  if (authLoading) {
    return <main className="auth-page"><div className="auth-loading">Carregando sua conta…</div></main>;
  }
  if (!user) {
    return <AuthScreen initialError={authError} onAuthenticated={(authenticatedUser) => { setUser(authenticatedUser); setLoading(true); setError(""); setAuthError(""); }} />;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setActiveView("home"); setSearch(""); setSelectedPlaylist(null); }}>
          <span className="brand-mark"><Icon name="music" size={23} /></span> spotfy
        </a>
        <nav className="primary-nav" aria-label="Navegação principal">
          <button className={activeView === "home" ? "nav-link active" : "nav-link"} onClick={() => { setActiveView("home"); setSelectedPlaylist(null); setSearch(""); setQuery(""); }}>
            <Icon name="home" /> Início
          </button>
          <button className="nav-link" onClick={() => document.getElementById("search-input")?.focus()}>
            <Icon name="search" /> Buscar
          </button>
          <button className={`nav-link mobile-library-toggle ${mobileLibraryOpen ? "active" : ""}`} aria-expanded={mobileLibraryOpen} onClick={() => setMobileLibraryOpen((open) => !open)}>
            <Icon name="library" /> Biblioteca
          </button>
        </nav>

        <section className="library">
          <div className="library-heading">
            <button className="nav-link library-title" onClick={() => setActiveView("home")}><Icon name="library" /> Sua biblioteca</button>
            <button className="icon-button" aria-label="Criar playlist" title="Criar playlist" onClick={createPlaylist}><Icon name="plus" /></button>
          </div>
          <button className={activeView === "favorites" ? "library-item selected" : "library-item"} onClick={() => { setActiveView("favorites"); setSelectedPlaylist(null); }}>
            <span className="favorite-cover"><Icon name="heart" size={18} /></span>
            <span><strong>Músicas curtidas</strong><small>{favorites.length} músicas</small></span>
          </button>
          <div className="playlist-list">
            {playlists.map((playlist) => (
              <div className={selectedPlaylist?.id === playlist.id ? "playlist-entry selected" : "playlist-entry"} key={playlist.id}>
                <button className="playlist-link" onClick={() => { setSelectedPlaylist(playlist); setActiveView("playlist"); }}>
                  <span className="playlist-dot"><Icon name="music" size={16} /></span>
                  <span className="playlist-name">{playlist.name}</span>
                </button>
                <button className="delete-playlist" type="button" title="Excluir playlist" aria-label={`Excluir ${playlist.name}`} onClick={() => deletePlaylist(playlist)}><Icon name="trash" size={15} /></button>
              </div>
            ))}
          </div>
        </section>
        <div className="sidebar-footer">Sua trilha sonora começa aqui.</div>
      </aside>

      {mobileLibraryOpen && <div className="mobile-library-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setMobileLibraryOpen(false); }}>
        <section className="mobile-library-panel" aria-label="Sua biblioteca">
          <div className="mobile-library-heading"><h2>Sua biblioteca</h2><div><button className="icon-button" aria-label="Criar playlist" onClick={createPlaylist}><Icon name="plus" /></button><button className="icon-button" aria-label="Fechar biblioteca" onClick={() => setMobileLibraryOpen(false)}><Icon name="close" /></button></div></div>
          <button className="mobile-library-item" onClick={() => { setActiveView("favorites"); setSelectedPlaylist(null); setMobileLibraryOpen(false); }}>
            <span className="favorite-cover"><Icon name="heart" size={18} /></span><span><strong>Músicas curtidas</strong><small>{favorites.length} músicas</small></span>
          </button>
          <div className="mobile-playlist-list">
            {playlists.map((playlist) => <button key={playlist.id} className="mobile-library-item" onClick={() => { setSelectedPlaylist(playlist); setActiveView("playlist"); setMobileLibraryOpen(false); }}>
              <span className="playlist-dot"><Icon name="music" size={16} /></span><span><strong>{playlist.name}</strong><small>{playlist.tracks.length} músicas</small></span>
            </button>)}
          </div>
        </section>
      </div>}

      <main className="main-panel">
        <header className="topbar">
          <div className="history-buttons"><button aria-label="Voltar" onClick={() => setActiveView("home")}>‹</button><button aria-label="Avançar" onClick={() => setActiveView("home")}>›</button></div>
          <form className="search-box" onSubmit={submitSearch}>
            <Icon name="search" size={19} />
            <input id="search-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="O que você quer ouvir?" aria-label="Buscar músicas, artistas ou álbuns" />
            {query && <button className="clear-search" type="button" aria-label="Limpar busca" onClick={() => { setQuery(""); setSearch(""); }}>×</button>}
          </form>
          <button className="profile-chip" onClick={() => setProfileOpen(true)} aria-label="Abrir perfil e segurança"><span>{user.displayName.slice(0, 1).toLocaleUpperCase("pt-BR")}</span> {user.displayName}</button>
        </header>

        <div className="content-scroll">
          {error && <div className="error-banner" role="alert">{error}<button aria-label="Fechar mensagem" onClick={() => setError("")}><Icon name="close" size={17} /></button></div>}
          {!search && activeView === "home" && (
            <section className="hero">
              <div className="hero-copy"><span className="eyebrow">SEU SOM, DO SEU JEITO</span><h1>Encontre a trilha<br />do seu momento.</h1><p>Explore novos sons e crie playlists com a sua cara.</p><button className="hero-button" onClick={() => document.getElementById("track-list")?.scrollIntoView({ behavior: "smooth" })}><Icon name="play" size={17} /> Explorar músicas</button></div>
              <div className="hero-art" aria-hidden="true"><div className="hero-disc"><span></span></div><div className="hero-orbit"></div><div className="hero-note">♫</div></div>
              <div className="hero-glow"></div>
            </section>
          )}

          <section className="music-section" id="track-list">
            <div className="section-heading">
              <div><span className="eyebrow">{inPlaylist ? "SUA COLEÇÃO" : activeView === "favorites" ? "SUA COLEÇÃO" : "FEITO PARA VOCÊ"}</span><h2>{title}</h2></div>
              {inPlaylist && <div className="playlist-actions"><button className="outline-button" onClick={() => renamePlaylist(selectedPlaylist)}>Renomear</button><button className="outline-button" onClick={() => deletePlaylist(selectedPlaylist)}><Icon name="trash" size={16} /> Excluir</button></div>}
            </div>

            {loading ? <div className="empty-state">Carregando seu som…</div> : visibleTracks.length === 0 ? (
              <div className="empty-state"><span className="empty-icon"><Icon name={activeView === "favorites" ? "heart" : "music"} size={24} /></span><strong>{activeView === "favorites" ? "Suas favoritas aparecem aqui" : inPlaylist ? "Playlist ainda vazia" : "Nenhuma música encontrada"}</strong><p>{activeView === "favorites" ? "Toque no coração de uma música para salvá-la." : inPlaylist ? "Adicione músicas usando o menu de cada faixa." : "Tente buscar por outro título ou artista."}</p></div>
            ) : (
              <>
                <div className="track-table-head"><span>#</span><span>TÍTULO</span><span>ÁLBUM</span><span>GÊNERO</span><span><Icon name="music" size={15} /></span><span></span></div>
                <div className="track-list">
                  {visibleTracks.map((track, index) => (
                    <div className={`track-row ${current?.id === track.id ? "now-playing" : ""}`} key={track.id}>
                      <button className="track-number" aria-label={`Tocar ${track.title}`} onClick={() => playTrack(track)}>{current?.id === track.id && isPlaying ? <Icon name="volume" size={17} /> : <><span className="number">{String(index + 1).padStart(2, "0")}</span><span className="row-play"><Icon name="play" size={16} /></span></>}</button>
                      <button className="track-title-cell" onClick={() => playTrack(track)}><span className="cover-art" style={{ background: track.artwork }}><Icon name="music" size={19} /></span><span className="track-copy"><strong>{track.title}</strong><small>{track.artist}</small></span></button>
                      <span className="album-cell">{track.album}</span>
                      <span className="genre-pill">{track.genre}</span>
                      <button className={likedIds.has(track.id) ? "like-button liked" : "like-button"} aria-label={likedIds.has(track.id) ? "Remover das favoritas" : "Curtir música"} onClick={() => toggleFavorite(track)}><Icon name="heart" size={17} /></button>
                      <div className="row-actions"><span>{formatTime(track.duration)}</span><button aria-label={`Adicionar ${track.title} a uma playlist`} title="Adicionar à playlist" onClick={() => addToPlaylist(track)}><Icon name="plus" size={18} /></button>{inPlaylist && <button aria-label={`Remover ${track.title} da playlist`} title="Remover da playlist" onClick={() => removeFromPlaylist(track)}><Icon name="close" size={17} /></button>}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {activeView === "home" && !search && <section className="tip-card"><div className="tip-icon"><Icon name="heart" size={19} /></div><div><strong>Salve o que você ama</strong><p>Curta uma música para encontrá-la rapidinho na sua biblioteca.</p></div><button onClick={() => setActiveView("favorites")}>Ver favoritas <span>→</span></button></section>}
          <footer className="content-footer">Amostras de áudio para demonstração · Feito para ouvir do seu jeito</footer>
        </div>
      </main>

      <footer className="player-bar">
        <audio ref={audioRef} onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)} onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)} onEnded={() => skip(1)} onError={() => { if (current) { setIsPlaying(false); setError("A amostra de áudio não está disponível no momento."); } }} />
        <div className="now-playing-info">
          {current ? <><span className="cover-art player-cover" style={{ background: current.artwork }}><Icon name="music" size={18} /></span><span className="track-copy"><strong>{current.title}</strong><small>{current.artist}</small></span><button className={likedIds.has(current.id) ? "like-button liked" : "like-button"} aria-label="Curtir música atual" onClick={() => toggleFavorite(current)}><Icon name="heart" size={17} /></button></> : <span className="player-placeholder"><span className="placeholder-art"><Icon name="music" size={17} /></span><span>Escolha uma música<small>Seu próximo som começa aqui</small></span></span>}
        </div>
        <div className="player-center">
          <div className="player-controls">
            <button aria-label="Aleatório" title="Aleatório" onClick={shuffleTrack}><Icon name="shuffle" size={17} /></button>
            <button aria-label="Anterior" onClick={() => skip(-1)}><Icon name="previous" size={19} /></button>
            <button className="play-toggle" aria-label={isPlaying ? "Pausar" : "Reproduzir"} onClick={togglePlayback}><Icon name={isPlaying ? "pause" : "play"} size={18} /></button>
            <button aria-label="Próxima" onClick={() => skip(1)}><Icon name="next" size={19} /></button>
            <button className={`repeat-control ${repeatEnabled ? "repeat-enabled" : ""}`} aria-label={repeatEnabled ? "Desativar repetição" : "Ativar repetição"} aria-pressed={repeatEnabled} title="Repetir faixa" onClick={() => setRepeatEnabled((enabled) => !enabled)}><Icon name="repeat" size={17} /></button>
          </div>
          <div className="progress-row"><span>{formatTime(time)}</span><input aria-label="Posição da música" type="range" min="0" max={duration || 0} step="1" value={Math.min(time, duration || 0)} onChange={(event) => { if (audioRef.current) audioRef.current.currentTime = Number(event.target.value); }} /><span>{formatTime(duration)}</span></div>
        </div>
        <div className="player-volume"><Icon name="volume" size={18} /><input aria-label="Volume" type="range" min="0" max="1" step="0.01" value={volume} onChange={(event) => setVolume(Number(event.target.value))} /></div>
      </footer>
      {profileOpen && <ProfileDialog user={user} onClose={() => setProfileOpen(false)} onUpdated={setUser} onLogout={async () => {
        try {
          await api("/auth/logout", { method: "POST" });
          setProfileOpen(false);
          audioRef.current?.pause();
          setUser(null);
          setCurrent(null);
          setIsPlaying(false);
        } catch (cause) {
          setError(cause.message);
        }
      }} onDeleted={() => {
        setProfileOpen(false);
        audioRef.current?.pause();
        setUser(null);
        setCurrent(null);
        setIsPlaying(false);
      }} />}
    </div>
  );
}

export default App;
