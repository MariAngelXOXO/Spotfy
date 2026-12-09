const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const express = require("express");
const cookieParser = require("cookie-parser");
const { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } = require("node:crypto");
const { promisify } = require("node:util");
const { createStore } = require("./store");

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || "127.0.0.1";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const COOKIE_NAME = "spotfy_session";
const scryptAsync = promisify(scrypt);

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function validateCredentials({ displayName, email, password }, includeName) {
  if (includeName && (typeof displayName !== "string" || !displayName.trim() || displayName.trim().length > 60)) {
    return "O nome deve ter entre 1 e 60 caracteres.";
  }
  if (typeof email !== "string" || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return "Informe um e-mail válido.";
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    return "A senha deve ter entre 8 e 128 caracteres.";
  }
  return null;
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

async function verifyPassword(password, encoded) {
  const [algorithm, saltHex, hashHex] = encoded.split("$");
  if (algorithm !== "scrypt" || !/^[0-9a-f]{32}$/i.test(saltHex) || !/^[0-9a-f]{128}$/i.test(hashHex)) {
    return false;
  }
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"), 64);
  return timingSafeEqual(actual, Buffer.from(hashHex, "hex"));
}

function createApp(store) {
  if (!store) throw new Error("createApp precisa receber um repositório de dados.");

  const app = express();
  const protectedApi = express.Router();
  app.disable("x-powered-by");

  app.use((request, response, next) => {
    const origin = request.headers.origin;
    if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Access-Control-Allow-Credentials", "true");
      response.setHeader("Vary", "Origin");
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
      response.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
    if (request.method === "OPTIONS") return response.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: "16kb", strict: true }));
  app.use(cookieParser());
  app.use("/api", (_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  app.get("/api/health", (_request, response) => response.json({ status: "ok" }));

  app.post("/api/auth/register", async (request, response) => {
    const body = request.body || {};
    const validationError = validateCredentials(body, true);
    if (validationError) return response.status(400).json({ error: validationError });

    const user = await store.createUser({
      displayName: body.displayName.trim(),
      email: body.email.trim().toLowerCase(),
      passwordHash: await hashPassword(body.password)
    });
    const token = randomBytes(32).toString("hex");
    await store.createSession(hashToken(token), user.id, Date.now() + SESSION_TTL_MS);
    response.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_TTL_MS
    });
    return response.status(201).json(user);
  });

  app.post("/api/auth/login", async (request, response) => {
    const { email, password } = request.body || {};
    if (typeof email !== "string" || typeof password !== "string") {
      return response.status(400).json({ error: "Informe seu e-mail e sua senha." });
    }
    if (password.length < 8 || password.length > 128) {
      return response.status(401).json({ error: "E-mail ou senha incorretos." });
    }
    const user = await store.getUserByEmail(email.trim());
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return response.status(401).json({ error: "E-mail ou senha incorretos." });
    }
    const token = randomBytes(32).toString("hex");
    await store.createSession(hashToken(token), user.id, Date.now() + SESSION_TTL_MS);
    const { passwordHash, ...safeUser } = user;
    response.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_TTL_MS
    });
    return response.json(safeUser);
  });

  app.post("/api/auth/logout", async (request, response) => {
    const token = request.cookies[COOKIE_NAME];
    if (token && /^[0-9a-f]{64}$/i.test(token)) await store.deleteSession(hashToken(token));
    response.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "lax", path: "/" });
    return response.json({ loggedOut: true });
  });

  async function requireAuthentication(request, response, next) {
    try {
      const token = request.cookies[COOKIE_NAME];
      if (!token || !/^[0-9a-f]{64}$/i.test(token)) {
        return response.status(401).json({ error: "Faça login para continuar." });
      }
      const user = await store.getSession(hashToken(token));
      if (!user) {
        response.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "lax", path: "/" });
        return response.status(401).json({ error: "Sua sessão expirou. Entre novamente." });
      }
      request.user = user;
      return next();
    } catch (error) {
      return next(error);
    }
  }

  protectedApi.use(requireAuthentication);

  protectedApi.get("/me", (request, response) => response.json(request.user));
  protectedApi.patch("/me", async (request, response) => {
    const body = request.body || {};
    const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!displayName || displayName.length > 60) {
      return response.status(400).json({ error: "O nome deve ter entre 1 e 60 caracteres." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return response.status(400).json({ error: "Informe um e-mail válido." });
    }
    const user = await store.updateUser(request.user.id, { displayName, email });
    return user ? response.json(user) : response.status(404).json({ error: "Conta não encontrada." });
  });
  protectedApi.put("/me/password", async (request, response) => {
    const { currentPassword, newPassword } = request.body || {};
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return response.status(400).json({ error: "Informe a senha atual e a nova senha." });
    }
    const storedUser = await store.getUserByEmail(request.user.email);
    if (!storedUser || !(await verifyPassword(currentPassword, storedUser.passwordHash))) {
      return response.status(400).json({ error: "A senha atual está incorreta." });
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      return response.status(400).json({ error: "A nova senha deve ter entre 8 e 128 caracteres." });
    }
    await store.updatePassword(request.user.id, await hashPassword(newPassword));
    return response.json({ updated: true });
  });
  protectedApi.delete("/me", async (request, response) => {
    await store.deleteUser(request.user.id);
    response.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "lax", path: "/" });
    return response.json({ deleted: true });
  });

  protectedApi.get("/tracks", async (request, response) => {
    const search = request.query.search;
    if (search !== undefined && typeof search !== "string") {
      return response.status(400).json({ error: "Informe apenas um termo de busca." });
    }
    return response.json(await store.getTracks(search || ""));
  });
  protectedApi.get("/favorites", async (request, response) => {
    response.json(await store.getFavorites(request.user.id));
  });
  protectedApi.post("/favorites/:trackId", async (request, response) => {
    if (!(await store.addFavorite(request.user.id, request.params.trackId))) {
      return response.status(404).json({ error: "Música não encontrada." });
    }
    return response.json(await store.getFavorites(request.user.id));
  });
  protectedApi.delete("/favorites/:trackId", async (request, response) => {
    await store.removeFavorite(request.user.id, request.params.trackId);
    return response.json(await store.getFavorites(request.user.id));
  });

  protectedApi.get("/playlists", async (request, response) => {
    response.json(await store.getPlaylists(request.user.id));
  });
  protectedApi.post("/playlists", async (request, response) => {
    const name = typeof request.body?.name === "string" ? request.body.name.trim() : "";
    if (!name || name.length > 60) {
      return response.status(400).json({ error: "O nome da playlist deve ter entre 1 e 60 caracteres." });
    }
    return response.status(201).json(await store.createPlaylist(request.user.id, randomUUID(), name));
  });
  protectedApi.patch("/playlists/:playlistId", async (request, response) => {
    const name = typeof request.body?.name === "string" ? request.body.name.trim() : "";
    if (!name || name.length > 60) {
      return response.status(400).json({ error: "O nome da playlist deve ter entre 1 e 60 caracteres." });
    }
    const playlist = await store.updatePlaylist(request.user.id, request.params.playlistId, name);
    return playlist ? response.json(playlist) : response.status(404).json({ error: "Playlist não encontrada." });
  });
  protectedApi.delete("/playlists/:playlistId", async (request, response) => {
    if (!(await store.deletePlaylist(request.user.id, request.params.playlistId))) {
      return response.status(404).json({ error: "Playlist não encontrada." });
    }
    return response.json({ deleted: true });
  });
  protectedApi.post("/playlists/:playlistId/tracks/:trackId", async (request, response) => {
    const result = await store.addTrackToPlaylist(request.user.id, request.params.playlistId, request.params.trackId);
    if (result.error === "playlist") return response.status(404).json({ error: "Playlist não encontrada." });
    if (result.error === "track") return response.status(404).json({ error: "Música não encontrada." });
    return response.json(result.playlist);
  });
  protectedApi.delete("/playlists/:playlistId/tracks/:trackId", async (request, response) => {
    if (!(await store.removeTrackFromPlaylist(request.user.id, request.params.playlistId, request.params.trackId))) {
      return response.status(404).json({ error: "Playlist não encontrada." });
    }
    const playlists = await store.getPlaylists(request.user.id);
    return response.json(playlists.find((playlist) => playlist.id === request.params.playlistId));
  });

  app.use("/api", protectedApi);
  app.use("/api", (_request, response) => response.status(404).json({ error: "Rota não encontrada." }));
  app.use((error, _request, response, _next) => {
    if (response.headersSent) return;
    if (error.status === 413) return response.status(413).json({ error: "O corpo da requisição é muito grande." });
    if (error.status === 400 && error.type === "entity.parse.failed") {
      return response.status(400).json({ error: "O corpo da requisição deve ser um JSON válido." });
    }
    if (error.status) return response.status(error.status).json({ error: error.message });
    console.error("Erro ao processar requisição:", error);
    return response.status(500).json({ error: "Erro interno do servidor." });
  });

  return app;
}

if (require.main === module) {
  const store = createStore();
  store.initialize()
    .then(() => {
      createApp(store).listen(PORT, HOST, () => {
        console.log(`API Spotfy com Express disponível em http://${HOST}:${PORT}`);
      });
    })
    .catch(async (error) => {
      console.error("Não foi possível iniciar a API. Confira as credenciais e o serviço MySQL:", error.message);
      await store.close();
      process.exitCode = 1;
    });
}

module.exports = { createApp };
