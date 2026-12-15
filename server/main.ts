import { createServer } from "node:http";
import { createAppListener, logJson } from "./app-listener.ts";

// Só 127.0.0.1: o app roda git nos seus repos, nada da rede deve alcançá-lo.
const HOST = "127.0.0.1";
const port = Number(process.env.RAMO_PORTA ?? 8480);
const { listener, repoListPath } = createAppListener();
const server = createServer(listener);
server.listen(port, HOST, () => logJson({ evento: "no_ar", url: `http://localhost:${port}`, lista: repoListPath }));
