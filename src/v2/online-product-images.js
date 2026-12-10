const endpoint = 'https://search.openfoodfacts.org/search';
export const photoLicense = 'https://creativecommons.org/licenses/by-sa/3.0/';
const oneDay = 86_400_000;
const keyPrefix = 'mi-compra-online-product-photos:v1:';
const fields = ['code','product_name_es','product_name','brands','quantity','image_front_small_url','images'];

function plain(value) {
  return typeof value === 'string' ? value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'')
    .replace(/[,](?=\d)/gu,'.').replace(/[^\p{L}\d.]+/gu,' ').trim().replace(/\s+/gu,' ') : '';
}
const measurement = /(?:^|\s)(\d+(?:\.\d+)?)\s*(ml|cl|l|g|gr|kg|oz|lb)(?=$|\s)/gu;
function signature(text) {
  return [...plain(text).matchAll(measurement)].map(([,n,unit]) => {
    const factor={kg:1000,g:1,gr:1,l:1000,cl:10,ml:1,oz:1,lb:1}[unit];
    return Number(n)*factor+':'+({kg:'g',g:'g',gr:'g',l:'ml',cl:'ml',ml:'ml',oz:'oz',lb:'lb'})[unit];
  });
}
function words(text) {
  return plain(text).replace(measurement,' ').replace(/\s+/gu,' ').trim().split(' ').filter(Boolean);
}
export function onlineProductQuery(name) {
  if (typeof name !== 'string' || name.length>90 || !/^[\p{L}\p{M}\d .,'’()+-]+$/u.test(name.trim())) return '';
  const normalized=plain(name);
  return (normalized.match(/\p{L}{3,}/gu) || []).length>=1 ? normalized : '';
}
function canSearch(tokens,sizes) {
  return tokens.length>=2 || (tokens.length===1 && tokens[0].length>=4 && sizes.length>0);
}
function providerQuery(name) {
  const tokens=words(name).map(x=>x.replace(/[^\p{L}0-9]/gu,'')).filter(Boolean);
  const main=tokens.join(' ');
  return tokens.length>=3 ? [...new Set([main,tokens.slice(0,-1).join(' '),tokens.slice(1).join(' ')])].map(s=>'"'+s+'"').join(' OR ') : main;
}
function safeResult(row) {
  const code=String(row?.code || '');
  if (!/^\d{8,14}$/u.test(code)) return null;
  const title=[row.product_name_es,row.product_name,row.title].find(x=>typeof x==='string' && x.trim());
  if(!title || title.length>180) return null;
  try {
    const u=new URL(row.image_front_small_url || row.src);
    const folder=code.length>=13 ? [code.slice(0,3),code.slice(3,6),code.slice(6,9),code.slice(9)].join('/') : code;
    const stem='/images/products/'+folder+'/';
    if(u.origin!=='https://images.openfoodfacts.org'||u.username||u.password||u.search||u.hash||
       !u.pathname.startsWith(stem) || !/^front(?:_[a-z]{2,8})?\.\d+\.(?:100|200|400)\.jpg$/u.test(u.pathname.slice(stem.length))) return null;
    const lang=u.pathname.slice(stem.length).match(/^front_([a-z]+)\./u)?.[1];
    const photoId=row.images?.selected?.front?.[lang]?.imgid;
    const creator=row.images?.uploaded?.[photoId]?.uploader ?? row.creator;
    return {code,title,src:u.href,creator:typeof creator==='string'?creator.slice(0,100):'Colaboradores de Open Food Facts',
      source:'https://world.openfoodfacts.org/product/'+code,kind:'online'};
  } catch { return null; }
}
export function bestOnlinePhoto(name,hits) {
  const query=onlineProductQuery(name);
  if (!query || !Array.isArray(hits)) return null;
  const qWords=words(query), qSize=signature(query);
  if(!canSearch(qWords,qSize)) return null;
  const candidates=new Map();
  for(const row of hits.slice(0,10)) {
    const result=safeResult(row);
    if(!result) continue;
    const brands=(Array.isArray(row.brands)?row.brands:typeof row.brands==='string'?row.brands.split(','):[])
      .filter(x=>typeof x==='string').map(x=>words(x.replace(/^\w{2}:/u,''))).filter(x=>x.length);
    const declaredSize = signature(row.quantity);
    const labelSizes = [...signature(row.product_name), ...signature(row.product_name_es)];
    if(qSize.some(x=>!(declaredSize.length ? declaredSize : labelSizes).includes(x)) ||
       (qSize.length && labelSizes.some(size=>!qSize.includes(size)))) continue;
    let score=0, matchedTitle='';
    for (const label of [row.product_name_es,row.product_name]) {
      const titleTokens=words(label);
      if(!titleTokens.length) continue;
      const exactName=titleTokens.join(' ')===qWords.join(' ');
      const exactWithBrand=brands.some(brand=>[...titleTokens,...brand].sort().join(' ')===qWords.slice().sort().join(' ') ||
        (brand.every(w=>titleTokens.includes(w)&&qWords.includes(w)) && titleTokens.slice().sort().join(' ')===qWords.slice().sort().join(' ')));
      // Brandless variants with several hits remain ambiguous. Exact name + size
      // or brand gets priority but never permits contradictory presentation words.
      if(exactName || exactWithBrand) {
        const rank=5+(exactWithBrand?3:0)+(qSize.length?2:0);
        if(rank>score){score=rank;matchedTitle=label;}
      }
    }
    if(!score) continue;
    const prev=candidates.get(result.code);
    if(!prev || prev.score<score) candidates.set(result.code,{result:{...result,title:matchedTitle},score});
  }
  const ordered=[...candidates.values()].sort((a,b)=>b.score-a.score);
  if(!ordered.length || (ordered[1] && ordered[0].score===ordered[1].score)) return null;
  return ordered[0].result;
}

export function createOnlinePhotos({storage,fetcher=globalThis.fetch,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,indexedLookup=null}={}) {
  const cache=new Map(), requests=new Map(), pending=new Map();
  let nextRequest=0, timer=null, draining=false;
  const maxPending=24;
  const queueLifetime=5*60_000;
  function key(user){return keyPrefix+encodeURIComponent(user);}
  function getState(user) {
    if(!user) return {allow:false,records:new Map()};
    if(!cache.has(user)) {
      let v;
      try {v=JSON.parse(storage?.getItem(key(user))??'{}');} catch {}
      const entries=(Array.isArray(v?.records)?v.records.slice(-160):[]).filter(entry=>Array.isArray(entry)&&typeof entry[0]==='string'&&entry[1]&&Number.isFinite(entry[1].until)&&entry[1].until>now());
      cache.set(user,{allow:v?.allow===true,records:new Map(entries)});
    }
    return cache.get(user);
  }
  function write(user,state) {
    try {
      if (!storage) return false;
      storage.setItem(key(user),JSON.stringify({allow:state.allow,records:[...state.records]}));
      return true;
    } catch {return false;}
  }
  function get(user,name) {
    const state=getState(user), record=state.records.get(onlineProductQuery(name));
    return state.allow && record?.until>now() && record.result ? safeResult(record.result) : null;
  }
  async function search(user,name,enabledHere,avoid=()=>false) {
    const query=onlineProductQuery(name);
    const state=getState(user);
    if(!query || !canSearch(words(query),signature(query)) || !state.allow || !enabledHere() || avoid() || globalThis.navigator?.onLine===false) return 'skipped';
    const cached=state.records.get(query);
    if(cached?.until>now()) return get(user,name)?'found':'no-match';
    const token=JSON.stringify([user,query]);
    if(requests.has(token)||now()<nextRequest) return 'busy';
    const controller=new AbortController();
    requests.set(token,{user,controller}); nextRequest=now()+8500;
    const timeout=setTimer(()=>controller.abort(),6500);
    try {
      // The same-origin index is a passive reference list: it receives no query.
      // Do not auto-apply a match if the name has too many plausible candidates.
      let indexResult=null;
      if(indexedLookup) {
        const hits=await Promise.resolve(indexedLookup(name)).catch(()=>[]);
        if(controller.signal.aborted||!state.allow||!enabledHere()||avoid())return 'skipped';
        if(Array.isArray(hits)&&hits.length<=10)indexResult=bestOnlinePhoto(name,hits);
      }
      const response=indexResult ? null : await fetcher(endpoint,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal,
        headers:{'Content-Type':'application/json','X-User-Agent':'MiCompra/2.3.5 (https://mi-compra-d9717.web.app)'},
        body:JSON.stringify({q:providerQuery(query),langs:['es','en'],page_size:8,boost_phrase:true,fields})});
      if(response?.status===429||response?.status===503)nextRequest=Math.max(nextRequest,now()+60_000);
      if(response&&!response.ok)return 'unavailable';
      const json=response?await response.json():null;
      if(response&&(!Array.isArray(json?.hits)||json.timed_out))return 'unavailable';
      if(controller.signal.aborted||!state.allow||!enabledHere()||avoid()) return 'skipped';
      const result=indexResult??bestOnlinePhoto(name,json.hits);
      state.records.delete(query);
      state.records.set(query,{result,until:now()+(result?30:1)*oneDay});
      if(state.records.size>160) state.records.delete(state.records.keys().next().value);
      write(user,state);
      return result?'found':'no-match';
    } catch {return controller.signal.aborted?'skipped':'unavailable';}
    finally {clearTimer(timeout);requests.delete(token);}
  }
  function schedule() {
    if (timer!==null || draining || !pending.size) return;
    timer=setTimer(()=>{
      timer=null;
      void drain();
    },Math.max(0,nextRequest-now()));
  }
  async function drain() {
    if(draining) return;
    draining=true;
    try {
      for (const [token, job] of pending) {
        if(job.until<=now() || !getState(job.user).allow || !job.active()) {
          pending.delete(token);
          job.finish('skipped');
          continue;
        }
        if(now()<nextRequest) break;
        pending.delete(token);
        let status;
        try {status=await search(job.user,job.name,job.active);} catch {status='unavailable';}
        job.finish(status);
        break;
      }
    } finally {
      draining=false;
      schedule();
    }
  }
  function enqueue(user,name,active) {
    const query=onlineProductQuery(name);
    if(!getState(user).allow || !query || !canSearch(words(query),signature(query)) || !active()) return Promise.resolve('skipped');
    const token=JSON.stringify([user,query]);
    if(pending.has(token)) {
      const job=pending.get(token);
      // The most recent saved instance of this name is the one that should be checked.
      job.active=active;
      return job.promise;
    }
    if(requests.has(token) || pending.size>=maxPending) return Promise.resolve('busy');
    let finish;
    const promise=new Promise(resolve=>{finish=resolve;});
    pending.set(token,{user,name,active,until:now()+queueLifetime,finish,promise});
    schedule();
    return promise;
  }
  function cancelPending(user) {
    for(const [token,job] of pending) if(job.user===user){pending.delete(token);job.finish('skipped');}
    for(const request of requests.values()) if(request.user===user) request.controller.abort();
    if(!pending.size && timer!==null){clearTimer(timer);timer=null;}
  }
  return {get,search,enqueue,cancelPending,
    isEnabled:user=>getState(user).allow,
    setEnabled(user,allow){
      if(!user)return false;
      const state=getState(user);
      state.allow=Boolean(allow);
      if(!allow){state.records.clear();cancelPending(user);}
      return write(user,state);
    },
    forget(user,name){
      if(!user)return;
      const state=getState(user);
      state.records.set(onlineProductQuery(name),{result:null,until:now()+oneDay});
      if(state.records.size>160) state.records.delete(state.records.keys().next().value);
      write(user,state);
    }
  };
}
