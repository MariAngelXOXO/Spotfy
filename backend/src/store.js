const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");

const demoAudio = [
  "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
  "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3",
  "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3"
];

const seedTracks = [
  ["Luzes da Cidade", "Aurora Azul", "Pop", "linear-gradient(135deg,#7c3aed,#ec4899)"],
  ["Maré Mansa", "Caio Nobre", "MPB", "linear-gradient(135deg,#0f766e,#38bdf8)"],
  ["Noite Sem Fim", "Luna Reis", "Indie", "linear-gradient(135deg,#312e81,#a78bfa)"],
  ["Ritmo Solar", "Banda Horizonte", "Pop", "linear-gradient(135deg,#ea580c,#facc15)"],
  ["Depois da Chuva", "Nina Campos", "MPB", "linear-gradient(135deg,#0369a1,#34d399)"],
  ["Quase Verão", "Vitor Sol", "Indie", "linear-gradient(135deg,#be185d,#fb7185)"],
  ["Vento Norte", "Maré Alta", "Rock", "linear-gradient(135deg,#334155,#38bdf8)"],
  ["Perto do Mar", "Joana Luz", "MPB", "linear-gradient(135deg,#0891b2,#67e8f9)"],
  ["Passos Leves", "Coletivo Violeta", "Eletrônica", "linear-gradient(135deg,#6d28d9,#22d3ee)"],
  ["Outra Manhã", "Davi Monte", "Pop", "linear-gradient(135deg,#15803d,#bef264)"],
  ["Frequência", "Satélite 21", "Eletrônica", "linear-gradient(135deg,#1d4ed8,#c084fc)"],
  ["Casa Aberta", "Bia Flores", "MPB", "linear-gradient(135deg,#c2410c,#fda4af)"]
].map(([title, artist, genre, artwork], index) => ({
  id: `track-${index + 1}`,
  title,
  artist,
  album: `Coleção ${genre}`,
  genre,
  duration: 210 + ((index * 37) % 110),
  artwork,
  audioUrl: demoAudio[index % demoAudio.length]
}));

function createStore(config = {}) {
  const database = config.database || process.env.DB_NAME || "spotfy";
  if (!/^[a-zA-Z0-9_]{1,64}$/.test(database)) {
    throw new Error("DB_NAME deve ter até 64 caracteres e conter apenas letras, números e sublinhados.");
  }

  const connectionOptions = {
    host: config.host || process.env.DB_HOST || "127.0.0.1",
    port: Number(config.port || process.env.DB_PORT || 3306),
    user: config.user || process.env.DB_USER || "spotfy_app",
    password: config.password ?? process.env.DB_PASSWORD ?? "",
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: "utf8mb4"
  };
  const pool = mysql.createPool({ ...connectionOptions, database });

  async function getPlaylist(userId, playlistId) {
    const [rows] = await pool.execute(
      "SELECT id, name, created_at AS createdAt FROM playlists WHERE id = ? AND user_id = ?",
      [playlistId, userId]
    );
    if (!rows.length) return null;
    const [tracks] = await pool.execute(`
      SELECT t.id, t.title, t.artist, t.album, t.genre, t.duration, t.artwork, t.audio_url AS audioUrl
      FROM playlist_tracks pt JOIN tracks t ON t.id = pt.track_id
      WHERE pt.playlist_id = ? ORDER BY pt.position, t.title
    `, [playlistId]);
    return { ...rows[0], tracks };
  }

  const store = {
    async initialize() {
      const schemaPath = path.join(__dirname, "..", "database", "schema.sql");
      const schema = fs.readFileSync(schemaPath, "utf8");
      for (const statement of schema.split(";").map((part) => part.trim()).filter(Boolean)) {
        await pool.query(statement);
      }

      for (const [index, track] of seedTracks.entries()) {
        await pool.execute(`
          INSERT IGNORE INTO tracks (id, title, artist, album, genre, duration, artwork, audio_url)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          `track-${index + 1}`, track[0], track[1], `Coleção ${track[2]}`, track[2],
          210 + ((index * 37) % 110), track[3], demoAudio[index % demoAudio.length]
        ]);
      }
    },
    async createUser({ displayName, email, passwordHash }) {
      try {
        const [result] = await pool.execute(
          "INSERT INTO users (display_name, email, password_hash) VALUES (?, ?, ?)",
          [displayName, email, passwordHash]
        );
        return this.getUserById(result.insertId);
      } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
          const conflict = new Error("Já existe uma conta com este e-mail.");
          conflict.status = 409;
          throw conflict;
        }
        throw error;
      }
    },
    async getUserByEmail(email) {
      const [rows] = await pool.execute(`
        SELECT id, display_name AS displayName, email, password_hash AS passwordHash
        FROM users WHERE email = ?
      `, [email]);
      return rows[0] || null;
    },
    async getUserById(id) {
      const [rows] = await pool.execute(`
        SELECT id, display_name AS displayName, email, created_at AS createdAt
        FROM users WHERE id = ?
      `, [id]);
      return rows[0] || null;
    },
    async updateUser(id, { displayName, email }) {
      try {
        await pool.execute("UPDATE users SET display_name = ?, email = ? WHERE id = ?", [displayName, email, id]);
        return this.getUserById(id);
      } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
          const conflict = new Error("Este e-mail já está sendo usado por outra conta.");
          conflict.status = 409;
          throw conflict;
        }
        throw error;
      }
    },
    async updatePassword(id, passwordHash) {
      const [result] = await pool.execute("UPDATE users SET password_hash = ? WHERE id = ?", [passwordHash, id]);
      return result.affectedRows > 0;
    },
    async deleteUser(id) {
      const [result] = await pool.execute("DELETE FROM users WHERE id = ?", [id]);
      return result.affectedRows > 0;
    },
    async createSession(tokenHash, userId, expiresAt) {
      await pool.execute("DELETE FROM sessions WHERE expires_at <= ?", [Date.now()]);
      await pool.execute(
        "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
        [tokenHash, userId, expiresAt]
      );
    },
    async getSession(tokenHash) {
      const [rows] = await pool.execute(`
        SELECT u.id, u.display_name AS displayName, u.email, u.created_at AS createdAt
        FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?
      `, [tokenHash, Date.now()]);
      return rows[0] || null;
    },
    async deleteSession(tokenHash) {
      await pool.execute("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
    },
    async getTracks(search = "") {
      const query = search.trim().slice(0, 100);
      const [rows] = query
        ? await pool.execute(`
            SELECT id, title, artist, album, genre, duration, artwork, audio_url AS audioUrl FROM tracks
            WHERE title LIKE ? OR artist LIKE ? OR album LIKE ? OR genre LIKE ? ORDER BY title
          `, [`%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`])
        : await pool.execute(`
            SELECT id, title, artist, album, genre, duration, artwork, audio_url AS audioUrl
            FROM tracks ORDER BY title
          `);
      return rows;
    },
    async getFavorites(userId) {
      const [rows] = await pool.execute(`
        SELECT t.id, t.title, t.artist, t.album, t.genre, t.duration, t.artwork, t.audio_url AS audioUrl
        FROM favorites f JOIN tracks t ON t.id = f.track_id
        WHERE f.user_id = ? ORDER BY f.created_at DESC, t.title
      `, [userId]);
      return rows;
    },
    async addFavorite(userId, trackId) {
      const [result] = await pool.execute(
        "INSERT IGNORE INTO favorites (user_id, track_id) SELECT ?, id FROM tracks WHERE id = ?",
        [userId, trackId]
      );
      if (result.affectedRows) return true;
      const [rows] = await pool.execute("SELECT id FROM tracks WHERE id = ?", [trackId]);
      return rows.length > 0;
    },
    async removeFavorite(userId, trackId) {
      await pool.execute("DELETE FROM favorites WHERE user_id = ? AND track_id = ?", [userId, trackId]);
    },
    async getPlaylists(userId) {
      const [rows] = await pool.execute(
        "SELECT id, name, created_at AS createdAt FROM playlists WHERE user_id = ? ORDER BY created_at DESC",
        [userId]
      );
      return Promise.all(rows.map((playlist) => getPlaylist(userId, playlist.id)));
    },
    async createPlaylist(userId, id, name) {
      await pool.execute("INSERT INTO playlists (id, user_id, name) VALUES (?, ?, ?)", [id, userId, name]);
      return getPlaylist(userId, id);
    },
    async updatePlaylist(userId, playlistId, name) {
      await pool.execute("UPDATE playlists SET name = ? WHERE id = ? AND user_id = ?", [name, playlistId, userId]);
      return getPlaylist(userId, playlistId);
    },
    async deletePlaylist(userId, playlistId) {
      const [result] = await pool.execute("DELETE FROM playlists WHERE id = ? AND user_id = ?", [playlistId, userId]);
      return result.affectedRows > 0;
    },
    async addTrackToPlaylist(userId, playlistId, trackId) {
      const playlist = await getPlaylist(userId, playlistId);
      if (!playlist) return { error: "playlist" };
      const [tracks] = await pool.execute("SELECT id FROM tracks WHERE id = ?", [trackId]);
      if (!tracks.length) return { error: "track" };
      await pool.execute(`
        INSERT IGNORE INTO playlist_tracks (playlist_id, track_id, position)
        SELECT ?, ?, COALESCE(MAX(position), 0) + 1 FROM playlist_tracks WHERE playlist_id = ?
      `, [playlistId, trackId, playlistId]);
      return { playlist: await getPlaylist(userId, playlistId) };
    },
    async removeTrackFromPlaylist(userId, playlistId, trackId) {
      const [result] = await pool.execute("SELECT id FROM playlists WHERE id = ? AND user_id = ?", [playlistId, userId]);
      if (!result.length) return false;
      await pool.execute("DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?", [playlistId, trackId]);
      return true;
    },
    async close() {
      await pool.end();
    }
  };

  return store;
}

module.exports = { createStore };
