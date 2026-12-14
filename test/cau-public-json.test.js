import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseList,schoolURL} from '../src/parser.js';
import {readSource} from '../src/fetch.js';
import {isReviewedFormJsonSource} from '../src/form-layouts.js';
import {normalizeAccessIdentity} from '../src/access-layouts.js';

const source={id:'cau_main',university_id:'중앙대학교',label:'CAU Notice 전체',adapter:'json',
  url:'https://www.cau.ac.kr/ajax/FR_SVC/BBSViewList2.do',board_url:'https://www.cau.ac.kr/cms/FR_CON/index.do?MENU_ID=100',
  allowed_hosts:['www.cau.ac.kr'],channels:[{id:'cau_main',label:'CAU Notice 전체',category:'일반'}],
  request:{method:'POST',encoding:'form',fields:{pageNo:'1',pagePerCnt:'15',MENU_ID:'100',SITE_NO:'2',BOARD_SEQ:'4',
    S_CATE_SEQ:'',BOARD_TYPE:'C0301',BOARD_CATEGORY_NO:'',P_TAB_NO:'',TAB_NO:'',P_CATE_SEQ:'',CATE_SEQ:'',SEARCH_FLD:'SUBJECT',SEARCH:''}}};
const fixture=readFileSync(new URL('./fixtures/cau_main.json',import.meta.url),'utf8');
const parse=data=>parseList(source,JSON.stringify(data));

test('the reviewed HTML-labeled public JSON response retains only board metadata',async()=>{
  assert.equal(isReviewedFormJsonSource(source),true);
  const result=await readSource(source,{},async(url,options)=>{
    assert.equal(url,source.url);assert.equal(options.method,'POST');
    assert.deepEqual(Object.fromEntries(new URLSearchParams(options.body)),source.request.fields);
    assert.equal(new Headers(options.headers).get('cookie'),null);
    return new Response(fixture,{headers:{'content-type':'text/html;charset=utf-8'}});
  },async()=>{});
  assert.equal(result.items.length,2);
  assert.equal(result.items[0].published_at,'2026-12-14');
  assert.deepEqual(result.items[0].channel_ids,['cau_main']);
  assert.deepEqual(Object.keys(result.items[0]).sort(),['canonical_key','channel_ids','original_url','published_at','title']);
  assert.equal(new URL(result.items[0].original_url).searchParams.get('BBS_SEQ'),'90001');
});

test('private and relay records are excluded while mismatched schemas and approval fields fail',()=>{
  const data=JSON.parse(fixture),row=data.data.list[0];
  data.data.list.push({...row,BBS_SEQ:90003,SECRET_YN:'Y',SUBJECT:'합성 비공개'});
  data.data.list.push({...row,BBS_SEQ:90004,LINK_URL_YN:'Y',LINK_URL:'https://outside.example/',SUBJECT:'합성 외부 링크'});
  assert.equal(parse(data).length,2);
  for(const field of [{BOARD_SEQ:5},{SITE_NO:1},{OPEN_YN:'N'},{USE_YN:'N'}]) {
    assert.throws(()=>parse({data:{list:[{...row,...field}]}}),/bad_json_schema|bad_public_flag/);
  }
  const wrong={...source,request:{...source.request,fields:{...source.request.fields,BOARD_SEQ:'5'}}};
  assert.equal(isReviewedFormJsonSource(wrong),false);
  assert.throws(()=>parseList(wrong,fixture),/json_source_mismatch/);
});

test('display tabs and list pages cannot split a public article identity',()=>{
  const item=parseList(source,fixture)[0],first=schoolURL(source,item.original_url),second=new URL(first);
  second.searchParams.set('pageNo','2');second.searchParams.set('P_TAB_NO','5');
  normalizeAccessIdentity(source,first);normalizeAccessIdentity(source,second);
  first.searchParams.sort();second.searchParams.sort();
  assert.equal(first.href,second.href);
  assert.equal(new URL(item.original_url).searchParams.get('pageNo'),'1');
});
