import { NextResponse } from 'next/server';

import { fetchDoubanData } from '@/enhanced/lib/douban';
export const dynamic = 'force-dynamic';
export async function GET(request:Request) {
 const q=new URL(request.url).searchParams, id=q.get('id');
 if(!id || !['movie_top250','movie_weekly_best'].includes(id))return NextResponse.json({error:'无效榜单'},{status:400});
 const start=Math.max(0,Number(q.get('start')) || 0), count=Math.max(1,Math.min(50,Number(q.get('count')) || 25));
 try {
  const data=await fetchDoubanData<{subject_collection_items:Array<{id:string;title:string;cover_url?:string;pic?:{large?:string;normal?:string};rating?:{value:number};card_subtitle?:string}>}>('https://m.douban.com/rexxar/api/v2/subject_collection/' + id + '/items?start=' + start + '&count=' + count);
  const list=(data.subject_collection_items || []).map(item=>({id:item.id,title:item.title,poster:item.cover_url || item.pic?.large || item.pic?.normal || '',rate:item.rating?.value?item.rating.value.toFixed(1):'',year:item.card_subtitle?.match(/(\d{4})/)?.[1] || ''}));
  return NextResponse.json({code:200,message:'获取成功',list},{headers:{'Cache-Control':'no-store'}});
 }catch {return NextResponse.json({code:502,message:'榜单源暂时不可用',list:[]},{status:502});}
}
