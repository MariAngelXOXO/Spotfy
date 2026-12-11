import { useEffect, useMemo, useRef, useState } from "react";

async function api(path, options) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      headers: { ...(options?.body ? { "Content-Type": "application/json" } : {}), ...options?.headers }
    });
  } catch {
    throw new Error("Não foi possível acessar a API. Verifique se o backend está em execução e tente novamente.");
  }
  let data = null;
  if (response.status !== 204 && response.headers.get("content-type")?.includes("application/json")) {
    try {
      data = await response.json();
    } catch {
      if (response.ok) throw new Error("O servidor retornou uma resposta inválida.");
    }
  }
  if (!response.ok) {
    const message = response.status >= 500
      ? "Não foi possível conectar ao servidor. Verifique se a API e o MySQL estão em execução."
      : "Não foi possível concluir a solicitação.";
    const error = new Error(data?.error || message);
    error.status = response.status;
    throw error;
  }
  if (response.status !== 204 && data === null) throw new Error("O servidor retornou uma resposta inválida.");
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

async function prepareImage(file, dimension = 384) {
  if (!file || !file.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem.");
  if (file.size > 10 * 1024 * 1024) throw new Error("A imagem original deve ter no máximo 10 MB.");

  const image = await createImageBitmap(file);
  if (image.width * image.height > 16_000_000) {
    image.close();
    throw new Error("A imagem não pode ultrapassar 16 megapixels.");
  }
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = dimension;
  canvas.height = dimension;
  const context = canvas.getContext("2d");
  if (!context) {
    image.close();
    throw new Error("Não foi possível preparar a imagem neste navegador.");
  }
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, dimension, dimension);
  image.close();

  for (const quality of [0.86, 0.76, 0.66, 0.56]) {
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Não foi possível converter a imagem.")), "image/webp", quality);
    });
    if (blob.type !== "image/webp") throw new Error("Este navegador não oferece suporte à conversão WebP.");
    if (blob.size <= 256 * 1024) {
      return `data:image/webp;base64,${await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(new Error("Não foi possível ler a imagem convertida."));
        reader.readAsDataURL(blob);
      })}`;
    }
  }
  throw new Error("A imagem continua grande demais após a conversão.");
}

function Avatar({ src, name, className = "avatar" }) {
  return <span className={className}>{src ? <img src={src} alt="" /> : name?.trim().slice(0, 1).toLocaleUpperCase("pt-BR") || "?"}</span>;
}

function AuthScreen({ onAuthenticated, initialError }) {
  const [registering, setRegistering] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [nickname, setNickname] = useState("");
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
        body: JSON.stringify(registering ? { displayName, nickname, email, password } : { email, password })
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
        <a className="brand auth-brand" href="#"><span className="brand-mark"><img src="/images/brand-icon.png" alt="" /></span> Ritmly</a>
        <span className="eyebrow">{registering ? "SUA MÚSICA COMEÇA AQUI" : "BEM-VINDA DE VOLTA"}</span>
        <h1>{registering ? "Crie sua conta" : "Entre para ouvir"}</h1>
        <p className="auth-subtitle">{registering ? "Monte sua biblioteca e encontre a trilha do seu momento." : "Acesse suas playlists e músicas favoritas."}</p>
        <div className="auth-tabs">
          <button className={!registering ? "selected" : ""} onClick={() => { setRegistering(false); setError(""); }}>Entrar</button>
          <button className={registering ? "selected" : ""} onClick={() => { setRegistering(true); setError(""); }}>Criar conta</button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          {registering && <label>Nome<input autoComplete="name" required maxLength={60} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Como podemos te chamar?" /></label>}
          {registering && <label>Apelido<input autoComplete="username" required minLength={3} maxLength={24} value={nickname} onChange={(event) => setNickname(event.target.value)} placeholder="Seu nome na comunidade" /></label>}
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
  const [nickname, setNickname] = useState(user.nickname);
  const [email, setEmail] = useState(user.email);
  const [avatar, setAvatar] = useState(user.avatar);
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
      const updated = await api("/me", { method: "PATCH", body: JSON.stringify({ displayName, nickname, email, avatar }) });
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
          <div className="image-editor">
            <Avatar src={avatar} name={displayName} className="profile-avatar-preview" />
            <div><label className="file-button">Escolher foto<input type="file" accept="image/*" onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setError("");
              try { setAvatar(await prepareImage(file, 320)); } catch (cause) { setError(cause.message); }
            }} /></label>{avatar && <button className="text-button" type="button" onClick={() => setAvatar(null)}>Remover foto</button>}</div>
          </div>
          <label>Nome<input required maxLength={60} value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
          <label>Apelido<input required minLength={3} maxLength={24} value={nickname} onChange={(event) => setNickname(event.target.value)} /></label>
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

function PlaylistEditor({ playlist, onClose, onSave }) {
  const [name, setName] = useState(playlist?.name || "");
  const [cover, setCover] = useState(playlist?.cover || null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      await onSave({ name, cover });
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="profile-dialog playlist-editor" role="dialog" aria-modal="true" aria-labelledby="playlist-editor-title">
        <div className="dialog-heading"><div><span className="eyebrow">SUA COLEÇÃO</span><h2 id="playlist-editor-title">{playlist ? "Editar playlist" : "Criar playlist"}</h2></div><button className="icon-button" aria-label="Fechar" onClick={onClose}><Icon name="close" /></button></div>
        <form className="profile-form" onSubmit={submit}>
          <div className="image-editor">
            <span className="playlist-cover-preview">{cover ? <img src={cover} alt="" /> : <Icon name="music" size={30} />}</span>
            <div><label className="file-button">Escolher capa<input type="file" accept="image/*" onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setError("");
              try { setCover(await prepareImage(file)); } catch (cause) { setError(cause.message); }
            }} /></label>{cover && <button className="text-button" type="button" onClick={() => setCover(null)}>Remover capa</button>}</div>
          </div>
          <label>Nome da playlist<input autoFocus required maxLength={60} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Sons para relaxar" /></label>
          {error && <div className="auth-error" role="alert">{error}</div>}
          <button className="auth-submit" disabled={saving}>{saving ? "Salvando…" : playlist ? "Salvar alterações" : "Criar playlist"}</button>
        </form>
      </section>
    </div>
  );
}

const searchCategories = [
  ["all", "Tudo"],
  ["tracks", "Músicas"],
  ["artists", "Cantores"],
  ["albums", "Álbuns"],
  ["accounts", "Contas"],
  ["playlists", "Playlists"]
];

function DiscoveryResults({ results, category, onArtist, onAlbum, onAccount, onPlaylist }) {
  const groups = [
    { key: "artists", title: "Cantores", items: results?.artists || [] },
    { key: "albums", title: "Álbuns", items: results?.albums || [] },
    { key: "accounts", title: "Contas", items: results?.accounts || [] },
    { key: "playlists", title: "Playlists", items: results?.playlists || [] }
  ].filter((group) => (category === "all" || category === group.key) && group.items.length);

  if (category === "tracks") return null;
  if (!groups.length) {
    return category === "all" ? null : <div className="empty-state"><span className="empty-icon"><Icon name="search" /></span><strong>Nenhum resultado encontrado</strong><p>Tente outro nome, cantor, álbum ou playlist.</p></div>;
  }

  return <div className="discovery-groups">{groups.map((group) => (
    <section className="discovery-group" key={group.key}>
      <h3>{group.title}</h3>
      <div className="discovery-grid">
        {group.items.map((item) => {
          if (group.key === "accounts") {
            return <button className="discovery-card account-card" key={item.id} onClick={() => onAccount(item)}>
              <Avatar src={item.avatar} name={item.displayName} className="discovery-avatar" />
              <strong>{item.displayName}</strong><small>@{item.nickname}</small>
            </button>;
          }
          const isPlaylist = group.key === "playlists";
          const name = item.name;
          const subtitle = group.key === "artists"
            ? `${item.trackCount} músicas`
            : group.key === "albums"
              ? item.artist
              : `@${item.owner.nickname} · ${item.trackCount} músicas`;
          const cover = isPlaylist ? item.cover : null;
          const click = group.key === "artists" ? () => onArtist(item)
            : group.key === "albums" ? () => onAlbum(item)
              : () => onPlaylist(item);
          return <button className="discovery-card" key={item.id || `${group.key}-${item.name}-${item.artist || ""}`} onClick={click}>
            <span className={`discovery-art ${group.key === "artists" ? "artist-art" : ""}`} style={cover ? { backgroundImage: `url("${cover}")` } : { background: item.artwork || "linear-gradient(135deg,#087bff,#16c8e8)" }}>
              {!cover && <Icon name={group.key === "artists" ? "music" : "library"} size={24} />}
            </span>
            <strong>{name}</strong><small>{subtitle}</small>
          </button>;
        })}
      </div>
    </section>
  ))}</div>;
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
  const [searchResults, setSearchResults] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [current, setCurrent] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [repeatEnabled, setRepeatEnabled] = useState(false);
  const [activeView, setActiveView] = useState("home");
  const [selectedPlaylist, setSelectedPlaylist] = useState(null);
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [searchCategory, setSearchCategory] = useState("all");
  const [playlistEditor, setPlaylistEditor] = useState(null);
  const [navigation, setNavigation] = useState({
    entries: [{ view: "home", search: "", playlistId: null, accountId: null, category: "all" }],
    index: 0
  });
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [volume, setVolume] = useState(0.75);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const audioRef = useRef(null);

  function navigateTo(view, nextSearch = "", playlist = null, category = "all", account = null) {
    const entry = {
      view,
      search: nextSearch,
      playlistId: playlist?.id || null,
      accountId: account?.id || null,
      category
    };
    setNavigation((current) => {
      const currentEntry = current.entries[current.index];
      if (currentEntry.view === entry.view &&
          currentEntry.search === entry.search &&
          currentEntry.playlistId === entry.playlistId &&
          currentEntry.accountId === entry.accountId &&
          currentEntry.category === entry.category) {
        return current;
      }
      const entries = current.entries.slice(0, current.index + 1);
      entries.push(entry);
      return { entries, index: entries.length - 1 };
    });
    setActiveView(view);
    setSearch(nextSearch);
    setQuery(nextSearch);
    setSelectedPlaylist(playlist);
    setSelectedAccount(account);
    setSearchCategory(category);
  }

  async function navigateHistory(direction) {
    let index = navigation.index + direction;
    while (index >= 0 && index < navigation.entries.length) {
      const entry = navigation.entries[index];
      let playlist = entry.playlistId
        ? playlists.find((item) => item.id === entry.playlistId)
        : null;
      let account = entry.accountId && String(selectedAccount?.id) === String(entry.accountId)
        ? selectedAccount
        : null;
      try {
        if (entry.view === "playlist" && !playlist && String(selectedPlaylist?.id) === String(entry.playlistId)) {
          playlist = selectedPlaylist;
        }
        if (entry.view === "playlist" && !playlist) {
          playlist = await api(`/playlists/${entry.playlistId}`);
        }
        if (entry.view === "account" && !account) {
          account = await api(`/accounts/${entry.accountId}`);
        }
      } catch (cause) {
        if (cause.status === 404) {
          index += direction;
          continue;
        }
        setError(cause.message);
        return;
      }
      setNavigation((current) => ({ ...current, index }));
      setActiveView(entry.view);
      setSearch(entry.search);
      setQuery(entry.search);
      setSelectedPlaylist(playlist);
      setSelectedAccount(account);
      setSearchCategory(entry.category || "all");
      return;
    }
  }

  function resetAccountState() {
    setTracks([]);
    setPlaylists([]);
    setFavorites([]);
    setSearchResults(null);
    setCurrent(null);
    setIsPlaying(false);
    setSelectedPlaylist(null);
    setSelectedAccount(null);
    setPlaylistEditor(null);
    setActiveView("home");
    setSearchCategory("all");
    setSearch("");
    setQuery("");
    setNavigation({ entries: [{ view: "home", search: "", playlistId: null, accountId: null, category: "all" }], index: 0 });
    setDuration(0);
    setTime(0);
    setError("");
    setLoading(true);
  }

  useEffect(() => {
    api("/me")
      .then(setUser)
      .catch((cause) => {
        if (cause.status !== 401) setAuthError(cause.message);
      })
      .finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    Promise.all([
      api("/tracks"),
      api("/playlists"),
      api("/favorites")
    ])
      .then(([trackData, playlistData, favoriteData]) => {
        if (!active) return;
        setTracks(trackData);
        setPlaylists(playlistData);
        setFavorites(favoriteData);
        setSelectedPlaylist((current) => current
          ? playlistData.find((playlist) => playlist.id === current.id) || null
          : null);
      })
      .catch((cause) => {
        if (active) setError(cause.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user || !search) {
      setSearchResults(null);
      setSearchLoading(false);
      return;
    }
    let active = true;
    setSearchResults(null);
    setSearchLoading(true);
    api(`/search?q=${encodeURIComponent(search)}`)
      .then((results) => {
        if (active) setSearchResults(results);
      })
      .catch((cause) => {
        if (active) setError(cause.message);
      })
      .finally(() => {
        if (active) setSearchLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, user]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current) return;
    let active = true;
    audio.src = current.audioUrl;
    audio.volume = volume;
    audio.play()
      .then(() => {
        if (active) setIsPlaying(true);
      })
      .catch(() => {
        if (!active) return;
        setIsPlaying(false);
        setError("Não foi possível reproduzir a amostra de áudio. Tente outra música.");
      });
    return () => {
      active = false;
    };
  }, [current]);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = volume;
    audioRef.current.loop = repeatEnabled;
  }, [volume, repeatEnabled]);

  const visibleTracks = useMemo(() => {
    if (activeView === "favorites") return favorites;
    if (activeView === "playlist" && selectedPlaylist) return selectedPlaylist.tracks;
    if (activeView === "search") return searchResults?.tracks || [];
    return tracks;
  }, [activeView, favorites, searchResults, selectedPlaylist, tracks]);

  const title = activeView === "favorites"
    ? "Músicas curtidas"
    : activeView === "playlist" && selectedPlaylist
      ? selectedPlaylist.name
      : activeView === "search"
        ? `Resultados para “${search}”`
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
    setPlaylistEditor({ playlist: null });
    setMobileLibraryOpen(false);
  }

  async function savePlaylist({ name, cover }) {
    const editing = playlistEditor?.playlist;
    const updated = await api(editing ? `/playlists/${editing.id}` : "/playlists", {
      method: editing ? "PATCH" : "POST",
      body: JSON.stringify({ name, cover })
    });
    if (editing) {
      setPlaylists((items) => items.map((item) => item.id === updated.id ? updated : item));
      if (selectedPlaylist?.id === updated.id) setSelectedPlaylist(updated);
    } else {
      setPlaylists((items) => [updated, ...items]);
      navigateTo("playlist", "", updated);
    }
    setPlaylistEditor(null);
  }

  async function openPlaylist(playlist) {
    try {
      const fullPlaylist = Array.isArray(playlist.tracks) ? playlist : await api(`/playlists/${playlist.id}`);
      navigateTo("playlist", "", fullPlaylist);
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function openAccount(account) {
    try {
      const profile = Array.isArray(account.playlists) ? account : await api(`/accounts/${account.id}`);
      navigateTo("account", search, null, searchCategory, profile);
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
        navigateTo("home");
      }
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function renamePlaylist(playlist) {
    setPlaylistEditor({ playlist });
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
    navigateTo("search", query.trim(), null, searchCategory);
  }

  const inPlaylist = activeView === "playlist" && selectedPlaylist;
  const canEditPlaylist = inPlaylist && String(selectedPlaylist.ownerId) === String(user.id);
  const likedIds = new Set(favorites.map((track) => track.id));
  const hasOtherSearchResults = ["artists", "albums", "accounts", "playlists"]
    .some((category) => searchResults?.[category]?.length);

  if (authLoading) {
    return <main className="auth-page"><div className="auth-loading">Carregando sua conta…</div></main>;
  }
  if (!user) {
    return <AuthScreen initialError={authError} onAuthenticated={(authenticatedUser) => {
      resetAccountState();
      setUser(authenticatedUser);
      setAuthError("");
    }} />;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); navigateTo("home"); }}>
          <span className="brand-mark"><img src="/images/brand-icon.png" alt="" /></span> Ritmly
        </a>
        <nav className="primary-nav" aria-label="Navegação principal">
          <button className={activeView === "home" ? "nav-link active" : "nav-link"} onClick={() => navigateTo("home")}>
            <Icon name="home" /> Início
          </button>
          <button className={activeView === "search" ? "nav-link active" : "nav-link"} onClick={() => navigateTo("search", search)}>
            <Icon name="search" /> Pesquisar
          </button>
          <button className={`nav-link mobile-library-toggle ${mobileLibraryOpen ? "active" : ""}`} aria-expanded={mobileLibraryOpen} onClick={() => setMobileLibraryOpen((open) => !open)}>
            <Icon name="library" /> Biblioteca
          </button>
        </nav>

        <section className="library">
          <div className="library-heading">
            <button className="nav-link library-title" onClick={() => navigateTo("home")}><Icon name="library" /> Sua biblioteca</button>
            <button className="icon-button" aria-label="Criar playlist" title="Criar playlist" onClick={createPlaylist}><Icon name="plus" /></button>
          </div>
          <button className={activeView === "favorites" ? "library-item selected" : "library-item"} onClick={() => navigateTo("favorites")}>
            <span className="favorite-cover"><Icon name="heart" size={18} /></span>
            <span><strong>Músicas curtidas</strong><small>{favorites.length} músicas</small></span>
          </button>
          <div className="playlist-list">
            {playlists.map((playlist) => (
              <div className={selectedPlaylist?.id === playlist.id ? "playlist-entry selected" : "playlist-entry"} key={playlist.id}>
                <button className="playlist-link" onClick={() => navigateTo("playlist", "", playlist)}>
                  <span className="playlist-dot">{playlist.cover ? <img src={playlist.cover} alt="" /> : <Icon name="music" size={16} />}</span>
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
          <button className="mobile-library-item" onClick={() => { navigateTo("favorites"); setMobileLibraryOpen(false); }}>
            <span className="favorite-cover"><Icon name="heart" size={18} /></span><span><strong>Músicas curtidas</strong><small>{favorites.length} músicas</small></span>
          </button>
          <div className="mobile-playlist-list">
            {playlists.map((playlist) => <button key={playlist.id} className="mobile-library-item" onClick={() => { navigateTo("playlist", "", playlist); setMobileLibraryOpen(false); }}>
              <span className="playlist-dot">{playlist.cover ? <img src={playlist.cover} alt="" /> : <Icon name="music" size={16} />}</span><span><strong>{playlist.name}</strong><small>{playlist.tracks.length} músicas</small></span>
            </button>)}
          </div>
        </section>
      </div>}

      <main className="main-panel">
        <header className="topbar">
          <div className="history-buttons">
            <button aria-label="Voltar" disabled={navigation.index === 0} onClick={() => navigateHistory(-1)}>‹</button>
            <button aria-label="Avançar" disabled={navigation.index === navigation.entries.length - 1} onClick={() => navigateHistory(1)}>›</button>
          </div>
          <form className="search-box" onSubmit={submitSearch}>
            <Icon name="search" size={19} />
            <input id="search-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Músicas, cantores, álbuns, contas…" aria-label="Buscar músicas, cantores, álbuns, contas ou playlists" />
            {query && <button className="clear-search" type="button" aria-label="Limpar busca" onClick={() => navigateTo("search", "", null, searchCategory)}>×</button>}
          </form>
          <button className="profile-chip" onClick={() => setProfileOpen(true)} aria-label="Abrir perfil e segurança"><Avatar src={user.avatar} name={user.displayName} className="profile-avatar" /><span className="profile-nickname">@{user.nickname}</span></button>
        </header>

        <div className="content-scroll">
          {error && <div className="error-banner" role="alert">{error}<button aria-label="Fechar mensagem" onClick={() => setError("")}><Icon name="close" size={17} /></button></div>}
          {activeView === "search" && <>
            <div className="search-page-heading"><span className="eyebrow">DESCUBRA NO RITMLY</span><h1>Pesquisar</h1></div>
            <div className="search-tabs" role="tablist" aria-label="Categorias de pesquisa">
              {searchCategories.map(([category, label]) => <button key={category} role="tab" aria-selected={searchCategory === category} className={searchCategory === category ? "selected" : ""} onClick={() => navigateTo("search", search, null, category)}>{label}</button>)}
            </div>
            {!search && <div className="empty-state"><span className="empty-icon"><Icon name="search" /></span><strong>Busque seu próximo som</strong><p>Encontre músicas, cantores, álbuns, contas e playlists.</p></div>}
            {search && searchLoading && !["all", "tracks"].includes(searchCategory) && <div className="empty-state">Pesquisando…</div>}
          </>}
          {!search && activeView === "home" && (
            <section className="hero">
              <div className="hero-copy"><span className="eyebrow">SEU SOM, DO SEU JEITO</span><h1>Encontre a trilha<br />do seu momento.</h1><p>Explore novos sons e crie playlists com a sua cara.</p><button className="hero-button" onClick={() => document.getElementById("track-list")?.scrollIntoView({ behavior: "smooth" })}><Icon name="play" size={17} /> Explorar músicas</button></div>
            </section>
          )}

          {activeView === "account" && selectedAccount && <section className="public-account">
            <div className="public-account-heading"><Avatar src={selectedAccount.avatar} name={selectedAccount.displayName} className="public-account-avatar" /><div><span className="eyebrow">CONTA PÚBLICA</span><h1>{selectedAccount.displayName}</h1><p>@{selectedAccount.nickname}</p></div></div>
            <div className="section-heading"><div><span className="eyebrow">COLEÇÃO PÚBLICA</span><h2>Playlists de @{selectedAccount.nickname}</h2></div></div>
            <DiscoveryResults results={{ playlists: selectedAccount.playlists }} category="playlists" onPlaylist={openPlaylist} />
          </section>}

          {activeView === "search" && search && !searchLoading && searchResults &&
            <DiscoveryResults results={searchResults} category={searchCategory} onArtist={(artist) => navigateTo("search", artist.name, null, "tracks")} onAlbum={(album) => navigateTo("search", album.name, null, "tracks")} onAccount={openAccount} onPlaylist={openPlaylist} />}

          {(activeView !== "search" || (Boolean(search) && (searchCategory === "all" || searchCategory === "tracks"))) && activeView !== "account" && <section className="music-section" id="track-list">
            <div className="section-heading">
              <div><span className="eyebrow">{inPlaylist ? "SUA COLEÇÃO" : activeView === "favorites" ? "SUA COLEÇÃO" : "FEITO PARA VOCÊ"}</span><h2>{title}</h2></div>
              {inPlaylist && <div className="playlist-actions">{canEditPlaylist ? <><button className="outline-button" onClick={() => renamePlaylist(selectedPlaylist)}>Editar</button><button className="outline-button" onClick={() => deletePlaylist(selectedPlaylist)}><Icon name="trash" size={16} /> Excluir</button></> : <span className="public-playlist-owner">Por @{selectedPlaylist.owner.nickname}</span>}</div>}
            </div>

            {activeView === "playlist" && selectedPlaylist.cover && <img className="playlist-view-cover" src={selectedPlaylist.cover} alt={`Capa da playlist ${selectedPlaylist.name}`} />}
            {(activeView === "search" ? searchLoading : loading) ? <div className="empty-state">{activeView === "search" ? "Pesquisando…" : "Carregando seu som…"}</div> : visibleTracks.length === 0 ? (
              activeView === "search" && searchCategory === "all" && hasOtherSearchResults ? null : <div className="empty-state"><span className="empty-icon"><Icon name={activeView === "favorites" ? "heart" : activeView === "search" ? "search" : "music"} size={24} /></span><strong>{activeView === "favorites" ? "Suas favoritas aparecem aqui" : inPlaylist ? "Playlist ainda vazia" : activeView === "search" && searchCategory === "all" ? "Nenhum resultado encontrado" : "Nenhuma música encontrada"}</strong><p>{activeView === "favorites" ? "Toque no coração de uma música para salvá-la." : inPlaylist ? "Adicione músicas usando o menu de cada faixa." : "Tente buscar por outro título ou artista."}</p></div>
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
                      <div className="row-actions"><span>{formatTime(track.duration)}</span><button aria-label={`Adicionar ${track.title} a uma playlist`} title="Adicionar à playlist" onClick={() => addToPlaylist(track)}><Icon name="plus" size={18} /></button>{canEditPlaylist && <button aria-label={`Remover ${track.title} da playlist`} title="Remover da playlist" onClick={() => removeFromPlaylist(track)}><Icon name="close" size={17} /></button>}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>}

          {activeView === "home" && !search && <section className="tip-card"><div className="tip-icon"><Icon name="heart" size={19} /></div><div><strong>Salve o que você ama</strong><p>Curta uma música para encontrá-la rapidinho na sua biblioteca.</p></div><button onClick={() => navigateTo("favorites")}>Ver favoritas <span>→</span></button></section>}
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
          resetAccountState();
          setUser(null);
        } catch (cause) {
          setError(cause.message);
        }
      }} onDeleted={() => {
        setProfileOpen(false);
        audioRef.current?.pause();
        resetAccountState();
        setUser(null);
      }} />}
      {playlistEditor && <PlaylistEditor playlist={playlistEditor.playlist} onClose={() => setPlaylistEditor(null)} onSave={savePlaylist} />}
    </div>
  );
}

export default App;
