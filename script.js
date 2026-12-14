
"use strict";
var $=function(id){return document.getElementById(id)};
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
var SECTIONS=["docs","blog","products","guides","news","support","private","admin","checkout","archive"];
var graph=[],byUrl={};
function buildGraph(){
  var rnd=mulberry32(81081);graph=[];byUrl={};
  function add(url,title){var p={id:graph.length,url:url,title:title,links:[],status:200,latency:40+Math.floor(rnd()*260),robots:false,redirectTo:null};graph.push(p);byUrl[url]=p;return p}
  add("sim://atlas.example/","Home");
  for(var i=1;i<240;i++){
    var sec=SECTIONS[Math.floor(rnd()*SECTIONS.length)];
    var p=add("sim://atlas.example/"+sec+"/page-"+i,sec+" page "+i);
    p.robots=(sec==="private"||sec==="admin"||sec==="checkout");
    var r=rnd();
    if(r<0.07)p.status=404;else if(r<0.11)p.status=500;else if(r<0.16)p.status=301;
    if(rnd()<0.10)p.latency=900+Math.floor(rnd()*1600); /* slow pages */
  }
  graph.forEach(function(p,i){
    var n=2+Math.floor(rnd()*6),seen={};
    for(var k=0;k<n;k++){
      /* bias links forward + some back-links so BFS depth grows but cycles exist */
      var t=rnd()<0.72?Math.min(239,i+1+Math.floor(rnd()*38)):Math.floor(rnd()*240);
      if(t!==i&&!seen[t]){seen[t]=1;p.links.push(t)}
    }
    if(p.status===301)p.redirectTo=Math.floor(rnd()*240);
  });
  /* home links into every section so the crawl can fan out */
  graph[0].links=[1,5,9,14,20,27,35,44,54,65,80,100];
}
buildGraph();

var S=null,timer=null;
function freshState(cfg){
  return {cfg:cfg,running:false,paused:false,done:false,simMs:0,queue:[],queued:{},visited:{},
    workers:[],results:[],history:[],nextStartAt:0,lastSample:0,lastDone:0,
    stats:{fetched:0,ok:0,errors:0,redirects:0,robotsBlocked:0,depthSkipped:0,duplicates:0,discovered:0}};
}
function makeWorkers(n){var w=[];for(var i=0;i<n;i++)w.push({id:i+1,busy:false,page:null,finishAt:0,startedAt:0,done:0});return w}
function enqueue(page,depth,from){
  if(S.visited[page.id]||S.queued[page.id]){S.stats.duplicates++;return false}
  if(depth>S.cfg.depth){S.stats.depthSkipped++;return false}
  if(page.robots&&S.cfg.respect){
    S.visited[page.id]=1;S.stats.robotsBlocked++;
    S.results.push({url:page.url,status:"ROBOTS",depth:depth,worker:"—",latency:0,links:0});
    return false;
  }
  S.queued[page.id]=1;S.queue.push({id:page.id,depth:depth,from:from});S.stats.discovered++;return true;
}
function validate(){
  var seed=$("seed").value.trim(),w=Number($("workers").value),d=Number($("depth").value),
      m=Number($("maxPages").value),rate=Number($("rate").value);
  if(!byUrl[seed])return{error:"Seed page not found in the simulated graph. Use sim://atlas.example/ or another generated sim:// URL (see results/queue for examples)."};
  if(!Number.isInteger(w)||w<1||w>16)return{error:"Workers must be a whole number between 1 and 16."};
  if(!Number.isInteger(d)||d<0||d>10)return{error:"Depth limit must be a whole number between 0 and 10."};
  if(!Number.isInteger(m)||m<1||m>240)return{error:"Max pages must be a whole number between 1 and 240."};
  if(!isFinite(rate)||rate<1||rate>100)return{error:"Rate limit must be between 1 and 100 starts per simulated second."};
  return{cfg:{seed:seed,workers:w,depth:d,maxPages:m,rate:rate,respect:$("respect").checked}};
}
function showError(t){var e=$("error");e.textContent=t||"";e.style.display=t?"block":"none"}
function start(){
  var v=validate();if(v.error){showError(v.error);return false}
  showError("");stopTimer();
  S=freshState(v.cfg);S.workers=makeWorkers(v.cfg.workers);S.running=true;
  enqueue(byUrl[v.cfg.seed],0,null);
  try{localStorage.setItem("tousi81-settings",JSON.stringify(v.cfg))}catch(e){}
  $("msg").textContent="Crawling simulated graph with "+v.cfg.workers+" workers…";
  timer=setInterval(function(){advance(120)},60);
  render();return true;
}
function pause(){
  if(!S||S.done)return false;
  S.paused=!S.paused;$("pauseBtn").textContent=S.paused?"Resume":"Pause";
  $("msg").textContent=S.paused?"Paused. Worker state is frozen.":"Resumed.";render();return true;
}
function stopTimer(){if(timer){clearInterval(timer);timer=null}}
function reset(){
  stopTimer();var v=validate();
  S=freshState(v.cfg||{seed:"sim://atlas.example/",workers:6,depth:4,maxPages:160,rate:24,respect:true});
  S.workers=makeWorkers(S.cfg.workers);$("msg").textContent="Reset. Ready to crawl.";showError("");render();
}
function complete(w){
  var page=w.page,item=w.item;w.busy=false;w.page=null;w.done++;
  S.stats.fetched++;
  var linksFound=0;
  if(page.status===200){S.stats.ok++;linksFound=page.links.length;
    if(S.stats.fetched<S.cfg.maxPages)page.links.forEach(function(id){enqueue(graph[id],item.depth+1,page.url)});
  }else if(page.status===301){S.stats.redirects++;linksFound=1;
    if(S.stats.fetched<S.cfg.maxPages&&page.redirectTo!==null)enqueue(graph[page.redirectTo],item.depth+1,page.url);
  }else{S.stats.errors++}
  S.results.push({url:page.url,status:String(page.status),depth:item.depth,worker:"W"+w.id,latency:page.latency,links:linksFound});
}
function advance(ms){
  if(!S||S.paused||S.done)return;
  var target=S.simMs+ms,guard=0;
  while(S.simMs<target&&guard++<10000){
    /* dispatch idle workers, honouring the rate limit */
    var dispatched=false;
    for(var i=0;i<S.workers.length;i++){
      var w=S.workers[i];
      if(w.busy||!S.queue.length)continue;
      if(S.stats.fetched+busyCount()>=S.cfg.maxPages)break;
      if(S.simMs<S.nextStartAt)break;
      var item=S.queue.shift();delete S.queued[item.id];S.visited[item.id]=1;
      w.busy=true;w.page=graph[item.id];w.item=item;w.startedAt=S.simMs;w.finishAt=S.simMs+graph[item.id].latency;
      S.nextStartAt=S.simMs+(1000/S.cfg.rate);dispatched=true;
    }
    var busy=S.workers.filter(function(x){return x.busy});
    if(!busy.length){
      if(!S.queue.length||S.stats.fetched>=S.cfg.maxPages){finish();break}
      S.simMs=Math.min(target,Math.max(S.simMs+1,S.nextStartAt));continue;
    }
    var nextFinish=Math.min.apply(null,busy.map(function(x){return x.finishAt}));
    var stepTo=Math.min(target,Math.max(nextFinish,S.simMs+ (dispatched?0:1)));
    /* if rate-limit window opens before next finish and a worker is idle, wake then */
    if(S.queue.length&&busy.length<S.workers.length&&S.nextStartAt>S.simMs&&S.nextStartAt<stepTo)stepTo=S.nextStartAt;
    S.simMs=stepTo;
    S.workers.forEach(function(x){if(x.busy&&x.finishAt<=S.simMs)complete(x)});
    if(S.simMs-S.lastSample>=250){
      var dt=(S.simMs-S.lastSample)/1000;
      S.history.push({t:S.simMs,pps:(S.stats.fetched-S.lastDone)/dt,q:S.queue.length});
      if(S.history.length>160)S.history.shift();
      S.lastSample=S.simMs;S.lastDone=S.stats.fetched;
    }
    if(!S.queue.length&&!busyCount()){finish();break}
    if(S.stats.fetched>=S.cfg.maxPages&&!busyCount()){finish();break}
  }
  render();
}
function busyCount(){return S.workers.filter(function(w){return w.busy}).length}
function finish(){
  if(S.done)return;S.done=true;S.running=false;stopTimer();
  S.history.push({t:S.simMs,pps:0,q:S.queue.length});
  $("msg").textContent="Crawl finished: "+S.stats.fetched+" pages fetched, "+S.stats.robotsBlocked+" robots-blocked, in "+(S.simMs/1000).toFixed(1)+" simulated seconds.";
  try{localStorage.setItem("tousi81-last-run",JSON.stringify({fetched:S.stats.fetched,ok:S.stats.ok,errors:S.stats.errors,robotsBlocked:S.stats.robotsBlocked,simMs:S.simMs}))}catch(e){}
  render();
}
function pagesPerSec(){return S.simMs>0?(S.stats.fetched/(S.simMs/1000)):0}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function render(){
  if(!S)return;
  var st=[["Fetched",S.stats.fetched],["200 OK",S.stats.ok],["Errors 404/500",S.stats.errors],["Redirects 301",S.stats.redirects],
    ["Robots blocked",S.stats.robotsBlocked],["In queue",S.queue.length],["Busy workers",busyCount()+" / "+S.workers.length],
    ["Pages / sim-sec",pagesPerSec().toFixed(1)],["Sim time",(S.simMs/1000).toFixed(1)+"s"],["Duplicates skipped",S.stats.duplicates],
    ["Depth skipped",S.stats.depthSkipped],["Discovered",S.stats.discovered]];
  $("stats").innerHTML=st.map(function(x){return '<div class="stat"><b>'+x[1]+"</b><span>"+x[0]+"</span></div>"}).join("");
  $("workerGrid").innerHTML=S.workers.map(function(w){
    var pct=w.busy?Math.min(100,Math.round(100*(S.simMs-w.startedAt)/Math.max(1,w.finishAt-w.startedAt))):0;
    return '<div class="worker'+(w.busy?" busy":"")+'"><span class="dot"></span><strong>Worker '+w.id+"</strong> · "+(w.busy?"BUSY":"IDLE")+"<br>"+
      (w.busy?esc(w.page.url)+"<br>depth "+w.item.depth+" · "+w.page.latency+"ms":"waiting for work")+
      "<br>completed: "+w.done+'<div class="bar"><i style="width:'+pct+'%"></i></div></div>';
  }).join("");
  $("queue").innerHTML=S.queue.length?S.queue.slice(0,14).map(function(q,i){return (i+1)+". [d"+q.depth+"] "+esc(graph[q.id].url)}).join("<br>")+(S.queue.length>14?"<br>… +"+(S.queue.length-14)+" more":""):"Queue is empty.";
  var f=$("filter").value,q=$("search").value.trim().toLowerCase();
  var rows=S.results.filter(function(r){return(!f||r.status===f)&&(!q||r.url.toLowerCase().indexOf(q)>-1)});
  $("results").innerHTML=rows.map(function(r,i){return "<tr><td>"+(i+1)+"</td><td>"+esc(r.url)+'</td><td><span class="pill s'+r.status+'">'+r.status+"</span></td><td>"+r.depth+"</td><td>"+r.worker+"</td><td>"+(r.latency?r.latency+"ms":"—")+"</td><td>"+r.links+"</td></tr>"}).join("")||'<tr><td colspan="7">No results yet — start a crawl.</td></tr>';
  $("pauseBtn").disabled=!S.running||S.done;
  drawChart();
}
function drawChart(){
  var c=$("chart");if(!c||!c.getContext)return;var x=c.getContext("2d");if(!x)return;
  var W=c.width,H=c.height;x.clearRect(0,0,W,H);
  x.strokeStyle="#2a3a2f";x.lineWidth=1;
  for(var g=1;g<5;g++){x.beginPath();x.moveTo(44,H*g/5);x.lineTo(W-12,H*g/5);x.stroke()}
  if(!S.history.length){x.fillStyle="#93a897";x.font="14px monospace";x.fillText("Start a crawl to see throughput",54,H/2);return}
  var maxP=Math.max(5,Math.max.apply(null,S.history.map(function(h){return h.pps})));
  var maxQ=Math.max(5,Math.max.apply(null,S.history.map(function(h){return h.q})));
  function line(key,max,color){x.strokeStyle=color;x.lineWidth=2.5;x.beginPath();
    S.history.forEach(function(h,i){var px=44+(W-64)*(S.history.length===1?0:i/(S.history.length-1)),py=H-24-(H-48)*(h[key]/max);
      i?x.lineTo(px,py):x.moveTo(px,py)});x.stroke()}
  line("pps",maxP,"#f2b33d");line("q",maxQ,"#35c48d");
  x.fillStyle="#f2b33d";x.font="12px monospace";x.fillText("max "+maxP.toFixed(1)+" p/s",48,18);
  x.fillStyle="#35c48d";x.fillText("max queue "+maxQ,180,18);
}
var robotsCount=graph.filter(function(p){return p.robots}).length;
var slowCount=graph.filter(function(p){return p.latency>=900}).length;
$("graphInfo").innerHTML=graph.length+" generated pages · "+graph.reduce(function(a,p){return a+p.links.length},0)+" links<br>"+
  robotsCount+" robots-disallowed · "+slowCount+" slow pages (900ms+)<br>"+
  graph.filter(function(p){return p.status!==200}).length+" non-200 pages (301/404/500)<br>Seed example: sim://atlas.example/docs/page-3";
try{var saved=JSON.parse(localStorage.getItem("tousi81-settings")||"null");
  if(saved){$("seed").value=saved.seed;$("workers").value=saved.workers;$("depth").value=saved.depth;$("maxPages").value=saved.maxPages;$("rate").value=saved.rate;$("respect").checked=!!saved.respect}}catch(e){}
$("startBtn").addEventListener("click",start);
$("pauseBtn").addEventListener("click",pause);
$("resetBtn").addEventListener("click",reset);
$("filter").addEventListener("change",render);
$("search").addEventListener("input",render);
reset();
window.CrawlerSim={graph:graph,start:start,pause:pause,reset:reset,advance:advance,validate:validate,
  getState:function(){return S}};
