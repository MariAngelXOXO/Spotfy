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

  const host = config.host || process.env.DB_HOST || "127.0.0.1";
  const allowPublicKeyRetrieval = process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === "true";
  if (allowPublicKeyRetrieval &&
      (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1"].includes(host.toLowerCase()))) {
    throw new Error("DB_ALLOW_PUBLIC_KEY_RETRIEVAL só pode ser usada em desenvolvimento com MySQL local.");
  }

  const connectionOptions = {
    host,
    port: Number(config.port || process.env.DB_PORT || 3306),
    user: config.user || process.env.DB_USER || "spotfy_app",
    password: config.password ?? process.env.DB_PASSWORD ?? "",
    allowPublicKeyRetrieval,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: "utf8mb4"
  };
  const pool = mysql.createPool({ ...connectionOptions, database });

  function imageDataUri(image) {
    return image ? `data:image/webp;base64,${Buffer.from(image).toString("base64")}` : null;
  }

  function imageBuffer(image) {
    return image ? Buffer.from(image.slice("data:image/webp;base64,".length), "base64") : null;
  }

  function publicUser(row) {
    if (!row) return null;
    const { avatarData, ...user } = row;
    return { ...user, avatar: imageDataUri(avatarData) };
  }

  async function getPlaylist(playlistId) {
    const [rows] = await pool.execute(`
      SELECT p.id, p.user_id AS ownerId, p.name, p.cover_data AS coverData,
        p.created_at AS createdAt, u.nickname AS ownerNickname,
        u.display_name AS ownerDisplayName
      FROM playlists p JOIN users u ON u.id = p.user_id
      WHERE p.id = ?
    `, [playlistId]);
    if (!rows.length) return null;
    const [tracks] = await pool.execute(`
      SELECT t.id, t.title, t.artist, t.album, t.genre, t.duration, t.artwork, t.audio_url AS audioUrl
      FROM playlist_tracks pt JOIN tracks t ON t.id = pt.track_id
      WHERE pt.playlist_id = ? ORDER BY pt.position, t.title
    `, [playlistId]);
    const { coverData, ownerNickname, ownerDisplayName, ...playlist } = rows[0];
    return {
      ...playlist,
      cover: imageDataUri(coverData),
      owner: { id: playlist.ownerId, nickname: ownerNickname, displayName: ownerDisplayName },
      tracks
    };
  }

  async function getOwnedPlaylist(userId, playlistId) {
    const playlist = await getPlaylist(playlistId);
    return playlist && String(playlist.ownerId) === String(userId) ? playlist : null;
  }

  async function ensureColumn(table, column, definition) {
    const [rows] = await pool.execute(`
      SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
    `, [database, table, column]);
    if (!rows.length) {
      await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
  }

  async function ensureNicknameMigration() {
    await ensureColumn("users", "nickname", "VARCHAR(32) NULL");
    await ensureColumn("users", "avatar_data", "MEDIUMBLOB NULL");
    await ensureColumn("playlists", "cover_data", "MEDIUMBLOB NULL");
    await pool.query("UPDATE users SET nickname = CONCAT('ritmly', id) WHERE nickname IS NULL OR TRIM(nickname) = ''");
    const [indexes] = await pool.execute(`
      SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND INDEX_NAME = 'users_nickname_unique'
    `, [database]);
    if (!indexes.length) {
      await pool.query("CREATE UNIQUE INDEX users_nickname_unique ON users (nickname)");
    }
    const [nicknameColumns] = await pool.execute(`
      SELECT IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'nickname'
    `, [database]);
    if (nicknameColumns[0]?.IS_NULLABLE === "YES") {
      await pool.query("ALTER TABLE users MODIFY nickname VARCHAR(32) NOT NULL");
    }
  }

  const store = {
    async initialize() {
      const schemaPath = path.join(__dirname, "..", "database", "schema.sql");
      const schema = fs.readFileSync(schemaPath, "utf8");
      for (const statement of schema.split(";").map((part) => part.trim()).filter(Boolean)) {
        await pool.query(statement);
      }
      await ensureNicknameMigration();

      for (const track of seedTracks) {
        await pool.execute(`
          INSERT IGNORE INTO tracks (id, title, artist, album, genre, duration, artwork, audio_url)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          track.id, track.title, track.artist, track.album, track.genre,
          track.duration, track.artwork, track.audioUrl
        ]);
      }
    },
    async createUser({ displayName, nickname, email, passwordHash }) {
      try {
        const [result] = await pool.execute(
          "INSERT INTO users (display_name, nickname, email, password_hash) VALUES (?, ?, ?, ?)",
          [displayName, nickname, email, passwordHash]
        );
        return this.getUserById(result.insertId);
      } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
          const field = error.message?.includes("users_nickname_unique") ? "apelido" : "e-mail";
          const conflict = new Error(`Já existe uma conta com este ${field}.`);
          conflict.status = 409;
          throw conflict;
        }
        throw error;
      }
    },
    async getUserByEmail(email) {
      const [rows] = await pool.execute(`
        SELECT id, nickname, display_name AS displayName, email,
          password_hash AS passwordHash, avatar_data AS avatarData
        FROM users WHERE email = ?
      `, [email]);
      return publicUser(rows[0]);
    },
    async getUserById(id) {
      const [rows] = await pool.execute(`
        SELECT id, nickname, display_name AS displayName, email,
          avatar_data AS avatarData, created_at AS createdAt
        FROM users WHERE id = ?
      `, [id]);
      return publicUser(rows[0]);
    },
    async updateUser(id, { displayName, nickname, email, avatar }) {
      try {
        const values = [displayName, nickname, email];
        let query = "UPDATE users SET display_name = ?, nickname = ?, email = ?";
        if (avatar !== undefined) {
          query += ", avatar_data = ?";
          values.push(imageBuffer(avatar));
        }
        query += " WHERE id = ?";
        values.push(id);
        await pool.execute(query, values);
        return this.getUserById(id);
      } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
          const field = error.message?.includes("users_nickname_unique") ? "apelido" : "e-mail";
          const conflict = new Error(`Este ${field} já está sendo usado por outra conta.`);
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
        SELECT u.id, u.nickname, u.display_name AS displayName, u.email,
          u.created_at AS createdAt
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
    async search(query) {
      const term = `%${query.trim().replace(/^@/, "").slice(0, 100)}%`;
      const [tracks, artists, albums, accounts, playlists] = await Promise.all([
        pool.execute(`
          SELECT id, title, artist, album, genre, duration, artwork, audio_url AS audioUrl
          FROM tracks
          WHERE title LIKE ? OR artist LIKE ? OR album LIKE ?
          ORDER BY title LIMIT 12
        `, [term, term, term]),
        pool.execute(`
          SELECT artist AS name, MIN(artwork) AS artwork, COUNT(*) AS trackCount
          FROM tracks WHERE artist LIKE ? GROUP BY artist ORDER BY artist LIMIT 12
        `, [term]),
        pool.execute(`
          SELECT album AS name, artist, MIN(artwork) AS artwork, COUNT(*) AS trackCount
          FROM tracks WHERE album LIKE ? GROUP BY album, artist ORDER BY album LIMIT 12
        `, [term]),
        pool.execute(`
          SELECT id, nickname, display_name AS displayName, avatar_data AS avatarData
          FROM users WHERE nickname LIKE ? OR display_name LIKE ?
          ORDER BY nickname LIMIT 12
        `, [term, term]),
        pool.execute(`
          SELECT p.id, p.name, p.cover_data AS coverData, p.user_id AS ownerId,
            u.nickname AS ownerNickname, u.display_name AS ownerDisplayName,
            (SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id) AS trackCount
          FROM playlists p JOIN users u ON u.id = p.user_id
          WHERE p.name LIKE ? OR u.nickname LIKE ? OR u.display_name LIKE ?
          ORDER BY p.created_at DESC LIMIT 12
        `, [term, term, term])
      ]);
      return {
        tracks: tracks[0],
        artists: artists[0].map((artist) => ({ ...artist, trackCount: Number(artist.trackCount) })),
        albums: albums[0].map((album) => ({ ...album, trackCount: Number(album.trackCount) })),
        accounts: accounts[0].map(publicUser),
        playlists: playlists[0].map((playlist) => {
          const { coverData, ownerId, ownerNickname, ownerDisplayName, ...result } = playlist;
          return {
            ...result,
            cover: imageDataUri(coverData),
            trackCount: Number(result.trackCount),
            owner: { id: ownerId, nickname: ownerNickname, displayName: ownerDisplayName }
          };
        })
      };
    },
    async getPublicAccount(id) {
      const [rows] = await pool.execute(`
        SELECT id, nickname, display_name AS displayName, avatar_data AS avatarData
        FROM users WHERE id = ?
      `, [id]);
      if (!rows.length) return null;
      const user = publicUser(rows[0]);
      return { id: user.id, nickname: user.nickname, displayName: user.displayName, avatar: user.avatar, playlists: await this.getPlaylists(id) };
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
        "SELECT id FROM playlists WHERE user_id = ? ORDER BY created_at DESC",
        [userId]
      );
      return Promise.all(rows.map((playlist) => getPlaylist(playlist.id)));
    },
    async getPlaylist(playlistId) {
      return getPlaylist(playlistId);
    },
    async createPlaylist(userId, id, name, cover) {
      await pool.execute(
        "INSERT INTO playlists (id, user_id, name, cover_data) VALUES (?, ?, ?, ?)",
        [id, userId, name, imageBuffer(cover)]
      );
      return getPlaylist(id);
    },
    async updatePlaylist(userId, playlistId, name, cover) {
      if (cover === undefined) {
        await pool.execute("UPDATE playlists SET name = ? WHERE id = ? AND user_id = ?", [name, playlistId, userId]);
      } else {
        await pool.execute(
          "UPDATE playlists SET name = ?, cover_data = ? WHERE id = ? AND user_id = ?",
          [name, imageBuffer(cover), playlistId, userId]
        );
      }
      return getOwnedPlaylist(userId, playlistId);
    },
    async deletePlaylist(userId, playlistId) {
      const [result] = await pool.execute("DELETE FROM playlists WHERE id = ? AND user_id = ?", [playlistId, userId]);
      return result.affectedRows > 0;
    },
    async addTrackToPlaylist(userId, playlistId, trackId) {
      const playlist = await getOwnedPlaylist(userId, playlistId);
      if (!playlist) return { error: "playlist" };
      const [tracks] = await pool.execute("SELECT id FROM tracks WHERE id = ?", [trackId]);
      if (!tracks.length) return { error: "track" };
      await pool.execute(`
        INSERT IGNORE INTO playlist_tracks (playlist_id, track_id, position)
        SELECT ?, ?, COALESCE(MAX(position), 0) + 1 FROM playlist_tracks WHERE playlist_id = ?
      `, [playlistId, trackId, playlistId]);
      return { playlist: await getOwnedPlaylist(userId, playlistId) };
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
