import { createEpistemologyServer } from './server.mjs';

// Reuse the Node request handler, including its streaming payload limit.
const [handler] = createEpistemologyServer({ hosted: true }).listeners('request');
export default handler;
