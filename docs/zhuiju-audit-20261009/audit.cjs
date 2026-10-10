const fs = require('fs');
const path = require('path');
const {execFile} = require('child_process');
const json5 = require('../../source/node_modules/.pnpm/json5@2.2.3/node_modules/json5');
const root = __dirname;
const resources = JSON.parse(fs.readFileSync(path.join(process.env.TEMP,'zhuiju-resources-live.json'),'utf8')).resources;
fs.writeFileSync(path.join(root,'resources.json'),JSON.stringify(resources,null,2));
const existing = Object.values(require('../../source/config.json').api_site);
function get(url) { return new Promise((resolve,reject)=>execFile('curl.exe',['-sS','-L','--max-time','12','--max-filesize','3000000','-A','Mozilla/5.0',url],{maxBuffer:4000000},(e,out)=>e?reject(new Error(e.message.split('\n')[0])):resolve(out))); }
async function batch(items, fn) {const out=[]; let i=0; await Promise.all(Array.from({length:6},async()=>{while(i<items.length){const n=i++; out[n]=await fn(items[n],n);}}));return out;}
const configs=[]; const sites=[]; const seen=new Set();
async function config(item,depth=0) {
 if(seen.has(item.url))return;seen.add(item.url);
 try {const body=await get(item.url);let data;try{data=json5.parse(body.replace(/^\uFEFF/,''));}catch{throw new Error('非 JSON 配置（网页、加密或其他格式）');}
 configs.push({name:item.name,url:item.url,status:'ok',sites:(data.sites||[]).length});
 fs.writeFileSync(path.join(root,`config-${configs.length}.json`),JSON.stringify(data,null,2));
 for(const s of data.sites||[])sites.push({...s,origin:item.url});
 if(depth===0){const children=(data.urls||data.storeHouse||[]).filter(x=>/^https?:/.test(x.url||'')).slice(0,30);await batch(children,x=>config(x,1));}
 }catch(e){configs.push({name:item.name,url:item.url,status:e.message});}
}
(async()=>{
 if(process.argv.includes('--probe-only')) {configs.push(...JSON.parse(fs.readFileSync(path.join(root,'configs-status.json'))));sites.push(...JSON.parse(fs.readFileSync(path.join(root,'sites.json'))));}
 else await batch(resources.filter(x=>x.category==='tvbox_config'),x=>config(x));
 fs.writeFileSync(path.join(root,'configs-status.json'),JSON.stringify(configs,null,2));
 fs.writeFileSync(path.join(root,'sites.json'),JSON.stringify(sites,null,2));
 const candidates=new Map();
 for(const s of sites){if(!/^https?:\/\//.test(s.api||''))continue;if(![0,1].includes(Number(s.type))&&!/provide\/vod|api\.php/.test(s.api))continue;let u=new URL(s.api);u.hash='';u.searchParams.delete('ac');if(u.search)continue;const api=u.href.replace(/\/$/,'');if(!candidates.has(api))candidates.set(api,{api,name:s.name,origins:[]});candidates.get(api).origins.push(s.origin);}
 console.log('configs',configs.length,'sites',sites.length,'candidates',candidates.size);
 const prior=process.argv.includes('--probe-only')?JSON.parse(fs.readFileSync(path.join(root,'probe-results.json'))):[];
 const results=await batch([...candidates.values()],async s=>{const cached=prior.find(x=>x.api===s.api);if(cached)return {...cached,origins:s.origins};s.existing=existing.some(x=>x.api.replace(/\/$/,'')===s.api);try{const d=JSON.parse(await get(s.api+'?ac=videolist&wd='+encodeURIComponent('庆余年')));if(!Array.isArray(d.list)||!d.list.length)throw new Error('无搜索结果或非采集 JSON');s.searchCount=d.list.length;const detail=JSON.parse(await get(s.api+'?ac=videolist&ids='+encodeURIComponent(d.list[0].vod_id)));const v=detail.list?.[0];s.title=v?.vod_name;s.id=v?.vod_id;const m=v?.vod_play_url?.match(/\$(https?:\/\/[^\s"'$#]+?\.m3u8[^\s"'$#]*)/);if(!m)throw new Error('详情无直接 m3u8');s.sample=m[1];try{const playlist=await get(s.sample);s.playlist=playlist.trim().startsWith('#EXTM3U')?'HLS清单可访问':'非HLS清单';}catch(e){s.playlist=e.message;}s.status='compatible';}catch(e){s.status=e.message;}return s;});
 fs.writeFileSync(path.join(root,'probe-results.json'),JSON.stringify(results,null,2));
 const good=results.filter(x=>x.status==='compatible');const api_site={};good.filter(x=>!x.existing).forEach((s,i)=>api_site['zhuiju_'+(i+1)]={api:s.api,name:s.name});
 fs.writeFileSync(path.join(root,'moontv-candidates.json'),JSON.stringify({cache_time:7200,api_site},null,2));
 console.log(JSON.stringify({configs:configs.filter(x=>x.status==='ok'),sites:sites.length,results},null,2));
})();
