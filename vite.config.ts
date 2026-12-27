import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function gmapsShortLinkResolver(): Plugin {
  return {
    name: 'gmaps-short-link-resolver',
    configureServer(server) {
      server.middlewares.use('/api/resolve-gmaps', async (req, res) => {
        try {
          const reqUrl = new URL(req.url ?? '', 'http://localhost');
          const target = reqUrl.searchParams.get('url')?.trim() ?? '';

          if (!/^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(target)) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Invalid short link URL' }));
            return;
          }

          let current = target;
          for (let i = 0; i < 5; i++) {
            const upstream = await fetch(current, {
              method: 'HEAD',
              redirect: 'manual',
              headers: { 'User-Agent': 'Mozilla/5.0' },
            });
            const loc = upstream.headers.get('location');
            if (!loc) break;
            current = loc;
            if (/google\.[a-z.]+\/maps|maps\.google\.com/i.test(current)) break;
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ resolvedUrl: current }));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Failed to resolve short link',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), gmapsShortLinkResolver()],
});
