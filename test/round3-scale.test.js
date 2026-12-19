import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import test from 'node:test';
import {readInventory} from '../src/catalog.js';
import {runPipeline, validateSources} from '../src/pipeline.js';

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const configured = readJson('../sources.json');
const hasParentDocs = existsSync(new URL('../../docs/', import.meta.url));
const graduate = hasParentDocs ? readJson('../../docs/round3-graduate-review/candidates.json') : configured.slice(0, 202).filter(s => s.id.startsWith('grad_'));
const channel = (id, label, category='일반') => ({id,label,category,campus:null});
const htmlSource = (id, university_id, label, url, category='일반') => ({id,university_id,label,url,
  allowed_hosts:[new URL(url).hostname],adapter:'html',channels:[channel(id,label,category)]});
const actual = fallback => structuredClone(configured.find(source=>source.id===fallback.id) ??
  graduate.find(source=>source.id===fallback.id) ?? fallback);
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const marker = 'SYNTHETIC_BODY_MUST_NOT_PERSIST';

function environment() {
  // Exact reviewed descriptors also work before the root catalog merge.
  const ukp = actual(htmlSource('ukp_main','김포대학교','대학공지사항',
    'https://ukp.ac.kr/%ed%99%8d%eb%b3%b4%ec%84%bc%ed%84%b0/%eb%8c%80%ed%95%99%ec%86%8c%ec%8b%9d/%ea%b3%b5%ec%a7%80%ec%82%ac%ed%95%ad'));
  const academic = actual(htmlSource('ukp_academic','김포대학교','학사공지',
    'https://ukp.ac.kr/%ec%9d%b4%ec%9a%a9%ea%b0%80%ec%9d%b4%eb%93%9c/%ed%95%99%ec%82%ac%ec%a0%95%eb%b3%b4/%ed%95%99%ec%82%ac%ea%b3%b5%ec%a7%80','학사'));
  const cau = actual({id:'cau_main',university_id:'중앙대학교',label:'CAU Notice 전체',adapter:'json',
    url:'https://www.cau.ac.kr/ajax/FR_SVC/BBSViewList2.do',
    board_url:'https://www.cau.ac.kr/cms/FR_CON/index.do?MENU_ID=100',allowed_hosts:['www.cau.ac.kr'],
    request:{method:'POST',encoding:'form',fields:{pageNo:'1',pagePerCnt:'15',MENU_ID:'100',SITE_NO:'2',BOARD_SEQ:'4',
      S_CATE_SEQ:'',BOARD_TYPE:'C0301',BOARD_CATEGORY_NO:'',P_TAB_NO:'',TAB_NO:'',P_CATE_SEQ:'',CATE_SEQ:'',SEARCH_FLD:'SUBJECT',SEARCH:''}},
    channels:[channel('cau_main','CAU Notice 전체')]});
  const igse = actual(htmlSource('grad_igse_main','국제언어대학원대학교','IGSE News','https://www.igse.ac.kr/igsesquare/news/'));
  const hugs = actual(htmlSource('grad_hugs_main','한림국제대학원대학교','대학원 소식',
    'https://www.hugs.ac.kr/site/board/selectBoardList.do?bbsId=BBSMSTR_000000000062'));
  // A synthetic second channel republishes the same CAU public originals. It
  // exercises school-scoped deduplication and an actual multi-channel outbox.
  const mirror = htmlSource('scale_cau_mirror',cau.university_id,'합성 추가 게시판','https://www.cau.ac.kr/round3-synthetic-list');
  const reviewed = [ukp,academic,cau,mirror,igse,hugs];
  const inventory = readInventory();
  const selected = new Set(reviewed.map(source=>source.university_id));
  // Every inventory name participates. Other schools use synthetic RSS on
  // isolated mock origins; this is not a claim of live support for 403 schools.
  const background = [...inventory.keys()].filter(name=>!selected.has(name)).map((name,index)=>{
    const id='r3_scale_'+index, host='r3mock'+index+'.ac.kr';
    return {id,university_id:name,label:'합성 공지',adapter:'rss',url:'https://'+host+'/rss',
      allowed_hosts:[host],channels:[channel(id,'합성 공지')]};
  });
  const sources = [...reviewed,...background], byId = new Map(sources.map(s=>[s.id,s]));
  const byUrl = new Map(sources.map(s=>[s.url,s]));
  const byChannel = new Map(sources.flatMap(s=>s.channels.map(c=>[c.id,{...c,university:s.university_id}])));
  const states = new Map(sources.map(s=>[s.id,{id:s.id,url:s.url,board_url:s.board_url,active:true,
    allowed_hosts:structuredClone(s.allowed_hosts),request_config:structuredClone(s.request??null),
    etag:null,last_modified:null,last_success_at:null,last_checked_at:null,last_error:null,retry_at:null,failure_count:0}]));
  const item = (id,title,clock=true) => ({id,title,date:'2026-12-14',clock});
  const data = {ukp:[item(90001,'합성 일반 하나'),item(90002,'합성 일반 둘')],
    academic:[item(91001,'합성 학사 하나',false)],igse:[item(101,'합성 대학원 하나')],hugs:[item(101,'합성 한림 하나',false)],
    cau:readJson('./fixtures/cau_main.json')};
  data.cau.data.list[0].REMARK=marker;
  data.cau.data.list.push({...data.cau.data.list[0],BBS_SEQ:99001,SECRET_YN:'Y',SUBJECT:'SYNTHETIC_PRIVATE_MUST_NOT_PERSIST'},
    {...data.cau.data.list[0],BBS_SEQ:99002,LINK_URL_YN:'Y',SUBJECT:'SYNTHETIC_EXTERNAL_MUST_NOT_PERSIST'});
  data.cau.data.totalRecordCount=data.cau.data.list.length;
  const runtime = {versions:new Map(),ukpFailure:'unavailable',igseBlocked:false,navigationChanged:false,
    active:0,peak:0,hosts:new Set(),leased:null,leases:0,releases:0};
  const notices=new Map(), pending=new Map(), messages=[], requests=[], ingests=[], logs=[];
  let nextNotice=0, tick=0;
  const stamp=()=>new Date(Date.UTC(2026,11,14,0,0,++tick)).toISOString();
  const db={
    from(table){assert.equal(table,'crawl_sources');return{
      select(fields){assert.ok(fields.includes('request_config')&&fields.includes('board_url'));return this;},
      eq(key,value){assert.equal(key,'active');assert.equal(value,true);return this;},
      order(key){assert.equal(key,'id');return this;},
      range(start,end){return{data:[...states.values()].filter(state=>state.active).slice(start,end+1)};},
    };},
    async rpc(name,args){
      if(name==='acquire_crawler_lease'){assert.equal(runtime.leased,null);runtime.leased=args.p_owner;runtime.leases++;return{data:true};}
      if(name==='heartbeat_crawler_lease'){assert.equal(runtime.leased,args.p_owner);return{data:{retry_ms:null}};}
      if(name==='release_crawler_lease'){assert.equal(runtime.leased,args.p_owner);runtime.leased=null;runtime.releases++;return{data:null};}
      if(name==='pending_notifications')return{data:[...pending.values()].slice(0,args.p_limit).map(record=>({
        notice_id:record.id,title:record.item.title,school_name:record.university,
        board_name:record.item.channel_ids.map(id=>byChannel.get(id).label).join(' · '),channel_ids:record.item.channel_ids}))};
      if(name==='finish_notification'){assert.equal(args.p_error,null);assert.ok(pending.delete(args.p_notice_id));return{data:null};}
      const state=states.get(args.p_source_id);assert.ok(state);
      assert.equal(state.active,true,'source RPCs must only update an active source');
      // Mirrors report_source_failure and its reset_source BEFORE trigger.
      // Only blocked deactivates; robots_disallowed and metadata errors retry.
      if(name==='report_source_failure'){
        const backoff=args.p_reason==='rate_limited'?7200000:900000*2**Math.min(state.failure_count,4);
        Object.assign(state,{active:args.p_reason!=='blocked',last_error:/^[a-z0-9_-]{1,64}$/.test(args.p_reason)?args.p_reason:'other',
          retry_at:new Date(Date.now()+backoff).toISOString(),last_checked_at:stamp(),failure_count:state.failure_count+1});
        if(!state.active)Object.assign(state,{etag:null,last_modified:null,last_success_at:null,retry_at:null});
        return{data:null};
      }
      if(name==='mark_source_unchanged'){
        assert.notEqual(state.last_success_at,null,'304 requires an active baseline');
        Object.assign(state,{last_checked_at:stamp(),last_success_at:stamp(),failure_count:0,last_error:null,retry_at:null});
        return{data:null};
      }
      assert.equal(name,'ingest_source');
      const source=byId.get(state.id), baseline=state.last_success_at===null;
      ingests.push({id:source.id,baseline,items:structuredClone(args.p_items)});
      let created=0;
      for(const value of args.p_items){
        assert.deepEqual(Object.keys(value).sort(),['canonical_key','channel_ids','original_url','published_at','title']);
        assert.match(value.published_at,/^\d{4}-\d{2}-\d{2}$/);
        const key=source.university_id+':'+value.canonical_key;
        let record=notices.get(key);
        if(record){const ids=[...new Set([...record.item.channel_ids,...value.channel_ids])];record.item={...structuredClone(value),channel_ids:ids};}
        else {record={id:++nextNotice,university:source.university_id,item:structuredClone(value)};notices.set(key,record);
          if(!baseline){created++;pending.set(record.id,record);}}
      }
      Object.assign(state,{last_success_at:stamp(),last_checked_at:stamp(),last_error:null,retry_at:null,failure_count:0,
        etag:args.p_etag,last_modified:args.p_last_modified});return{data:created};
    },
    functions:{async invoke(name){assert.equal(name,'sync-topics');return{data:{ok:true,failed:0}};}},
  };
  const rankRows=rows=>runtime.navigationChanged?[...rows].reverse():rows;
  function kboardList(rows){
    let ranked=rankRows(rows);if(runtime.navigationChanged)ranked=[ranked[0],...ranked];
    return '<table><tbody>'+ranked.map((r,i)=>'<tr><td class="kboard-list-uid">'+(i?'1':'공지')+
      '</td><td class="kboard-list-title"><a href="?uid='+r.id+'&amp;mod=document&amp;pageid='+(runtime.navigationChanged?8:1)+
      '"><div>'+escape(r.title)+'<span class="kboard-comments-count">[2]</span></div></a><div class="kboard-mobile-contents">합성 작성자</div></td>'+
      '<td class="kboard-list-date">'+(r.clock?'12:34':r.date)+'</td></tr>').join('')+'</tbody></table>';
  }
  function igseList(){
    let rows=rankRows(data.igse);if(runtime.navigationChanged)rows=[rows[0],...rows];
    return '<table><thead><tr><th>번호</th><th>제목</th><th>등록일</th><th>조회수</th></tr></thead><tbody>'+rows.map((r,i)=>
      '<tr><td>'+(i?'1':'공지')+'</td><td><a href="index.asp?no='+(runtime.navigationChanged?500+i:1+i)+'&amp;mode=view&amp;IDX='+r.id+'&amp;p='+(runtime.navigationChanged?8:1)+'">'+escape(r.title)+
      '</a></td><td>'+(r.clock?'12:34':r.date)+'</td><td>1</td></tr>').join('')+'</tbody></table>';
  }
  function hugsList(){
    const rows=rankRows(data.hugs);
    return '<table class="tbl tc"><thead><tr><th>번호</th><th>분류</th><th>제목</th><th>작성자</th><th>등록일</th></tr></thead><tbody>'+rows.map(r=>
      '<tr><td>공지</td><td>일반</td><td><a href="#" onclick="fn_egov_inqire_notice(\''+r.id+'\');">'+escape(r.title)+'</a></td><td>합성 작성자</td><td>'+r.date+'</td></tr>').join('')+'</tbody></table>'+rows.map(r=>
      '<form id="subForm'+r.id+'" method="post" action="/site/board/selectBoardArticle.do;jsessionid=SYNTHETIC_GUEST_'+(runtime.navigationChanged?'B':'A')+'"><input name="bbsId" value="BBSMSTR_000000000062"><input name="nttId" value="'+r.id+'"></form>').join('');
  }
  function mirrorList(){
    const rows=data.cau.data.list.filter(r=>r.SECRET_YN==='N'&&r.LINK_URL_YN==='N');
    return '<table><thead><tr><th>제목</th><th>작성일</th></tr></thead><tbody>'+rows.map(r=>
      '<tr><td><a href="/cms/FR_CON/BoardView.do?MENU_ID=100&amp;SITE_NO=2&amp;BOARD_SEQ=4&amp;BBS_SEQ='+r.BBS_SEQ+'">'+escape(r.SUBJECT)+'</a></td><td>'+r.WRITE_DATE+'</td></tr>').join('')+'</tbody></table>';
  }
  function original(source,row){
    const wrong=source.id===ukp.id&&row.id===90004&&runtime.ukpFailure==='title';
    const title=wrong?'합성 다른 원문 제목':row.title;
    const body=source.id===igse.id?'<div class="boardType1View"><div class="btvHead">'+escape(title)+'<p class="name">'+row.date.replaceAll('-','.')+'<span>10</span></p></div></div>':
      '<div class="kboard-title"><h1>'+escape(title)+'</h1></div><div class="kboard-detail"><div class="detail-date"><span class="detail-name">작성일</span><span class="detail-value">'+row.date+' 12:34</span></div></div>';
    return '<html><head>'+'<meta name="robots" content="noindex">'+
      '</head><body>'+body+'<div>'+marker+'</div><a href="/download/synthetic.pdf">SYNTHETIC_ATTACHMENT_MUST_NOT_PERSIST</a></body></html>';
  }
  const fetcher=async(url,options={})=>{
    const parsed=new URL(url),host=parsed.hostname;
    assert.ok(!runtime.hosts.has(host),'same host list and original requests must be serialized');
    runtime.hosts.add(host);runtime.peak=Math.max(runtime.peak,++runtime.active);
    try {
      await new Promise(resolve=>setImmediate(resolve));
      assert.notEqual(parsed.pathname,'/robots.txt','default collection never requests robots.txt');
      const headers=new Headers(options.headers);assert.equal(headers.get('cookie'),null);
      const source=byUrl.get(url);
      if(!source){
        let parent, row;
        if(host==='ukp.ac.kr'&&parsed.searchParams.get('mod')==='document'){
          parent=[ukp,academic].find(s=>decodeURIComponent(new URL(s.url).pathname)===decodeURIComponent(parsed.pathname));
          row=(parent?.id===ukp.id?data.ukp:data.academic).find(r=>r.id===Number(parsed.searchParams.get('uid')));
        } else if(host==='www.igse.ac.kr'&&parsed.pathname==='/igsesquare/news/index.asp'){
          parent=igse;row=data.igse.find(r=>r.id===Number(parsed.searchParams.get('IDX')));
        }
        assert.ok(parent&&row,'unregistered request must never reach the network');
        assert.equal(options.method,'GET');assert.equal(options.redirect,'manual');assert.equal(headers.get('if-none-match'),null);
        requests.push({id:parent.id,kind:'original',item:row.id,url,method:options.method});
        if(parent.id===ukp.id&&row.id===90002&&runtime.ukpFailure==='unavailable')return new Response('',{status:503});
        if(parent.id===igse.id&&row.id===102&&runtime.igseBlocked)return new Response('',{status:403});
        return new Response(original(parent,row),{headers:{'content-type':'text/html; charset=utf-8','set-cookie':'synthetic_session=do-not-retain; Secure'}});
      }
      requests.push({id:source.id,kind:'list',url,method:options.method??'GET'});
      if(source.request){
        assert.equal(options.method,'POST');assert.deepEqual(Object.fromEntries(new URLSearchParams(options.body)),source.request.fields);
        assert.equal(new URLSearchParams(options.body).size,Object.keys(source.request.fields).length);
        assert.equal(headers.get('referer'),source.board_url);assert.equal(headers.get('origin'),new URL(source.board_url).origin);
        assert.equal(headers.get('x-requested-with'),'XMLHttpRequest');assert.equal(headers.get('if-none-match'),null);assert.equal(headers.get('if-modified-since'),null);
      }
      const etag='"'+source.id+'-'+(runtime.versions.get(source.id)??1)+'"';
      if(!source.request&&headers.get('if-none-match')===etag)return new Response(null,{status:304});
      let body,type='text/html; charset=utf-8';
      if(source.id===ukp.id)body=kboardList(data.ukp);
      else if(source.id===academic.id)body=kboardList(data.academic);
      else if(source.id===igse.id)body=igseList();
      else if(source.id===hugs.id)body=hugsList();
      else if(source.id===mirror.id)body=mirrorList();
      else if(source.id===cau.id){body=JSON.stringify(data.cau);type='application/json; charset=utf-8';}
      else {body='<rss version="2.0"><channel><item><title>합성 배경 공지</title><link>https://'+host+'/notice/1</link><pubDate>2026-12-14</pubDate></item></channel></rss>';type='application/rss+xml';}
      return new Response(body,{headers:{'content-type':type,etag,'last-modified':'Mon, 14 Dec 2026 00:00:00 GMT'}});
    } finally {runtime.active--;runtime.hosts.delete(host);}
  };
  return {sources,inventory,states,notices,pending,messages,requests,ingests,logs,data,runtime,ukp,academic,cau,mirror,igse,hugs,byChannel,
    db,fetcher,messaging:{async sendEach(batch){messages.push(...structuredClone(batch));return{responses:batch.map(()=>({success:true}))};}},
    wait:async()=>{},log:value=>logs.push(value)};
}

test('403-school simulation preserves transient baselines and silently rebuilds policy-blocked baselines after reapproval',async t=>{
  const network=globalThis.fetch;globalThis.fetch=()=>assert.fail('real network is forbidden in this simulation');t.after(()=>{globalThis.fetch=network;});
  const env=environment(), {runtime,states,ukp,academic,cau,mirror,igse,hugs}=env;
  const schools=new Set(env.sources.map(s=>s.university_id));
  assert.deepEqual([...schools].sort(),[...env.inventory.keys()].sort());
  assert.equal(schools.size,403);
  assert.equal([...env.inventory.values()].filter(s=>s.type==='대학원대학').length,44);
  assert.equal([...env.inventory.values()].filter(s=>s.type!=='대학원대학').length,359);
  assert.deepEqual(validateSources(env.sources),{sources:405,channels:405});
  const run=async()=>{const result=await runPipeline(env);assert.equal(runtime.leased,null);assert.equal(env.pending.size,0);return result;};
  const sent=()=>env.messages.length;
  const seenBy=id=>[...env.notices.values()].filter(r=>r.item.channel_ids.includes(id));
  const bump=(...sources)=>sources.forEach(s=>runtime.versions.set(s.id,(runtime.versions.get(s.id)??1)+1));
  const expire=(...sources)=>sources.forEach(s=>{states.get(s.id).retry_at=new Date(Date.now()-1).toISOString();});
  const checkpoint=source=>{const state=states.get(source.id);return{last_success_at:state.last_success_at,etag:state.etag,last_modified:state.last_modified};};
  const cleared={last_success_at:null,etag:null,last_modified:null};

  // One original succeeds before the second fails. No partial page reaches RPC.
  assert.deepEqual(await run(),{checked:404,queued:0,sent:0,failed:1});
  assert.equal(states.get(ukp.id).last_success_at,null);assert.equal(states.get(ukp.id).etag,null);
  assert.equal(states.get(ukp.id).last_error,'metadata_unavailable');
  assert.equal(states.get(ukp.id).active,true);
  assert.ok(!env.ingests.some(r=>r.id===ukp.id));assert.equal(seenBy(ukp.id).length,0);
  assert.deepEqual(env.requests.filter(r=>r.id===ukp.id&&r.kind==='original').map(r=>r.item),[90001,90002]);
  assert.ok(states.get(academic.id).last_success_at,'another board can finish after a transient original failure');
  assert.equal(sent(),0,'first successful pages establish baselines without notifying historical posts');
  assert.ok(runtime.peak>1&&runtime.peak<=6);
  runtime.ukpFailure=null;expire(ukp);
  assert.deepEqual(await run(),{checked:405,queued:0,sent:0,failed:0});
  assert.equal(seenBy(ukp.id).length,2);assert.equal(sent(),0);
  assert.equal(states.get(cau.id).etag,null);assert.equal(states.get(cau.id).last_modified,null);

  // A transient original failure after an established baseline must preserve
  // both validators as well as the last successful collection.
  const beforeUnavailable=checkpoint(ukp);
  assert.ok(Object.values(beforeUnavailable).every(Boolean));
  runtime.ukpFailure='unavailable';bump(ukp);env.ingests.length=0;
  assert.deepEqual(await run(),{checked:404,queued:0,sent:0,failed:1});
  assert.deepEqual(checkpoint(ukp),beforeUnavailable);assert.equal(states.get(ukp.id).active,true);
  assert.equal(states.get(ukp.id).last_error,'metadata_unavailable');
  assert.ok(!env.ingests.some(r=>r.id===ukp.id));

  // SQL treats robots_disallowed as retryable rather than deactivating/resetting
  // the source. Exercise that DB classification before this board's next poll.
  const beforeRobots=checkpoint(academic);
  await env.db.rpc('report_source_failure',{p_source_id:academic.id,p_reason:'robots_disallowed'});
  assert.equal(states.get(academic.id).active,true);assert.deepEqual(checkpoint(academic),beforeRobots);
  assert.ok(Date.parse(states.get(academic.id).retry_at)>Date.now());
  expire(ukp,academic);

  const prior=new Map([ukp,igse].map(s=>[s.id,checkpoint(s)]));
  assert.ok(Object.values(prior.get(igse.id)).every(Boolean));
  env.data.ukp.push({id:90003,title:'합성 일반 신규 셋',date:'2026-12-14',clock:true},{id:90004,title:'합성 일반 신규 넷',date:'2026-12-14',clock:true});
  env.data.academic.push({id:91002,title:'합성 학사 신규',date:'2026-12-14',clock:false});
  env.data.igse.push({id:102,title:'합성 대학원 신규',date:'2026-12-14',clock:true});
  env.data.hugs.push({id:102,title:'합성 한림 신규',date:'2026-12-14',clock:false});
  env.data.cau.data.list.unshift({...env.data.cau.data.list[0],BBS_SEQ:90003,SUBJECT:'합성 중앙 신규',WRITE_DATE:'2026.12.14'});
  env.data.cau.data.totalRecordCount=env.data.cau.data.list.length;
  bump(ukp,academic,igse,hugs,cau,mirror);runtime.ukpFailure='title';runtime.igseBlocked=true;
  env.ingests.length=0;env.requests.length=0;
  assert.deepEqual(await run(),{checked:403,queued:3,sent:3,failed:2});
  for(const source of [ukp,igse]){
    assert.ok(!env.ingests.some(r=>r.id===source.id));
  }
  assert.deepEqual(checkpoint(ukp),prior.get(ukp.id));
  assert.deepEqual(checkpoint(igse),cleared);assert.equal(states.get(igse.id).retry_at,null);
  assert.equal(states.get(ukp.id).last_error,'metadata_mismatch');assert.equal(states.get(igse.id).last_error,'blocked');
  assert.equal(states.get(ukp.id).active,true);assert.equal(states.get(igse.id).active,false);
  assert.equal(seenBy(ukp.id).length,2);assert.equal(seenBy(igse.id).length,1);
  assert.ok(env.messages.some(m=>m.topic==='univ_'+academic.id));
  assert.ok(env.messages.some(m=>m.topic==='univ_'+hugs.id));
  const combined=env.messages.find(m=>m.condition);assert.ok(combined);
  assert.deepEqual(new Set([...combined.condition.matchAll(/'univ_([^']+)'/g)].map(m=>m[1])),new Set([cau.id,mirror.id]));
  assert.equal(combined.topic,undefined);

  // Clearing the server's policy restriction only permits the transient failure
  // to recover after backoff. The blocked source stays inactive with cleared
  // validators/baseline and no list or original requests.
  runtime.ukpFailure=null;runtime.igseBlocked=false;expire(ukp);
  env.requests.length=0;env.ingests.length=0;
  assert.deepEqual(await run(),{checked:404,queued:2,sent:2,failed:0});
  assert.equal(seenBy(ukp.id).length,4);assert.equal(seenBy(igse.id).length,1);assert.equal(sent(),5);
  assert.equal(env.messages.filter(m=>m.topic==='univ_'+ukp.id).length,2);
  assert.equal(env.messages.filter(m=>m.topic==='univ_'+igse.id).length,0);
  assert.notEqual(states.get(ukp.id).last_success_at,prior.get(ukp.id).last_success_at);
  assert.equal(states.get(ukp.id).active,true);
  assert.equal(states.get(igse.id).active,false);assert.equal(states.get(igse.id).last_error,'blocked');
  assert.deepEqual(checkpoint(igse),cleared);assert.equal(states.get(igse.id).retry_at,null);
  assert.ok(!env.requests.some(r=>r.id===igse.id));assert.ok(!env.ingests.some(r=>r.id===igse.id));

  // Explicitly simulate an operator's review and reapproval in this in-memory
  // database. Its first successful snapshot establishes a silent new baseline,
  // including posts that appeared while this source was blocked.
  Object.assign(states.get(igse.id),{active:true,last_error:null,retry_at:null});
  env.requests.length=0;env.ingests.length=0;
  assert.deepEqual(await run(),{checked:405,queued:0,sent:0,failed:0});
  assert.equal(seenBy(igse.id).length,2);assert.equal(sent(),5);
  assert.equal(env.messages.filter(m=>m.topic==='univ_'+igse.id).length,0);
  assert.equal(env.ingests.find(r=>r.id===igse.id).baseline,true);
  assert.ok(Object.values(checkpoint(igse)).every(Boolean));
  assert.ok(env.requests.some(r=>r.id===igse.id&&r.kind==='original'));

  // Only an article first observed after the rebuilt baseline can notify.
  env.data.igse.push({id:103,title:'합성 재승인 이후 신규',date:'2026-12-14',clock:true});bump(igse);
  env.ingests.length=0;
  assert.deepEqual(await run(),{checked:405,queued:1,sent:1,failed:0});
  assert.equal(seenBy(igse.id).length,3);assert.equal(sent(),6);
  assert.equal(env.ingests.find(r=>r.id===igse.id).baseline,false);
  const igseMessages=env.messages.filter(m=>m.topic==='univ_'+igse.id);assert.equal(igseMessages.length,1);
  const notifiedIgse=[...env.notices.values()].find(r=>String(r.id)===igseMessages[0].data.notice_id);
  assert.equal(new URL(notifiedIgse.item.original_url).searchParams.get('IDX'),'103');

  const count=env.notices.size;
  runtime.navigationChanged=true;env.data.cau.data.list.reverse();bump(ukp,academic,igse,hugs,mirror);
  env.ingests.length=0;
  assert.deepEqual(await run(),{checked:405,queued:0,sent:0,failed:0});
  assert.equal(env.notices.size,count);assert.equal(sent(),6);
  assert.ok(env.ingests.find(r=>r.id===ukp.id).items.every(r=>new URL(r.original_url).searchParams.get('pageid')==='8'));
  assert.ok(env.ingests.find(r=>r.id===igse.id).items.every(r=>new URL(r.original_url).searchParams.get('p')==='8'&&Number(new URL(r.original_url).searchParams.get('no'))>=500));
  assert.ok(env.ingests.find(r=>r.id===hugs.id).items.every(r=>!r.original_url.includes('jsessionid')&&new URL(r.original_url).pathname==='/site/board/selectBoardArticle.do'));
  assert.deepEqual(await run(),{checked:405,queued:0,sent:0,failed:0});assert.equal(sent(),6);
  assert.equal(runtime.leases,runtime.releases);
  for(const message of env.messages){
    const record=[...env.notices.values()].find(r=>String(r.id)===message.data.notice_id);assert.ok(record);
    assert.ok(record.item.channel_ids.every(id=>env.byChannel.get(id).university===record.university));
    assert.ok(message.notification.title.startsWith(record.university));
    const expected=record.item.channel_ids.map(id=>'univ_'+id);
    if(expected.length===1)assert.equal(message.topic,expected[0]);
    else assert.deepEqual(new Set([...message.condition.matchAll(/'([^']+)'/g)].map(m=>m[1])),new Set(expected));
  }
  const persisted=JSON.stringify({notices:[...env.notices.values()],logs:env.logs,messages:env.messages});
  for(const forbidden of [marker,'SYNTHETIC_PRIVATE_MUST_NOT_PERSIST','SYNTHETIC_EXTERNAL_MUST_NOT_PERSIST','SYNTHETIC_ATTACHMENT_MUST_NOT_PERSIST','synthetic_session','REMARK'])assert.ok(!persisted.includes(forbidden));
});
