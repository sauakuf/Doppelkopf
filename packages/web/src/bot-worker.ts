/// <reference lib="webworker" />
import { type BotJob, runJob } from './bot-jobs';

/** Rechnet Computerzüge, Gewinnchancen und Spielberichte abseits der Oberfläche, damit sie auch auf langsamen Handys flüssig bleibt. */
self.onmessage = (e: MessageEvent<{ id: number; job: BotJob }>) => {
  (self as unknown as Worker).postMessage({ id: e.data.id, result: runJob(e.data.job) });
};
