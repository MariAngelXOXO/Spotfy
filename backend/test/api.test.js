const assert = require("node:assert/strict");
const test = require("node:test");
const { createApp } = require("../src/server");
const { createStore } = require("../src/store");

test("limits public key retrieval to local development databases", () => {
  const previousAllow = process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL;
  const previousEnvironment = process.env.NODE_ENV;
  process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL = "true";
  try {
    process.env.NODE_ENV = "development";
    assert.throws(
      () => createStore({ host: "db.example.com" }),
      /só pode ser usada em desenvolvimento com MySQL local/
    );
    process.env.NODE_ENV = "production";
    assert.throws(
      () => createStore({ host: "localhost" }),
      /só pode ser usada em desenvolvimento com MySQL local/
    );
  } finally {
    if (previousAllow === undefined) delete process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL;
    else process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL = previousAllow;
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }
});

function createMemoryStore() {
  const tracks = [
    { id: "track-1", title: "Maré Mansa", artist: "Caio Nobre", album: "Coleção MPB", genre: "MPB", duration: 210, artwork: "", audioUrl: "" },
    { id: "track-2", title: "Vento Norte", artist: "Maré Alta", album: "Coleção Rock", genre: "Rock", duration: 240, artwork: "", audioUrl: "" }
  ];
  const users = new Map();
  const sessions = new Map();
  const playlists = new Map();
  const favorites = new Map();
  let nextUserId = 1;

  function safeUser(user) {
    if (!user) return null;
    const { passwordHash, ...safe } = user;
    return safe;
  }

  function getPlaylist(id) {
    const playlist = playlists.get(id);
    if (!playlist) return null;
    const owner = users.get(playlist.userId);
    return {
      id: playlist.id,
      ownerId: playlist.userId,
      owner: { id: owner.id, nickname: owner.nickname, displayName: owner.displayName },
      name: playlist.name,
      cover: playlist.cover,
      tracks: playlist.trackIds.map((trackId) => tracks.find((track) => track.id === trackId)).filter(Boolean)
    };
  }

  function getOwnedPlaylist(userId, id) {
    const playlist = getPlaylist(id);
    return playlist && playlist.ownerId === Number(userId) ? playlist : null;
  }

  return {
    async createUser({ displayName, nickname, email, passwordHash }) {
      if ([...users.values()].some((user) => user.email === email)) {
        throw Object.assign(new Error("Já existe uma conta com este e-mail."), { status: 409 });
      }
      if ([...users.values()].some((user) => user.nickname === nickname)) {
        throw Object.assign(new Error("Já existe uma conta com este apelido."), { status: 409 });
      }
      const user = { id: nextUserId++, displayName, nickname, email, avatar: null, passwordHash };
      users.set(user.id, user);
      return safeUser(user);
    },
    async getUserByEmail(email) {
      return [...users.values()].find((user) => user.email.toLowerCase() === email.toLowerCase()) || null;
    },
    async getUserById(id) {
      return safeUser(users.get(Number(id)));
    },
    async updateUser(id, profile) {
      const user = users.get(Number(id));
      if (!user) return null;
      if ([...users.values()].some((other) => other.id !== user.id && (other.email === profile.email || other.nickname === profile.nickname))) {
        throw Object.assign(new Error("Este e-mail ou apelido já está sendo usado por outra conta."), { status: 409 });
      }
      Object.assign(user, profile);
      return safeUser(user);
    },
    async updatePassword(id, passwordHash) {
      const user = users.get(Number(id));
      if (!user) return false;
      user.passwordHash = passwordHash;
      return true;
    },
    async deleteUser(id) {
      users.delete(Number(id));
      for (const [hash, session] of sessions) if (session.userId === Number(id)) sessions.delete(hash);
      favorites.delete(Number(id));
      for (const [playlistId, playlist] of playlists) if (playlist.userId === Number(id)) playlists.delete(playlistId);
      return true;
    },
    async createSession(hash, userId, expiresAt) {
      sessions.set(hash, { userId: Number(userId), expiresAt });
    },
    async getSession(hash) {
      const session = sessions.get(hash);
      return session && session.expiresAt > Date.now() ? safeUser(users.get(session.userId)) : null;
    },
    async deleteSession(hash) {
      sessions.delete(hash);
    },
    async getTracks(search = "") {
      const query = search.toLocaleLowerCase("pt-BR");
      return tracks.filter((track) => Object.values(track).some((value) => String(value).toLocaleLowerCase("pt-BR").includes(query)));
    },
    async search(searchTerm) {
      const query = searchTerm.replace(/^@/, "").toLocaleLowerCase("pt-BR");
      const matches = (value) => String(value || "").toLocaleLowerCase("pt-BR").includes(query);
      const artistMap = new Map();
      const albumMap = new Map();
      for (const track of tracks) {
        if (matches(track.artist)) artistMap.set(track.artist, { name: track.artist, artwork: track.artwork, trackCount: (artistMap.get(track.artist)?.trackCount || 0) + 1 });
        if (matches(track.album)) {
          const key = `${track.album}:${track.artist}`;
          albumMap.set(key, { name: track.album, artist: track.artist, artwork: track.artwork, trackCount: (albumMap.get(key)?.trackCount || 0) + 1 });
        }
      }
      return {
        tracks: tracks.filter((track) => matches(track.title) || matches(track.artist) || matches(track.album)),
        artists: [...artistMap.values()],
        albums: [...albumMap.values()],
        accounts: [...users.values()].filter((user) => matches(user.nickname) || matches(user.displayName))
          .map(({ id, nickname, displayName, avatar }) => ({ id, nickname, displayName, avatar })),
        playlists: [...playlists.values()].filter((playlist) => matches(playlist.name) || matches(users.get(playlist.userId)?.nickname))
          .map((playlist) => {
            const owner = users.get(playlist.userId);
            return { id: playlist.id, name: playlist.name, cover: playlist.cover, trackCount: playlist.trackIds.length, owner: { id: owner.id, nickname: owner.nickname, displayName: owner.displayName } };
          })
      };
    },
    async getPublicAccount(id) {
      const user = safeUser(users.get(Number(id)));
      if (!user) return null;
      const { email, ...profile } = user;
      return { ...profile, playlists: await this.getPlaylists(id) };
    },
    async getFavorites(userId) {
      return [...(favorites.get(Number(userId)) || [])].map((id) => tracks.find((track) => track.id === id)).filter(Boolean);
    },
    async addFavorite(userId, trackId) {
      if (!tracks.some((track) => track.id === trackId)) return false;
      const userFavorites = favorites.get(Number(userId)) || new Set();
      userFavorites.add(trackId);
      favorites.set(Number(userId), userFavorites);
      return true;
    },
    async removeFavorite(userId, trackId) {
      favorites.get(Number(userId))?.delete(trackId);
    },
    async getPlaylists(userId) {
      return [...playlists.values()].filter((playlist) => playlist.userId === Number(userId))
        .map((playlist) => getPlaylist(playlist.id));
    },
    async getPlaylist(id) {
      return getPlaylist(id);
    },
    async createPlaylist(userId, id, name, cover) {
      playlists.set(id, { id, userId: Number(userId), name, cover, trackIds: [] });
      return getPlaylist(id);
    },
    async updatePlaylist(userId, id, name, cover) {
      const playlist = playlists.get(id);
      if (!playlist || playlist.userId !== Number(userId)) return null;
      playlist.name = name;
      if (cover !== undefined) playlist.cover = cover;
      return getPlaylist(id);
    },
    async deletePlaylist(userId, id) {
      const playlist = playlists.get(id);
      return Boolean(playlist && playlist.userId === Number(userId) && playlists.delete(id));
    },
    async addTrackToPlaylist(userId, playlistId, trackId) {
      const playlist = playlists.get(playlistId);
      if (!playlist || playlist.userId !== Number(userId)) return { error: "playlist" };
      if (!tracks.some((track) => track.id === trackId)) return { error: "track" };
      if (!playlist.trackIds.includes(trackId)) playlist.trackIds.push(trackId);
      return { playlist: getPlaylist(playlistId) };
    },
    async removeTrackFromPlaylist(userId, playlistId, trackId) {
      const playlist = playlists.get(playlistId);
      if (!playlist || playlist.userId !== Number(userId)) return false;
      playlist.trackIds = playlist.trackIds.filter((id) => id !== trackId);
      return true;
    }
  };
}

test("Express API protects user data and scopes playlists and favorites by account", async (t) => {
  const server = createApp(createMemoryStore()).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = (url, options) => fetch(`${baseUrl}${url}`, {
    ...options,
    headers: { ...(options?.body ? { "Content-Type": "application/json" } : {}), ...options?.headers }
  });
  const json = (body) => JSON.stringify(body);

  assert.equal((await request("/api/tracks")).status, 401);
  assert.equal((await request("/api/auth/register", {
    method: "POST",
    body: json({ displayName: " ", email: "bad-email", password: "short" })
  })).status, 400);
  assert.equal((await request("/api/auth/register", {
    method: "POST",
    body: json({ displayName: "Marina", nickname: "x", email: "marina@example.com", password: "senha-segura-123" })
  })).status, 400);

  const registration = await request("/api/auth/register", {
    method: "POST",
    body: json({ displayName: "Marina", nickname: "marina", email: "marina@example.com", password: "senha-segura-123" })
  });
  assert.equal(registration.status, 201);
  const sessionCookie = registration.headers.get("set-cookie").split(";")[0];
  assert.equal((await registration.json()).email, "marina@example.com");
  const authenticated = (url, options = {}) => request(url, {
    ...options,
    headers: { ...options.headers, Cookie: sessionCookie }
  });

  const search = await authenticated("/api/tracks?search=mar%C3%A9");
  assert.equal(search.status, 200);
  assert.deepEqual((await search.json()).map((track) => track.title), ["Maré Mansa", "Vento Norte"]);
  const discovery = await authenticated("/api/search?q=mar%C3%A9").then((response) => response.json());
  assert.deepEqual(discovery.artists.map((artist) => artist.name), ["Maré Alta"]);
  assert.deepEqual(discovery.tracks.map((track) => track.title), ["Maré Mansa", "Vento Norte"]);
  assert.equal((await authenticated("/api/search?q=Cole%C3%A7%C3%A3o").then((response) => response.json())).albums.length, 2);
  const repeatedSearch = await authenticated("/api/tracks?search=mar&search=rock");
  assert.equal(repeatedSearch.status, 400);

  const duplicate = await request("/api/auth/register", {
    method: "POST",
    body: json({ displayName: "Outra", nickname: "outra", email: "MARINA@example.com", password: "senha-segura-123" })
  });
  assert.equal(duplicate.status, 409);
  const duplicateNickname = await request("/api/auth/register", {
    method: "POST",
    body: json({ displayName: "Outra pessoa", nickname: "MARINA", email: "outra@example.com", password: "senha-segura-123" })
  });
  assert.equal(duplicateNickname.status, 409);

  const image = `data:image/webp;base64,${Buffer.from("RIFF0000WEBP").toString("base64")}`;
  const largeImageBytes = Buffer.alloc(32 * 1024);
  largeImageBytes.write("RIFF", 0);
  largeImageBytes.write("WEBP", 8);
  const largeImage = `data:image/webp;base64,${largeImageBytes.toString("base64")}`;
  assert.equal((await authenticated("/api/me", {
    method: "PATCH",
    body: json({ displayName: "Marina", nickname: "marina", email: "marina@example.com", avatar: largeImage })
  })).status, 200);
  const created = await authenticated("/api/playlists", { method: "POST", body: json({ name: "Favoritas", cover: image }) });
  assert.equal(created.status, 201);
  const playlist = await created.json();
  assert.equal(playlist.cover, image);
  assert.equal((await authenticated(`/api/playlists/${playlist.id}/tracks/track-1`, { method: "POST" })).status, 200);
  assert.equal((await authenticated("/api/favorites/track-1", { method: "POST" })).status, 200);

  const updatedProfile = await authenticated("/api/me", {
    method: "PATCH",
    body: json({ displayName: "Marina Silva", nickname: "marina_silva", email: "marina@example.com", avatar: image })
  });
  const profile = await updatedProfile.json();
  assert.equal(profile.displayName, "Marina Silva");
  assert.equal(profile.nickname, "marina_silva");
  assert.equal(profile.avatar, image);
  assert.equal((await authenticated("/api/search?q=marina_silva").then((response) => response.json())).accounts[0].email, undefined);
  assert.equal((await authenticated("/api/search?q=%40marina_silva").then((response) => response.json())).accounts[0].nickname, "marina_silva");
  assert.equal((await authenticated("/api/search?q=favoritas").then((response) => response.json())).playlists[0].id, playlist.id);
  const publicAccount = await authenticated(`/api/accounts/${profile.id}`).then((response) => response.json());
  assert.equal(publicAccount.playlists[0].cover, image);
  assert.equal(publicAccount.email, undefined);
  const renamed = await authenticated(`/api/playlists/${playlist.id}`, {
    method: "PATCH",
    body: json({ name: "Noite", cover: null })
  });
  assert.equal((await renamed.json()).name, "Noite");
  assert.equal((await authenticated("/api/me", { method: "PATCH", body: json({ displayName: "Marina", nickname: "marina_silva", email: "marina@example.com", avatar: "data:image/webp;base64,invalid" }) })).status, 400);

  const secondRegistration = await request("/api/auth/register", {
    method: "POST",
    body: json({ displayName: "Outra pessoa", nickname: "outra", email: "outra@example.com", password: "senha-segura-123" })
  });
  const secondCookie = secondRegistration.headers.get("set-cookie").split(";")[0];
  const secondUserRequest = (url, options = {}) => request(url, {
    ...options,
    headers: { ...options.headers, Cookie: secondCookie }
  });
  assert.equal((await secondUserRequest(`/api/playlists/${playlist.id}`)).status, 200);
  assert.equal((await secondUserRequest(`/api/playlists/${playlist.id}`, { method: "PATCH", body: json({ name: "Não permitido" }) })).status, 404);
  assert.deepEqual(await (await secondUserRequest("/api/playlists")).json(), []);
  assert.deepEqual(await (await secondUserRequest("/api/favorites")).json(), []);
  assert.equal((await secondUserRequest(`/api/playlists/${playlist.id}`, { method: "DELETE" })).status, 404);

  assert.equal((await authenticated("/api/me/password", {
    method: "PUT",
    body: json({ currentPassword: "senha-segura-123", newPassword: "nova-senha-segura-456" })
  })).status, 200);
  assert.equal((await request("/api/auth/login", {
    method: "POST",
    body: json({ email: "marina@example.com", password: "senha-incorreta" })
  })).status, 401);
  assert.equal((await request("/api/auth/login", {
    method: "POST",
    body: json({ email: "marina@example.com", password: "x".repeat(129) })
  })).status, 401);
  assert.equal((await authenticated("/api/auth/logout", { method: "POST" })).status, 200);
  assert.equal((await request("/api/me")).status, 401);

  const validLogin = await request("/api/auth/login", {
    method: "POST",
    body: json({ email: "marina@example.com", password: "nova-senha-segura-456" })
  });
  assert.equal(validLogin.status, 200);
  assert.equal((await request("/api/me", {
    method: "DELETE",
    headers: { Cookie: validLogin.headers.get("set-cookie").split(";")[0] }
  })).status, 200);
});
