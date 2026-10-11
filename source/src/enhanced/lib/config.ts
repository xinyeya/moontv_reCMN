/* eslint-disable @typescript-eslint/no-explicit-any */
import { API_CONFIG,getConfig as getBaseConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';
import { animeSites } from './anime-source';

import type { AdminConfig } from './admin.types';
import { getDefaultPlaybackSaveInterval } from './playback-settings';
export { API_CONFIG };
export interface ApiSite {key:string;name:string;api:string;detail?:string;}
export function configSelfCheck(config: AdminConfig): AdminConfig {
  config.SiteConfig.DoubanProxyType ??= process.env.NEXT_PUBLIC_DOUBAN_PROXY_TYPE || 'server';
  config.SiteConfig.DoubanImageProxyType ??= process.env.NEXT_PUBLIC_DOUBAN_IMAGE_PROXY_TYPE || 'direct';
  config.SiteConfig.DoubanImageProxy ??= process.env.NEXT_PUBLIC_DOUBAN_IMAGE_PROXY || '';
  if (!config.SiteConfig.DanmakuApiBaseUrl?.trim()) {
    config.SiteConfig.DanmakuApiBaseUrl = process.env.NEXT_PUBLIC_DANMU_API_BASE_URL || 'https://danmu.xinyehome.top';
  }
  config.SiteConfig.PlaybackSaveInterval ??= Number(process.env.NEXT_PUBLIC_PLAYBACK_SAVE_INTERVAL) || getDefaultPlaybackSaveInterval(process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage');
  config.SiteConfig.DanmakuSourceMode ??= 'public-fallback';
  config.SiteConfig.TVBoxEnabled ??= false;
  config.SiteConfig.TVBoxPassword ??= '';
  config.UserConfig.Groups ??= [];
  config.SubscriptionConfig ??= {};
  config.ConfigFile ??= JSON.stringify({cache_time:config.SiteConfig.SiteInterfaceCacheTime,api_site:Object.fromEntries(config.SourceConfig.map(({key,name,api,detail})=>[key,{name,api,detail}])),custom_category:config.CustomCategories});
  return config;
}
export async function getConfig():Promise<AdminConfig> {
 const base=await getBaseConfig();
 const storage=getStorage();
 const stored=storage ? await storage.getAdminConfig() : null;
 const config=configSelfCheck((stored || base) as unknown as AdminConfig);
 for (const site of base.SourceConfig) {
   if(!config.SourceConfig.some(s=>s.key===site.key))config.SourceConfig.push(site);
 }
 return stored && stored.ConfigFile ? refineConfig(config) : config;
}
export async function getCacheTime() {return (await getConfig()).SiteConfig.SiteInterfaceCacheTime || 7200;}
export async function getAvailableApiSites(username?:string):Promise<ApiSite[]> {
 const config=await getConfig();
 const user=config.UserConfig.Users.find(u=>u.username===username);
 const group=config.UserConfig.Groups?.find(g=>g.name===user?.group);
 return [...config.SourceConfig.filter(s=>!s.disabled && (!group || group.sourceKeys.includes(s.key))).map(({key,name,api,detail})=>({key,name,api,detail})), ...animeSites.filter(s=>(!group || group.sourceKeys.includes(s.key)) && (s.key.startsWith('anime-yinhua') ? process.env.ENABLE_YINHUA !== 'false' : (process.env.PLAYBACK_PROVIDERS ?? 'ruyi,baofeng,liangzi,feifan,jisu').split(',').map(v=>v.trim()).includes(s.key.replace('anime-', ''))))];
}
export function refineConfig(config:AdminConfig):AdminConfig {
 const file=JSON.parse(config.ConfigFile);
 const sources=new Map(config.SourceConfig.map(s=>[s.key,s]));
 for(const [key,site] of Object.entries(file.api_site || {}) as [string,ApiSite][]) sources.set(key,{...sources.get(key),key,name:site.name,api:site.api,detail:site.detail,from:'config'});
 config.SourceConfig=Array.from(sources.values());
 const categories=new Map(config.CustomCategories.map(c=>[c.type+'|'+c.query,c]));
 for(const c of file.custom_category || [])categories.set(c.type+'|'+c.query,{...categories.get(c.type+'|'+c.query),name:c.name,type:c.type,query:c.query,from:'config'});
 config.CustomCategories=Array.from(categories.values());
 return configSelfCheck(config);
}
export async function setCachedConfig(config:AdminConfig) {
 const base=await getBaseConfig(); Object.assign(base,config);
}
export async function resetConfig() {throw new Error('请使用原管理页面重置；增强功能不会覆盖现有账号配置');}
