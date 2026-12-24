import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
    // Relative paths keep static builds portable across subdirectories (GitHub Pages, itch.io)
    base: './',
    plugins: [
        {
            // LittleJS owns global engine state (canvas, WebGL, input, RAF loop), so
            // partial HMR would leave ghost listeners and duplicate loops.
            name: 'littlejs-full-reload',
            handleHotUpdate({ server, modules, timestamp }) {
                const invalidatedModules = new Set();
                for (const mod of modules)
                    server.moduleGraph.invalidateModule(mod, invalidatedModules, timestamp, true);
                server.ws.send({ type: 'full-reload' });
                return [];
            },
        },
    ],
});
