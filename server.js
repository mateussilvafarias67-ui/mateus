const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const root = __dirname;
const port = Number(process.env.PORT || 8000);
const allowedFiles = new Set([
  '/educonnect_site_profissional.html',
  '/recursos.html',
  '/entrar.html',
  '/painel-aluno.html',
  '/educonnect.js',
  '/recursos.js',
  '/entrar.js',
  '/painel-aluno.js',
  '/manifest.webmanifest',
  '/service-worker.js',
  '/supabase-config.js',
  '/icons/educonnect.svg',
  '/icons/educonnect-192.png',
  '/icons/educonnect-512.png'
]);
const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; script-src-attr 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co; manifest-src 'self'; worker-src 'self'",
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Permitted-Cross-Domain-Policies': 'none'
};
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT precisa ser um número entre 1 e 65535.');
}

const server = http.createServer((request, response) => {
  for (const [name, value] of Object.entries(securityHeaders)) {
    response.setHeader(name, value);
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    response.end('Método não permitido.');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    response.writeHead(400);
    response.end('Endereço inválido.');
    return;
  }

  if (pathname === '/') pathname = '/educonnect_site_profissional.html';
  if (!allowedFiles.has(pathname)) {
    response.writeHead(404);
    response.end('Arquivo não encontrado.');
    return;
  }

  const filePath = path.resolve(root, `.${pathname}`);
  if (!filePath.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403);
    response.end('Acesso negado.');
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      response.writeHead(404);
      response.end('Arquivo não encontrado.');
      return;
    }

    response.writeHead(200, {
      'Cache-Control': 'no-cache',
      'Content-Length': stats.size,
      'Content-Type': mimeTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
    });

    if (request.method === 'HEAD') {
      response.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (response.headersSent) response.destroy();
      else {
        response.writeHead(500);
        response.end('Não foi possível ler o arquivo.');
      }
    });
    stream.pipe(response);
  });
});

server.on('error', error => {
  const message = error.code === 'EADDRINUSE'
    ? `A porta ${port} já está em uso. Defina outra porta na variável PORT.`
    : `Não foi possível iniciar o servidor: ${error.message}`;
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});

server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`EduConnect disponível em http://localhost:${port}/educonnect_site_profissional.html\n`);
});
