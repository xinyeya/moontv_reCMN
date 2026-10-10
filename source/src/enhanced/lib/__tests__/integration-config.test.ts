jest.mock('../anime-source', () => ({ animeSites: [] }));
import type { AdminConfig } from '../admin.types';
import { configSelfCheck, getAvailableApiSites, getConfig, refineConfig } from '../config';
jest.mock('@/lib/config', () => ({ API_CONFIG:{}, getConfig:jest.fn() }));
jest.mock('@/lib/db', () => ({getStorage:jest.fn()}));
import { getConfig as getBaseConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';
function fixture():AdminConfig {
 return {SiteConfig:{SiteName:'猫影',Announcement:'原公告',SearchDownstreamMaxPage:5,SiteInterfaceCacheTime:7200,ImageProxy:'original',DoubanProxy:'original-douban',DoubanProxyType:'server',DoubanImageProxyType:'direct',DoubanImageProxy:'',DisableYellowFilter:false},UserConfig:{AllowRegister:true,RequireLogin:false,InviteCodes:[{code:'test-invite',enabled:true,createdAt:1,createdBy:'owner',useCount:0}],Users:[{username:'alice',role:'user',group:'A'}],Groups:[{name:'A',sourceKeys:['ikun']}]},SourceConfig:[{key:'ikun',name:'iKun资源',api:'https://example.test/ikun',from:'config'},{key:'old',name:'原有禁用源',api:'https://example.test/old',from:'config',disabled:true}],CustomCategories:[],ConfigFile:'',SubscriptionConfig:{}};
}
beforeEach(()=>{jest.clearAllMocks();});
test('补全增强配置保留原登录、邀请码、图片代理与源开关',()=>{
 const config=fixture();delete (config as Partial<AdminConfig>).ConfigFile;
 const result=configSelfCheck(config);
 expect(result.UserConfig.RequireLogin).toBe(false);
 expect(result.UserConfig.InviteCodes?.[0].code).toBe('test-invite');
 expect(result.SiteConfig.ImageProxy).toBe('original');
 expect(result.SourceConfig[1].disabled).toBe(true);
 const file=JSON.parse(result.ConfigFile);
 expect(file.api_site.old.disabled).toBeUndefined();
});
test('配置文件更新不会重启已禁用源或覆盖其他账号设置',()=>{
 const config=fixture();config.ConfigFile=JSON.stringify({api_site:{old:{name:'更新名字',api:'https://example.test/new',disabled:false}}});
 const result=refineConfig(config);
 expect(result.SourceConfig.find(s=>s.key==='old')?.disabled).toBe(true);
 expect(result.SourceConfig.find(s=>s.key==='old')?.name).toBe('更新名字');
 expect(result.UserConfig.RequireLogin).toBe(false);
});
test('增强配置保留已保存字段并补入缺失的新源',async()=>{
 const stored=fixture();stored.ConfigFile=JSON.stringify({api_site:{}});
 const base=fixture();base.SourceConfig.push({key:'new',name:'新增源',api:'https://example.test/new',from:'config'});
 (getBaseConfig as jest.Mock).mockResolvedValue(base);
 (getStorage as jest.Mock).mockReturnValue({getAdminConfig:jest.fn().mockResolvedValue(stored)});
 const result=await getConfig();
 expect(result.SourceConfig.map(s=>s.key)).toContain('new');
 expect(result.UserConfig.InviteCodes?.[0].code).toBe('test-invite');
});
test('增强源分组过滤保留分配给用户的启用源',async()=>{
 const config=fixture();config.ConfigFile=JSON.stringify({api_site:{}});
 (getBaseConfig as jest.Mock).mockResolvedValue(config);
 (getStorage as jest.Mock).mockReturnValue(null);
 expect((await getAvailableApiSites('alice')).map(s=>s.key)).toEqual(['ikun']);
});
