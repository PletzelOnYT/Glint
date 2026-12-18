import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { hostname } from "node:os";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import fastifyCompress from "@fastify/compress";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { scramjetPath } from "@mercuryworkshop/scramjet/path";
import { controllerPath } from "@mercuryworkshop/scramjet-controller/path";
import { generateAboutArtifacts } from './about-metadata.js';
import { registerMiniSearchProxy } from './minisearch-proxy.js';
import { registerGlintAi } from './glint-ai/routes.js';
import { registerFaviconRoute } from './favicon-route.js';
import { registerTabOriginPrototype } from './tab-origin.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const publicDir = path.join(projectRoot, 'public');
const epoxyPath = path.dirname(fileURLToPath(import.meta.resolve("@mercuryworkshop/epoxy-transport")));

const PORT = process.env.PORT || 8081;
const HOST = process.env.HOST || '0.0.0.0';
const NODE_ENV = process.env.NODE_ENV || 'production';
const ERUDA_ASSET = path.join(projectRoot, 'vendor', 'eruda', 'eruda.js');
const { runtimeMetadata: aboutMetadata } = generateAboutArtifacts({ root: projectRoot });

const activeConnections = new Set();

// A proxied website must not turn Wisp into a route to Glint's local APIs or
// other private services. Keep these upstream defaults explicit across updates.
wisp.options.allow_private_ips = false;
wisp.options.allow_loopback_ips = false;

const fastify = Fastify({
	serverFactory: (handler) => {
		return createServer()
			.on("request", (req, res) => {
				res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
				res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
				res.setHeader("Connection", "keep-alive");
				res.setHeader("Keep-Alive", "timeout=30, max=1000");
				handler(req, res);
			})
			.on("upgrade", (req, socket, head) => {
				if (req.url.endsWith("/wisp/")) {
					activeConnections.add(socket);
					socket.setKeepAlive(true, 30000);
					socket.setTimeout(0);
					
					socket.on('close', () => {
						activeConnections.delete(socket);
					});
					
					socket.on('error', (err) => {
						activeConnections.delete(socket);
						if (err.code !== 'ECONNRESET') {
							console.error('WebSocket error:', err.code);
						}
					});
					
					wisp.routeRequest(req, socket, head);
				} else {
					socket.end();
				}
			});
	},
	logger: NODE_ENV === 'development',
	bodyLimit: 10 * 1024 * 1024,
	requestTimeout: 30000,
	keepAliveTimeout: 30000,
	connectionTimeout: 30000
});

registerMiniSearchProxy(fastify);
registerGlintAi(fastify);
registerFaviconRoute(fastify);
registerTabOriginPrototype(fastify, publicDir);

fastify.addHook("onSend", async (request, reply, payload) => {
	const pathname = request.url.split("?", 1)[0];
	if (pathname === "/reset-cache") {
		reply.header("Cache-Control", "no-store");
	} else if (pathname.startsWith("/models/")) {
		reply.header("Cache-Control", "no-cache");
	} else if (
		pathname === "/" ||
		pathname === "/index.html" ||
		pathname === "/sw.js" ||
		/\.(html|css|js|mjs|wasm)$/i.test(pathname)
	) {
		reply.header("Cache-Control", "no-cache");
	}
	return payload;
});

fastify.get("/reset-cache", (request, reply) => {
	return reply.type("text/html; charset=utf-8").send(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Refreshing Glint</title></head>
<body>
<p id="status">Removing this app's old service worker and cached assets…</p>
<script>
(async () => {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration) await registration.unregister();
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith('glint-') || name.startsWith('pletzelgo-'))
      .map((name) => caches.delete(name)));
    window.location.replace('/');
  } catch (error) {
    document.getElementById('status').textContent =
      'Could not refresh the app cache: ' + error.message;
    console.error('App cache refresh failed:', error);
  }
})();
</script>
</body>
</html>`);
});

fastify.register(fastifyCompress, {
	global: true,
	threshold: 1024,
	encodings: ['gzip', 'deflate', 'br'],
	customTypes: /^(?!image\/|video\/|audio\/|application\/(?:octet-stream|(?:x-)?gzip))/
});

fastify.register(fastifyStatic, {
	root: publicDir,
	prefix: "/",
	decorateReply: true,
	cacheControl: true,
	maxAge: NODE_ENV === 'development' ? 0 : 86400000,
	immutable: NODE_ENV !== 'development',
	etag: true,
	lastModified: true,
	preCompressed: true
});

fastify.get("/", (req, reply) => {
	return reply.sendFile("index.html", publicDir);
});

fastify.get("/favicon.ico", (req, reply) => {
	return reply.sendFile("images/favicon.png", publicDir);
});

fastify.get('/api/devtools-config', (_request, reply) => {
	return reply.header('Cache-Control', 'no-store')
		.send({ enabled: NODE_ENV === 'development' });
});

fastify.get('/devtools/eruda.js', async (_request, reply) => {
	if (NODE_ENV !== 'development') return reply.code(404).send();
	return reply.header('Cache-Control', 'no-store')
		.header('Cross-Origin-Resource-Policy', 'same-origin')
		.type('application/javascript; charset=utf-8')
		.send(await readFile(ERUDA_ASSET));
});

fastify.register(fastifyStatic, {
	root: epoxyPath,
	prefix: "/epoxy/",
	decorateReply: false,
	cacheControl: true,
	maxAge: 86400000
});

fastify.register(fastifyStatic, {
	root: scramjetPath,
	prefix: "/scram/",
	decorateReply: false,
	cacheControl: true,
	maxAge: 86400000
});

fastify.register(fastifyStatic, {
	root: controllerPath,
	prefix: "/controller/",
	decorateReply: false,
	cacheControl: true,
	maxAge: 86400000
});

fastify.get("/health", (req, reply) => {
	reply.send({ 
		status: 'ok', 
		uptime: process.uptime(),
		connections: activeConnections.size
	});
});

fastify.get("/api/about/metadata", (req, reply) => {
	reply.header('Cache-Control', 'no-store');
	return reply.send(aboutMetadata);
});

fastify.setErrorHandler((error, request, reply) => {
	fastify.log.error(error);
	reply.status(500).send({ error: 'Internal Server Error' });
});

async function shutdown() {
	console.log('Shutting down gracefully...');
	
	for (const socket of activeConnections) {
		try {
			socket.end();
		} catch (e) {
		}
	}
	activeConnections.clear();
	
	try {
		await fastify.close();
		console.log('Server closed');
		process.exit(0);
	} catch (err) {
		fastify.log.error(err);
		process.exit(1);
	}
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

fastify.listen({ port: PORT, host: HOST }, (err) => {
	if (err) {
		fastify.log.error(err);
		process.exit(1);
	}

	const address = fastify.server.address();
	console.log(`Server running in ${NODE_ENV} mode`);
	console.log(`Listening on:`);
	console.log(`\thttp://localhost:${address.port}`);
	console.log(`\thttp://${hostname()}:${address.port}`);
	if (address.family === 'IPv6') {
		console.log(`\thttp://[${address.address}]:${address.port}`);
	} else {
		console.log(`\thttp://${address.address}:${address.port}`);
	}
});
