import { loadConfig } from './config.js';
import { YinhuaSource } from './adapters/yinhua.js';
import { OtageSource } from './adapters/otage.js';
import {
  ResourceProvider,
  providerDefinitions,
} from './adapters/resourceProvider.js';
import { createWebRequest } from './utils/webRequest.js';
import { TTLCache } from './services/cache.js';
import { SourceManager } from './services/sourceManager.js';
import { PlaybackCatalog } from './services/playbackCatalog.js';

// Server modules share this instance; fetch stays on MoonTV's server.
let catalog;
export function getAnimeCatalog() {
  if (typeof window !== 'undefined')
    throw new Error('Anime sources must run on the server');
  if (catalog) return catalog;
  const config = loadConfig();
  const request = createWebRequest(config);
  const sources = [
    ...(config.enableYinhua ? [new YinhuaSource(request, config)] : []),
    ...(config.enableOtage ? [new OtageSource(request, config)] : []),
  ];
  const manager = new SourceManager(
    sources,
    new TTLCache(config.cacheMax),
    config.ttls
  );
  const providers = providerDefinitions
    .filter((provider) => config.enabledProviders.includes(provider.id))
    .map((provider) => new ResourceProvider(provider, request, config));
  catalog = new PlaybackCatalog(manager, providers, config);
  return catalog;
}
