"use strict";
let mediaScenes=[],mediaBusy=false,mediaVersion=0,sceneCreditURL=null,lastScene=-1,mediaAbort=null,mediaSearchCache=new Map(),transitionFrame=null,transitionStart=null,preparedScene=-1,playRetryAt=-Infinity;
function mediaSignal(ms){const timeout=AbortSignal.timeout(ms);return mediaAbort?AbortSignal.any([timeout,mediaAbort.signal]):timeout}
function cancelled(){return mediaAbort?.signal.aborted===true}
const risky=/вибух|обстріл|бомб|терор|теракт|збро|ракет|дрон|бойов|фронт|боєприп|вбив|загину|загиб|розстріл|штурм|напад|атака|weapon|attack|missile|drone|shooting|bomb|military|killed|terror/i;
const mappings=[[/зеленськ|зеленськ/i,"Volodymyr Zelenskyy"],[/нов[аої] зеланд/i,"New Zealand"],[/австралі/i,"Australia Sydney"],[/нов(ий|ого|оріч)|салют|феєрверк/i,"New Year celebration"],[/україн/i,"Ukraine"],[/польщ|польськ/i,"Poland"],[/німеччин|німецьк/i,"Germany"],[/франці|француз/i,"France"],[/сша|американ|трамп/i,"United States"],[/кита[йю]|китайськ/i,"China"],[/євросоюз|європейськ/i,"European Union"],[/економ|ринк|бірж|акці|нафт/i,"stock exchange economy"],[/зимов|сніг/i,"winter"],[/виплат|пенсі|соціальн/i,"public services"],[/кіно|фільм/i,"cinema"],[/медицин|лікарн/i,"hospital"],[/виставк|музе/i,"museum"],[/освіт|університет/i,"university"]];
const stopWords=new Set("про для було була були буде свою свого після перед також цього сьогодні повідомив повідомила повідомляє заявив заявила який яка яких через щодо разом такий таке вони його вона ними яких нового новини Україна України Next Update вітаємо рік року день".toLowerCase().split(" "));
const topics=[
 {rx:/полон|невол|повернул.{0,30}захисник/i,queries:["Ukraine prisoner exchange","Ukrainian prisoners return home","Ukraine detainee release"],anchors:[["ukrain","україн"],["prisoner","detainee","exchange","полон","обмін","невол"]]},
 {rx:/тимчасов.{0,30}захист|біженц|міграц/i,queries:["Ukrainian refugees United States","Ukraine temporary protected status","Ukrainian refugees"],anchors:[["ukrain","україн"],["refugee","immigra","protected status","біжен","міграц"]]},
 {rx:/бюро розслідувань|сухачов|ДБР/i,queries:["State Bureau of Investigation Ukraine","Oleksiy Sukhachov","Державне бюро розслідувань"],anchors:[["state bureau of investigation","sukhachov","державне бюро розслідувань","сухачов"]]},
 {rx:/перемир|припинення вогню/i,queries:["Ukraine peace negotiations","Ukraine ceasefire diplomacy"],anchors:[["ukrain","україн"],["peace","diplomac","ceasefire","перемир","мирн","переговор"]]},
 {rx:/зеленськ/i,queries:["Volodymyr Zelenskyy speech","Volodymyr Zelenskyy interview","Володимир Зеленський"],anchors:[["zelensky","zelenski","zelenskyy","zełenski","зеленськ","зеленск"]]},
 {rx:/путін/i,queries:["Vladimir Putin speech","Vladimir Putin interview","Володимир Путін"],anchors:[["putin","путін","путин"]]},
 {rx:/токаєв|токаев/i,queries:["Kassym Jomart Tokayev speech","Tokayev Kazakhstan press conference"],anchors:[["tokayev","токаєв","токаев"]]},
 {rx:/навроцьк/i,queries:["Karol Nawrocki speech","Karol Nawrocki"],anchors:[["nawrocki","навроцьк"]]},
 {rx:/трамп/i,queries:["Donald Trump speech","Donald Trump press conference"],anchors:[["trump","трамп"]]},
 {rx:/вибор|голосуван/i,queries:["election voting polling station","ballot box election"],anchors:[["election","voting","ballot","polling","вибор","голосуван"]]},
 {rx:/парламент|депутат/i,queries:["parliament plenary session","parliament debate"],anchors:[["parliament","legislature","parlament","парламент","депутат"]]},
 {rx:/нов(ий|ого|оріч)|салют|феєрверк/i,queries:["Ukraine New Year celebration","Ukraine New Year fireworks"],anchors:[["ukrain","kyiv","україн","київ"],["new year","celebration","firework","новоріч","новий рік"]]}
];
// Country-level context is a fallback, not proof that the footage depicts the reported event.
// Names are search aliases for archival footage, not assertions about current office holders.
const countries=[
 [/україн|київ|києв|зеленськ|верховн.{0,8}рад/i,"Ukraine",["ukrain","україн","kyiv","kiev","київ","києв"],["Volodymyr Zelenskyy",["zelensky","zelenski","zełenski","зеленськ","зеленск"]]],
 [/польщ|польськ|варшав|навроцьк|туск/i,"Poland",["poland","polish","polska","warsaw","warszaw","польщ","польськ","варшав"],["Karol Nawrocki",["nawrocki","навроцьк"]]],
 [/німеччин|німецьк|берлін|мерц|бундестаг/i,"Germany",["germany","german","deutschland","berlin","німеччин","німецьк","берлін"],["Friedrich Merz",["friedrich merz","фрідріх мерц"]]],
 [/франці|француз|париж|макрон/i,"France",["france","french","paris","франці","француз","париж"],["Emmanuel Macron",["macron","макрон"]]],
 [/сша|сполучен.{0,12}штат|американ|вашингтон|трамп/i,"United States",["united states","american","washington","white house","сша","американ","вашингтон"],["Donald Trump",["donald trump","дональд трамп"]]],
 [/росі[яїєю]|російськ|кремл|москв|москв[аі]|путін/i,"Russia",["russia","russian","moscow","kremlin","росі","російськ","москв","кремл"],["Vladimir Putin",["putin","путін","путин"]]],
 [/великобритан|британі|британськ|лондон|стармер/i,"United Kingdom",["united kingdom","britain","british","london","британ","лондон"],["Keir Starmer",["starmer","стармер"]]],
 [/італі|італійськ|римі|мелоні/i,"Italy",["italy","italian","roma","rome","італі","рим"],["Giorgia Meloni",["meloni","мелоні"]]],
 [/іспані|іспанськ|мадрид/i,"Spain",["spain","spanish","españa","madrid","іспан","мадрид"]],
 [/кита[йюї]|китайськ|пекін|цзіньпін/i,"China",["china","chinese","beijing","китай","пекін"],["Xi Jinping",["xi jinping","цзіньпін"]]],
 [/казахстан|казахськ|астан|токаєв|токаев/i,"Kazakhstan",["kazakh","astana","казах","астан"],["Kassym Jomart Tokayev",["tokayev","токаєв","токаев"]]],
 [/канад|оттав/i,"Canada",["canada","canadian","ottawa","канад","оттав"]],
 [/австралі|сідне[йюї]|канберр/i,"Australia",["australia","australian","sydney","canberra","австралі","сідней"]],
 [/нов[аої] зеланд|новозеланд/i,"New Zealand",["new zealand","wellington","зеланд"]],
 [/японі|японськ|токіо/i,"Japan",["japan","japanese","tokyo","япон","токіо"]],
 [/південн.{0,10}коре|сеул/i,"South Korea",["south korea","republic of korea","seoul","південна корея","сеул"]],
 [/інді[яїєю]|індійськ|нью делі|моді/i,"India",["india","indian","new delhi","інді","делі"],["Narendra Modi",["narendra modi","нарендра моді"]]],
 [/туреччин|турецьк|анкар|ердоган/i,"Turkey",["turkey","türkiye","turkish","ankara","туреччин","турецьк","анкар"],["Recep Tayyip Erdogan",["erdogan","erdoğan","ердоган"]]],
 [/ізраїл|ізраїльськ|нетаньягу/i,"Israel",["israel","israeli","tel aviv","ізраїл"],["Benjamin Netanyahu",["netanyahu","нетаньягу"]]],
 [/іран|тегеран/i,"Iran",["iran","iranian","tehran","іран","тегеран"]],
 [/білорус|мінськ|лукашенк/i,"Belarus",["belarus","minsk","білорус","мінськ"],["Alexander Lukashenko",["lukashenko","лукашенк"]]],
 [/литв|литовськ|вільнюс/i,"Lithuania",["lithuania","lithuanian","vilnius","литв","вільнюс"]],
 [/латві|латвійськ|риз[іи]/i,"Latvia",["latvia","latvian","riga","латві","рига"]],
 [/естон|таллін/i,"Estonia",["estonia","estonian","tallinn","естон","таллін"]],
 [/чехі|чеськ|праз[іи]/i,"Czech Republic",["czech","prague","praha","чех","праг"]],
 [/словаччин|словацьк|братислав/i,"Slovakia",["slovakia","slovak","bratislava","словаччин","братислав"]],
 [/угорщин|угорськ|будапешт|орбан/i,"Hungary",["hungary","hungarian","budapest","угор","будапешт"],["Viktor Orban",["viktor orban","viktor orbán","віктор орбан"]]],
 [/румуні|румунськ|бухарест/i,"Romania",["romania","romanian","bucharest","румун","бухарест"]],
 [/молдов|кишинів|кишинева/i,"Moldova",["moldova","moldovan","chisinau","chișinău","молдов","кишин"]],
 [/австрі|австрійськ|відень|відні/i,"Austria",["austria","austrian","vienna","wien","австрі","відень"]],
 [/швейцарі|швейцарськ|(?:^|[^\p{L}])берн(?:і|а|у)?(?:$|[^\p{L}])/iu,"Switzerland",["switzerland","swiss","bern","швейцар","берн"]],
 [/нідерланд|голланд|амстердам/i,"Netherlands",["netherlands","dutch","amsterdam","нідерланд","амстердам"]],
 [/бельгі|бельгійськ/i,"Belgium",["belgium","belgian","brussels","бельгі"]],
 [/швеці|шведськ|стокгольм/i,"Sweden",["sweden","swedish","stockholm","швеці","стокгольм"]],
 [/норвегі|норвезьк|осло/i,"Norway",["norway","norwegian","oslo","норвег","осло"]],
 [/фінлянді|фінськ|гельсінкі/i,"Finland",["finland","finnish","helsinki","фінлянді","гельсінкі"]],
 [/дані[яїєю]|данськ|копенгаген/i,"Denmark",["denmark","danish","copenhagen","дані","копенгаген"]],
 [/бразилі|бразильськ/i,"Brazil",["brazil","brazilian","brasilia","бразил"]],
 [/євросоюз|європейськ.{0,8}союз|європарламент|єврокомісі|брюссел/i,"European Union",["european union","european parliament","european commission","brussels","євросоюз","європарламент","єврокомісі","брюссел"]]
];
const institutionAnchors=["parliament","government","president","prime minister","cabinet","press conference","ministry","legislature","parlament","bundestag","sejm","rada","парламент","уряд","президент","прем'єр","міністер","рада","державн"];
const offTopicVisual=/\b(?:memes?|parody|parodies|satire|satirical|spoof|prank|comedy|funny|humou?r|reaction video|fan edit|fanmade|cartoons?|anime|animated meme|deepfake|ai.generation|ai.generated|video game|gameplay|machinima|remix|compilation|mashup|troll|shitpost)\b|мем[иі]?|пароді|пароди|сатира|прикол|жартівлив|мультфільм|дипфейк|фан.?едит|шарж|карикатур/i;
const genericStock=/\b(?:road sign|traffic sign|signpost|flag waving|waving flag|flag animation|map animation|country flag|stock background|country name|road signs|wooden letters)\b|дорожн.{0,8}знак|прапор.{0,8}анімац/i;
function chooseCountry(text,context,previous=null){
 const explicit=countries.filter(c=>c[0].test(text)).sort((a,b)=>text.search(a[0])-text.search(b[0]));
 const nearby=countries.filter(c=>c[0].test(context||""));
 // Captivity/release with Russia mentioned is about the captor country, not just Ukraine.
 if(/полон|невол|обмін.{0,12}утрим|звільнен.{0,15}утрим/i.test(text)){
  const r=[...explicit,...nearby].find(c=>c[1]==="Russia");if(r)return r;
 }
 if(explicit.length)return explicit[0];
 if(previous&&/^(за |зауваж|також|крім|водночас|відтак|зокрема|загалом|при цьому|за даними|за інформацією|повідомляється|це |йдеться|у цьому|в цьому|він |вона |вони )/i.test(text.trim()))return previous;
 if(nearby.length===1)return nearby[0];return null;
}
function contextualSearches(text,context,country=chooseCountry(text,context)){
 if(!country)return [];
 const [,name,place,leader]=country;
 const capitals={"Ukraine":"Kyiv","Russia":"Moscow","Poland":"Warsaw","Germany":"Berlin","France":"Paris","United States":"Washington DC","United Kingdom":"London","Italy":"Rome","Spain":"Madrid","China":"Beijing","Kazakhstan":"Astana","Canada":"Ottawa","Australia":"Canberra","Japan":"Tokyo","Belarus":"Minsk","Czech Republic":"Prague","European Union":"Brussels"};
 const city=capitals[name];
 return [
  ...(leader?[{q:leader[0]+" speech",anchors:[leader[1]],label:name+" · публічні виступи",type:"leader"},{q:leader[0],anchors:[leader[1]],label:name+" · публічні виступи",type:"leader"}]:[]),
  {q:name+" parliament",anchors:[place,institutionAnchors],label:name+" · державні установи",type:"institution"},
  {q:name+" government press conference",anchors:[place,institutionAnchors],label:name+" · офіційні виступи",type:"institution"},
  {q:name+" official government building",anchors:[place,institutionAnchors],label:name+" · державні установи",type:"institution"},
  ...(leader?[{q:leader[0]+" public address",anchors:[leader[1]],label:name+" · публічні виступи",type:"leader"},{q:leader[0]+" interview",anchors:[leader[1]],label:name+" · інтерв’ю",type:"leader"}]:[]),
  ...(city?[{q:city+" city street",anchors:[place,["street","city","architecture","people","вулиц","міст","архітект"]],label:name+" · міська ілюстрація",type:"city"}]:[]),
  {q:name+" capital city",anchors:[place,["cityscape","skyline","city centre","city center","capital city","downtown","city square","aerial view","міський пейзаж","панорама","площа"]],label:name+" · місто та архітектура",type:"city"},
  {q:name+" city life",anchors:[place,["city","street","people","architecture","місц","міст","вулиц","люди","архітект"]],label:name+" · повсякденне життя",type:"city"},
  {q:name+" urban scenery",anchors:[place,["city","street","skyline","architecture","buildings","панорама","міст","вулиц","архітект"]],label:name+" · міська ілюстрація",type:"city"}
 ];
}

function norm(s){return String(s||"").toLocaleLowerCase("uk").normalize("NFKC").replace(/[_-]/g," ")}
function keywords(text){
 if(risky.test(text))return {queries:[],anchors:[]};
 const ranked=topics.find(x=>x.rx.test(text));if(ranked)return ranked;
 const matched=mappings.filter(([rx])=>rx.test(text)).slice(0,2).map(([,s])=>s);
 const specific=(text.match(/[\p{Lu}][\p{L}'’\-]{3,}/gu)||[]).filter(w=>!stopWords.has(w.toLowerCase())&&!/^(Останній|Водночас|Загалом|Тим|Україна|України|Сьогодні|Після)$/i.test(w)).slice(0,3);
 if(specific.length>=2){const q=specific.join(" ");return {queries:[q],anchors:specific.slice(0,2).map(w=>[w.toLowerCase().slice(0,Math.max(4,w.length-2))])}}
 if(matched.length>1){return {queries:[matched.join(" ")],anchors:matched.map(v=>v.toLowerCase().split(" ").filter(t=>t.length>3))}}
 const words=(text.match(/[\p{L}][\p{L}'’\-]{4,}/gu)||[]).filter(w=>!stopWords.has(w.toLowerCase())).slice(0,3);
 return {queries:words.length>=2?[words.join(" ")]:[],anchors:words.slice(0,2).map(w=>[w.toLowerCase().slice(0,Math.max(4,w.length-2))])};
}
function qualityRank(item){
 const w=Number(item.width)||0,h=Number(item.height)||0,vertical=$("format").value!=="wide",edge=w&&h?Math.min(vertical?w:h,(vertical?h:w)*9/16):0;
 const source=String(item.source||"");const editorial=/Wikimedia|Library of Congress|Internet Archive|Wikidata|Europeana/i.test(source);
 const duration=Number(item.duration)||0;
 return (edge?Math.min(34,edge/22):12)+(duration?Math.min(12,duration*1.5):5)+(editorial?22:0)+(Number(item.score)||0)*.20;
}
function mediaRejection(item,s){
 const title=norm(item.title),description=norm(item.searchText),evidence=title+" "+description;
 if(offTopicVisual.test(evidence)||genericStock.test(title)||/\b(mockup|meme|parody|cartoon|animated logo|text overlay|stock template|opening titles|title sequence|intro animation|road sign|license plate|flag animation|computer generated)\b/i.test(title))return "нетематичний або непридатний контент";
 if(s.country==="Russia"&&/zelensk|zelenski|зеленськ|зеленск/i.test(title)&&!/putin|путін|путин/i.test(title))return "інша країна або особа";
 if(!s.anchors?.length||!s.anchors.every(group=>group.some(term=>evidence.includes(norm(term)))))return "метадані не підтверджують тему";
 const archive=/Wikimedia|Wikidata|Library of Congress|Internet Archive|Europeana/i.test(item.source||"");
 if(s.type==="leader"&&!s.anchors[0].some(term=>title.includes(norm(term)))){
  // An archival description can identify the subject when the filename is generic.
  if(!archive||!s.anchors[0].some(term=>description.includes(norm(term)))||!/speech|interview|address|statement|press conference|meeting|speaks|виступ|інтерв|промов|заяв|зустріч/i.test(evidence))return "особу не підтверджено";
 }
 // Country and public institutions can be identified in archival descriptions, not only filenames.
 if((s.type==="institution"||s.type==="city")&&!s.anchors[0].some(term=>title.includes(norm(term)))&&!archive)return "країну не підтверджено";
 return ""
}
function relevant(item,s){return !mediaRejection(item,s)}

function planScenes(){
 const script=$("script").value,parts=split(script);if(!parts.length)return [];
 const dynamic=$("videoStyle")?.value!=="classic";
 const paragraphs=script.split(/\n+/).map(p=>split(p)).filter(g=>g.length);
 let offset=0,ranges=[];
 for(const group of paragraphs){const context=group.join(" ");if(dynamic){for(let j=0;j<group.length;j++)ranges.push({from:offset+j,to:offset+j+1,context})}else ranges.push({from:offset,to:offset+group.length,context});offset+=group.length}
 if(offset!==parts.length){ranges=parts.map((p,i)=>({from:i,to:i+1,context:p}))}
 const limit=dynamic?16:7;
 while(ranges.length>limit){let k=0,best=Infinity;for(let i=0;i<ranges.length-1;i++){const cost=(ranges[i].context===ranges[i+1].context?0:100)+(ranges[i+1].to-ranges[i].from);if(cost<best){best=cost;k=i}}ranges.splice(k,2,{from:ranges[k].from,to:ranges[k+1].to,context:ranges[k].context===ranges[k+1].context?ranges[k].context:parts.slice(ranges[k].from,ranges[k+1].to).join(" ")})}
 let previous=null,previousContext=null;
 return ranges.map(({from,to,context})=>{
  const text=parts.slice(from,to).join(" "),sensitive=risky.test(text);
  const country=chooseCountry(text,context,previous);
  if(country){previous=country;previousContext=context}
  else if(previousContext!==context){previous=null;previousContext=context}
  const fallbacks=contextualSearches(text,context,country),reviewOnly=sensitive&&!fallbacks.length;
  // Never run an event-specific search for sensitive material. Use generic political context only.
  let concept=sensitive?{queries:[],anchors:[]}:topics.find(x=>x.rx.test(text))||keywords(text);
  if(country){
   const [,name,place]=country;
   if(!sensitive&&/полон|невол|обмін.{0,12}утрим|звільнен.{0,15}утрим/i.test(text)&&name==="Russia"){
    concept={queries:["Russia Ukraine prisoner exchange","Russia prisoner release"],anchors:[place,["prisoner","detainee","exchange","полон","обмін","невол"]]};
   }else if(!sensitive&&(/перемир|припинення вогню/i.test(text))){
    // Generic archival diplomatic footage, not footage of an attack or an operation.
    concept={queries:[],anchors:[]};
   }else if(!sensitive&&concept.queries.some(q=>/^(election |ballot |parliament |Ukraine New Year)/i.test(q))){
    concept={queries:concept.queries.map(q=>name+" "+q.replace(/^Ukraine /i,"")),anchors:[place,...concept.anchors.filter(g=>!g.includes("ukrain"))]};
   }else if(!sensitive&&concept.queries.some(q=>/^Ukraine |^Ukrainian /i.test(q))&&name!=="Ukraine"){
    concept={queries:[],anchors:[]};
   }
   // Explicit Russian story should not start with a Ukrainian-specific query.
   if(name==="Russia"&&concept.queries.some(q=>!/\b(?:Russia|Russian|Putin|Moscow|Kremlin)\b/i.test(q)))concept={queries:[],anchors:[]};
  }
  return {from,to,parts:parts.length,text,query:concept.queries[0]||fallbacks[0]?.q||"",queries:concept.queries,anchors:concept.anchors,fallbacks,primaryCountry:country?.[1]||"",reviewOnly,contextual:false,choices:[],selected:-1,asset:null,assetBlob:null,objectURL:null,note:""};
 });
}
// A source can be returned by several APIs or in different transcodes.
function canonicalMediaURL(value){try{
 const u=new URL(value);const keep=["id","file","title","item","v","identifier"].map(k=>[k,u.searchParams.get(k)]).filter(x=>x[1]).map(([k,v])=>k+"="+v).join("&");
 let path=decodeURIComponent(u.pathname).replace(/\/+$|^\/wiki\//g,"/").replace(/_/g," ");return u.hostname.toLowerCase().replace(/^www\./,"")+path.toLowerCase()+(keep?"?"+keep:"")
 }catch{return ""}}
function mediaKeys(item,hash=""){
 if(!item&&!hash)return [];
 const keys=[],page=canonicalMediaURL(item?.page),url=canonicalMediaURL(item?.url);
 if(page&&!/coverr\.co\/videos\/search\//.test(page))keys.push("page:"+page);if(url)keys.push("url:"+url);
 // Repeated stock tags or titles are not evidence that separate assets are identical.
 if(item?.id&&!String(item.id).startsWith("local-"))keys.push("id:"+( /Wikimedia|Wikidata|Wikipedia/.test(item.source||"")?"commons":String(item.source||"").split(" / ")[0])+":"+item.id);
 if(hash)keys.push("sha256:"+hash);return keys
}
function candidateKey(item){return item?.url||item?.page||item?.id}
function mergeCandidates(s,items){s.candidatePool=[...new Map([...(s.candidatePool||[]),...items].map(x=>[candidateKey(x),x])).values()].slice(-180)}
function rememberScene(s){s.seenKeys=[...new Set([...(s.seenKeys||[]),...mediaKeys(s.choices?.[s.selected],s.assetHash)])]}
function addMediaKeys(set,item,hash){for(const key of mediaKeys(item,hash))set.add(key)}
function usedSceneMedia(exclude=null){const keys=new Set();for(const s of mediaScenes)if(s!==exclude&&s.asset)addMediaKeys(keys,s.choices?.[s.selected],s.assetHash);return keys}
async function mediaFingerprint(blob){if(!blob||!globalThis.crypto?.subtle)return "";try{return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("")}catch{return ""}}
function blockedMedia(item,used,hash=""){return mediaKeys(item,hash).some(key=>used.has(key))}
function releaseScene(s){if(s.asset?.tagName==="VIDEO")s.asset.pause();if(s.objectURL)URL.revokeObjectURL(s.objectURL);s.asset=null;s.assetBlob=null;s.objectURL=null;s.assetHash="";s.startOffset=0;s.endOffset=null}
function hasAutoMedia(){return mediaScenes.some(s=>s.asset)}
function autoMediaApproved(){return !hasAutoMedia()||$("mediaReview").checked}
function invalidateAutoMedia(){if(mediaBusy)return;clearMediaScenes()}
function clearMediaScenes(){mediaVersion++;for(const s of mediaScenes)releaseScene(s);mediaScenes=[];lastScene=-1;transitionFrame=null;transitionStart=null;preparedScene=-1;$("mediaReview").checked=false;$("autoScenes").hidden=true;$("autoOptions").hidden=true;if(sceneCreditURL){if(typeof releaseDownloadURL==="function")releaseDownloadURL(sceneCreditURL);else URL.revokeObjectURL(sceneCreditURL)}sceneCreditURL=null;$("mediaCredits").hidden=true;resetOutput();buttons();draw(0)}
function mediaControls(){if(!$("autoMedia"))return;$("cancelMedia").hidden=!mediaBusy;$("autoMedia").disabled=busy||running||mediaBusy||!$("script").value.trim();for(const id of ["clearScenes","mediaReview","mediaMode"])$(id).disabled=busy||running||mediaBusy;for(const b of $("autoScenes").querySelectorAll("button,input"))b.disabled=busy||running||mediaBusy||b.dataset.unavailable==="true"}
function sceneCardList(){
 const list=$("autoScenes");list.replaceChildren();list.hidden=!mediaScenes.length;$("autoOptions").hidden=!mediaScenes.length;
 mediaScenes.forEach((s,i)=>{const card=document.createElement("div");card.className="scene-card";const item=s.choices[s.selected];
 let thumb;
 if(s.asset?.tagName==="IMG"){thumb=document.createElement("img");thumb.src=s.objectURL;thumb.alt="Ілюстративний кадр"}
 else if(s.asset?.tagName==="VIDEO"){thumb=document.createElement("video");thumb.src=s.objectURL;thumb.muted=true;thumb.playsInline=true;thumb.preload="metadata";thumb.controls=true;if(s.startOffset>0)thumb.addEventListener("loadedmetadata",()=>{thumb.currentTime=s.startOffset},{once:true})}
 else{thumb=document.createElement("div");thumb.className="scene-thumb";thumb.textContent="Графіка"}
 const body=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("small");title.textContent="Кадр "+(i+1)+" · "+(item?.title||s.query||"Графіка");meta.textContent=item?(item.kind==="video"?"Відео":"Фото")+" · "+item.license+" · "+(item.source||"")+(s.contextual?" · архівна ілюстрація країни":"")+(s.reused?" · інший фрагмент того самого відео":"")+(s.endOffset!=null?" · перевірений фрагмент "+s.startOffset.toFixed(1)+"–"+s.endOffset.toFixed(1)+" с":""):s.note||"Без знайденого кадру";body.append(title,meta);const context=document.createElement("small");context.textContent=s.text;body.append(context);if(s.providers){const ds=document.createElement("details"),sum=document.createElement("summary"),stat=document.createElement("small");sum.textContent="Результати джерел та причини відбору";stat.textContent=s.providers;ds.append(sum,stat);body.append(ds)}
 if(s.candidatePool?.length){const list=document.createElement("details"),label=document.createElement("summary");label.textContent="Тематичні варіанти ("+s.candidatePool.length+")";list.append(label);const used=usedSceneMedia(s);for(const candidate of s.candidatePool.slice(0,20)){const row=document.createElement("small"),link=document.createElement("a");link.textContent=candidate.title;link.href=candidate.page||candidate.url;link.target="_blank";link.rel="noopener noreferrer";row.append(link,document.createTextNode(" · "+(blockedMedia(candidate,used)?"уже в монтажі":candidate.source||"джерело")));list.append(row)}body.append(list)}
 if(item?.page){const a=document.createElement("a");a.href=item.page;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Джерело · "+(item.author||"Public domain");body.append(a)}
 const controls=document.createElement("div");controls.className="scene-buttons";
 const next=document.createElement("button");next.textContent="Інший кадр";next.dataset.unavailable=String(s.reviewOnly||!s.query);next.onclick=()=>replaceScene(s,i);
 const remove=document.createElement("button");remove.textContent="Без кадру";remove.onclick=()=>{if(mediaBusy||running||busy)return;rememberScene(s);releaseScene(s);s.selected=-1;$("mediaReview").checked=false;resetOutput();sceneCardList();draw(0);buttons();if(typeof historySaveCurrent==="function")void historySaveCurrent()};const query=document.createElement("input");query.type="text";query.maxLength=100;query.value=s.query;query.placeholder="Пошуковий запит";query.setAttribute("aria-label","Пошуковий запит для сцени "+(i+1));query.dataset.unavailable=String(s.reviewOnly);
 const retry=document.createElement("button");retry.textContent="Шукати знову";retry.dataset.unavailable=String(s.reviewOnly);retry.onclick=()=>{const q=query.value.trim();if(q.length<3||risky.test(q)){say("Введи безпечний пошуковий запит від 3 символів.");return}void replaceScene(s,i,q)};
 const local=document.createElement("input");local.type="file";local.accept="video/*,image/*";local.setAttribute("aria-label","Власний файл для кадру "+(i+1));local.onchange=async()=>{const f=local.files?.[0];if(!f||mediaBusy||running||busy)return;const kind=f.type.startsWith("video/")?"video":f.type.startsWith("image/")?"image":"";if(!kind||f.size>40*1024*1024||($("mediaMode").value!=="mixed"&&$("mediaMode").value!==kind)){say("Файл до 40 МБ і відповідного типу.");return}mediaBusy=true;mediaAbort=new AbortController();buttons();try{task("Перевірка власного файлу",null,"Кадр "+(i+1));const a=await decodeAsset(f,kind);if(cancelled()){URL.revokeObjectURL(a.url);mountStatus();return}for(const x of mediaScenes)if(x!==s&&x.assetBlob&&!x.assetHash)x.assetHash=await mediaFingerprint(x.assetBlob);const hash=await mediaFingerprint(a.blob),used=usedSceneMedia(s);if(blockedMedia(null,used,hash)){a.element.pause?.();URL.revokeObjectURL(a.url);taskError("Цей файл уже використано в іншому кадрі.");return}rememberScene(s);releaseScene(s);s.contextual=false;s.reused=false;s.assetHash=hash;s.choices=[{id:"local-"+i,kind,title:f.name,source:"Власний файл",author:"Завантажено редактором",license:"Права підтверджує редактор",licenseURL:"",page:""}];s.selected=0;s.asset=a.element;s.assetBlob=a.blob;s.objectURL=a.url;rememberScene(s);$("mediaReview").checked=false;resetOutput();mountStatus();sceneCardList();draw(0);if(typeof historySaveCurrent==="function")void historySaveCurrent()}catch(e){taskError(e.message)}finally{mediaBusy=false;mediaAbort=null;buttons()}};
 controls.append(next,remove,retry);body.append(query,controls,local);card.append(thumb,body);list.append(card)});
 if(sceneCreditURL){if(typeof releaseDownloadURL==="function")releaseDownloadURL(sceneCreditURL);else URL.revokeObjectURL(sceneCreditURL)}const credits=mediaScenes.flatMap((s,i)=>{const x=s.choices[s.selected];return s.asset&&x?["Сцена "+(i+1)+": "+x.title+"\nАвтор: "+(x.author||"Не зазначено")+"\nЛіцензія: "+x.license+" "+x.licenseURL+"\nПровайдер: "+(x.source||"")+"\nДжерело: "+x.page+"\nЗміни: обрізання кадру, анімація, монтаж; вихідний звук вимкнено. Кадр ілюстративний; може не показувати описану подію."]:[]});if(credits.length){sceneCreditURL=URL.createObjectURL(new Blob([credits.join("\n\n")],{type:"text/plain;charset=utf-8"}));$("mediaCredits").href=sceneCreditURL;$("mediaCredits").hidden=false}else{$("mediaCredits").hidden=true;sceneCreditURL=null}
 mediaControls();
}
async function decodeAsset(blob,kind){
 const url=URL.createObjectURL(blob);try{const element=kind==="video"?document.createElement("video"):new Image();if(kind==="video"){element.muted=true;element.loop=true;element.playsInline=true;element.preload="auto";await new Promise((ok,no)=>{const timer=setTimeout(()=>no(Error("Не вдалося відкрити відео")),12000);element.onloadeddata=()=>{clearTimeout(timer);ok()};element.onerror=()=>{clearTimeout(timer);no(Error("Відео не підтримується"))};element.src=url})}else{element.src=url;await element.decode()}return {element,url,blob}}catch(e){URL.revokeObjectURL(url);throw e}
}
async function downloadAsset(item,progress=()=>{}){
 const u=new URL(item.url);if(u.protocol!=="https:"||u.username||u.password)throw Error("Некоректне джерело");
 const cap=item.kind==="video"?25*1024*1024:16*1024*1024;
 progress("Завантаження "+(item.kind==="video"?"відео":"фото"),item.source+" · "+item.title);
 const r=await fetch("/api/media?asset="+encodeURIComponent(u.href),{redirect:"error",signal:mediaSignal(30000)});if(!r.ok||Number(r.headers.get("content-length"))>cap)throw Error("Файл недоступний або завеликий");
 const type=(r.headers.get("content-type")||"").split(";")[0];if(item.kind==="video"?!/^video\/(mp4|webm)$/.test(type):!/^image\/(jpeg|png|webp)$/.test(type))throw Error("Непідтримуваний формат");
 const reader=r.body?.getReader(),expected=Number(r.headers.get("X-Media-Bytes")||r.headers.get("content-length"))||0;let blob;
 if(reader){const chunks=[];let size=0,last=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>cap){await reader.cancel();throw Error("Файл завеликий")}chunks.push(value);if(Date.now()-last>250){last=Date.now();progress("Завантаження "+(item.kind==="video"?"відео":"фото"),item.source+" · "+(size/1048576).toFixed(1)+" МБ"+(expected?" / "+(expected/1048576).toFixed(1)+" МБ":""))}}blob=new Blob(chunks,{type})}else{blob=await r.blob();if(blob.size>cap)throw Error("Файл завеликий")}
 if(cancelled())throw Error("Скасовано");progress("Перевірка кадру",item.source+" · відкриття файлу");
 return decodeAsset(blob,item.kind);
}
function countReject(s,reason){s.rejectionCounts||={};s.rejectionCounts[reason]=(s.rejectionCounts[reason]||0)+1}
function rejectSummary(s){return Object.entries(s.rejectionCounts||{}).map(([reason,n])=>reason+": "+n).join(" · ")}
async function pickScene(s,progress=()=>{},used=new Set(),attempted=new Set()){
 let tries=0;const planned=sceneDuration(s)||4;
 for(let ix=0;ix<s.choices.length&&!cancelled()&&tries<10;ix++){
  const item=s.choices[ix];if(blockedMedia(item,used)||attempted.has(candidateKey(item))||s.visualRejected?.includes(candidateKey(item)))continue;
  attempted.add(candidateKey(item));tries++;
  const variants=[item,...(item.alternatives||[]).map(x=>({...item,...x}))];
  for(let k=0;k<Math.min(3,variants.length)&&!cancelled();k++){
   const variant=variants[k];
   try{
    const a=await downloadAsset(variant,(stage,detail)=>progress(stage,"Варіант "+tries+" · файл "+(k+1)+"/"+Math.min(3,variants.length)+" · "+detail));
    const el=a.element,w=el.videoWidth||el.naturalWidth,h=el.videoHeight||el.naturalHeight,hash=await mediaFingerprint(a.blob);
    let reason=cancelled()?"скасовано":blockedMedia(item,used,hash)?"однаковий вміст":Math.min(w,h)<320?"низька роздільність "+w+"×"+h:item.kind==="video"&&el.duration<1?"занадто коротке відео":"";
    let visual=null;
    if(!reason){try{visual=await MediaVisualCheck.check(el,planned+.2,progress,cancelled);reason=visual.reason||""}catch(e){reason=e.message||"Не вдалося перевірити вміст"}}
    if(reason){if(visual?.reason){s.visualRejected=[...new Set([...(s.visualRejected||[]),candidateKey(item)])]}el.pause?.();URL.revokeObjectURL(a.url);countReject(s,reason);progress("Кадр пропущено",reason+" · "+item.title);if(cancelled()||reason==="однаковий вміст"||visual?.reason)break;continue}
    releaseScene(s);s.asset=el;s.assetBlob=a.blob;s.objectURL=a.url;s.assetHash=hash;s.startOffset=visual?.start||0;s.endOffset=visual?.end??null;s.selected=ix;s.choices[ix]={...item,url:variant.url,width:w,height:h};rememberScene(s);return true
   }catch(e){if(!cancelled()){const reason=e?.message||"Файл недоступний";countReject(s,reason);progress("Перевірка файлу",reason+" · "+item.source+" · "+(k+1)+"/"+Math.min(3,variants.length))}}
  }
 }
 return false
}
async function replaceScene(s,i,query=null){
 if(mediaBusy||running||busy||s.reviewOnly)return;
 mediaBusy=true;mediaAbort=new AbortController();buttons();
 const report=(stage,detail)=>task(stage,null,"Кадр "+(i+1)+" · "+detail);
 try{
  report("Пошук іншого кадру","Виключаю всі вже використані матеріали");
  for(const x of mediaScenes)if(x.assetBlob&&!x.assetHash)x.assetHash=await mediaFingerprint(x.assetBlob);
  rememberScene(s);
  const used=usedSceneMedia(s),oldDuplicate=Boolean(s.asset&&blockedMedia(s.choices?.[s.selected],used,s.assetHash));
  if(query===null){for(const key of s.seenKeys||[])used.add(key)}else if(s.asset){addMediaKeys(used,s.choices?.[s.selected],s.assetHash)}

  // Search into a temporary scene: do not destroy the currently selected file on failure.
  const trial={...s,asset:null,assetBlob:null,assetHash:"",objectURL:null,selected:-1,choices:[],candidatePool:[...(s.candidatePool||[]),...(s.choices||[]).map(x=>({...x,matchQuery:x.matchQuery||s.query,matchContextual:x.matchContextual??s.contextual}))],seenKeys:[...(s.seenKeys||[])],reused:false};
  if(query!==null&&query!==s.query){trial.query=query;trial.queries=[query];trial.candidatePool=[];trial.fallbacks=s.fallbacks||[];trial.anchors=query.toLowerCase().split(/\s+/).filter(w=>w.length>2&&!/^(speech|interview|video|footage|public|official|address)$/.test(w)).slice(0,3).map(w=>[w])}
  const found=await searchScene(trial,used,$("mediaMode").value,report,true,query!==null);
  if(found&&!cancelled()){
   releaseScene(s);Object.assign(s,trial);$("mediaReview").checked=false;resetOutput();stopAutoPlayback();sceneCardList();draw(0);mountStatus();say("Знайдено інший унікальний кадр.");if(typeof historySaveCurrent==="function")void historySaveCurrent()
  }else{
   releaseScene(trial);s.providers=trial.providers||s.providers;s.candidatePool=trial.candidatePool;s.searchPages=trial.searchPages;s.rejectionCounts=trial.rejectionCounts;s.visualRejected=trial.visualRejected;
   if(oldDuplicate&&!cancelled()){releaseScene(s);s.selected=-1;s.reused=false;s.note="Дублікат прибрано · нового кадру не знайдено."; $("mediaReview").checked=false;resetOutput();stopAutoPlayback();draw(0);if(typeof historySaveCurrent==="function")void historySaveCurrent()}
   sceneCardList();const message=cancelled()?"Пошук скасовано · попередній кадр збережено.":oldDuplicate?"Іншого кадру не знайдено · дублікат прибрано.":"Іншого унікального кадру не знайдено"+(s.asset?" · попередній унікальний кадр залишено.":". Можна змінити запит або додати власний файл.");
   say(message);task(cancelled()?"Пошук скасовано":"Немає іншого унікального кадру",100,message+(rejectSummary(trial)?" · "+rejectSummary(trial):""),cancelled()?"error":"done")
  }
 }catch(e){taskError(e.message||"Не вдалося знайти інший кадр");}finally{mediaBusy=false;mediaAbort=null;buttons()}
}
async function searchProviders(mode,q,progress,page=1){
 const key=mode+"|"+q.toLowerCase()+"|"+page;if(mediaSearchCache.has(key)){progress("Повторне використання результатів",q+" · відбираю інший кадр із уже отриманих матеріалів");return mediaSearchCache.get(key)}
 const r=await fetch("/api/media?stream=1&mode="+encodeURIComponent(mode)+"&q="+encodeURIComponent(q)+"&page="+page,{signal:mediaSignal(36000)});if(!r.ok)throw Error("Пошук недоступний");
 if(!(r.headers.get("content-type")||"").includes("ndjson")){const d=await r.json();if(!d.partial)mediaSearchCache.set(key,d);return d}
 const reader=r.body.getReader(),decoder=new TextDecoder();let pending="",data=null,totalSources=0,finished=0,found=0;
 const line=raw=>{if(!raw.trim())return;const event=JSON.parse(raw);
  if(event.type==="start"){totalSources=event.sources.length;progress("Пошук у джерелах",q+" · очікуємо "+totalSources+" джерел")}
  if(event.type==="fallback"){totalSources++;progress("Резервний пошук",event.name+" · "+q)}
  if(event.type==="source"){finished++;found+=event.count;progress("Пошук у джерелах",event.name+" · "+(event.ok?event.count+" результатів":"недоступно")+" · відповіло "+finished+"/"+totalSources+" · знайдено "+found)}
  if(event.type==="result")data=event.data;if(event.type==="error")throw Error(event.message)
 };
 try{for(;;){const {done,value}=await reader.read();if(done)break;pending+=decoder.decode(value,{stream:true});const lines=pending.split("\n");pending=lines.pop();for(const raw of lines)line(raw)}pending+=decoder.decode();if(pending.trim())line(pending)}
 finally{reader.releaseLock()}
 if(!data)throw Error("Пошук не завершився");if(data.items?.length||!data.partial)mediaSearchCache.set(key,data);return data;
}
async function searchScene(s,used,mode,progress=()=>{},refresh=false,explicitRetry=false){
 if(s.reviewOnly||!s.query){s.note="Графіка · тема потребує перевірки або немає точного запиту";progress("Редакційна перевірка",s.note);return false}
 const strict=(s.queries||[s.query]).slice(0,s.fallbacks?.length?2:3).map(q=>({q,anchors:s.anchors,contextual:false}));
 const country=countries.find(c=>c[1]===s.primaryCountry);
 const fallbackList=[...(s.fallbacks||[]),...contextualSearches(s.text,s.text,country)];
 const broad=[...new Map(fallbackList.map(x=>[x.q,x])).values()].slice(0,12).map(x=>({...x,contextual:true}));
 const queries=[...new Map([...strict,...broad].map(x=>[x.q,x])).values()],attempted=new Set();s.contextual=false;s.reused=false;s.rejectionCounts={};s.searchPages={...(s.searchPages||{})};
 if(!queries.length)return false;
 const rank=(a,b)=>{const vids=mode==="mixed"?(b.kind==="video")-(a.kind==="video"):0;return vids||qualityRank(b)-qualityRank(a)};
 function matchesMode(x){return mode==="mixed"||x.kind===mode}
 async function tryItems(items){
  s.choices=items.filter(x=>matchesMode(x)&&!blockedMedia(x,used)&&!attempted.has(candidateKey(x))).sort(rank);
  if(!s.choices.length||!await pickScene(s,progress,used,attempted))return false;
  const picked=s.choices[s.selected];s.query=picked.matchQuery||s.query;s.contextual=Boolean(picked.matchContextual);s.note=s.contextual?"Архівні ілюстративні кадри · не обов’язково ця подія":"";return true
 }
 if(refresh&&!explicitRetry&&s.candidatePool?.length){
  progress("Перевірка збережених варіантів","Шукаю інший кадр серед "+s.candidatePool.length+" матеріалів");
  if(await tryItems(s.candidatePool))return true
 }
 // Page 1 for alternate search terms first; replacement starts with the next page of the winning query.
 const ordered=refresh?[...queries].sort((a,b)=>(b.q===s.query)-(a.q===s.query)):queries;
 const jobs=[];
 if(refresh&&ordered.length){const job=ordered[0],next=Math.min(4,(s.searchPages[job.q]||1)+1);jobs.push({...job,page:next})}
 for(const job of ordered)jobs.push({...job,page:1});
 // New pages instead of endlessly calling the same first page.
 const promising=ordered.slice(0,refresh?4:2);
 for(const job of promising){for(const page of (refresh?[2,3,4]:[2]))jobs.push({...job,page})}
 const unique=[...new Map(jobs.map(x=>[x.q+"|"+x.page,x])).values()];const stats=[];
 for(let i=0;i<unique.length&&!cancelled();i++){
  const job={...unique[i],country:s.primaryCountry},q=job.q,page=job.page;
  progress("Пошук нових кадрів","Запит "+(i+1)+"/"+unique.length+" · "+q+" · сторінка "+page);
  try{
   const key=mode+"|"+q.toLowerCase()+"|"+page;
   if(explicitRetry&&page===1)mediaSearchCache.delete(key);
   const d=await searchProviders(mode,q,progress,page);
   s.searchPages[q]=Math.max(s.searchPages[q]||0,page);
   const relevantItems=[];
   for(const x of d.items||[]){if(!matchesMode(x)){countReject(s,"інший тип медіа");continue}const reason=mediaRejection(x,job);if(reason){countReject(s,reason);continue}if(blockedMedia(x,used))countReject(s,"вже використаний");relevantItems.push({...x,matchQuery:q,matchContextual:job.contextual})}
   mergeCandidates(s,relevantItems);
   const eligible=relevantItems.filter(x=>!blockedMedia(x,used)&&!attempted.has(candidateKey(x)));
   const available=(d.status||[]).filter(x=>x.ok).length;
   stats.push(q+" · сторінка "+page+": "+(d.items||[]).length+" знайдено, "+relevantItems.length+" тематичних, "+eligible.length+" унікальних · "+available+"/"+(d.status||[]).length+" джерел");
   s.providers=stats.join(" | ");
   progress("Відбір унікальних кадрів","Отримано "+(d.items||[]).length+" · відповідають темі "+relevantItems.length+" · нових "+eligible.length);
   if(await tryItems(eligible)){s.providers+=" | "+rejectSummary(s);return true}
  }catch{if(!cancelled()){stats.push(q+" · сторінка "+page+": джерела недоступні");s.providers=stats.join(" | ")}}
 }
 s.note=cancelled()?"Скасовано":"Не знайдено нового унікального кадру · "+(rejectSummary(s)||"джерела не повернули матеріали");s.providers=(s.providers||"")+" | "+rejectSummary(s);s.choices=[];s.selected=-1;return false
}
function mountStatus(){
 const count=mediaScenes.filter(s=>s.asset).length,n=mediaScenes.length,videos=mediaScenes.filter(s=>s.asset?.tagName==="VIDEO").length,contextual=mediaScenes.filter(s=>s.asset&&s.contextual).length;
 task(cancelled()?"Монтаж скасовано":count===0?"Пошук завершено · немає придатних кадрів":count<n?"Пошук завершено · частина кадрів відсутня":"Монтаж підготовлено",cancelled()?null:100,"Відео "+videos+" · фото "+(count-videos)+" · графіка "+(n-count)+" · всього "+n+" кадрів"+(contextual?" · архівних ілюстрацій "+contextual:"")+(count<n?" · додай відповідні матеріали вручну":""),cancelled()||!count?"error":"done");
}
$("cancelMedia").onclick=()=>{mediaAbort?.abort();task("Зупинення монтажу",null,"Скасовую активний пошук або завантаження…")};
$("autoMedia").onclick=async()=>{
 if(mediaBusy||busy||running)return;const plan=planScenes();if(!plan.length){say("Додай сценарій.");return}if(typeof historyStartMontage==="function")historyStartMontage();clearMediaScenes();if(visual)removeVisual();mediaBusy=true;mediaAbort=new AbortController();mediaSearchCache.clear();const version=++mediaVersion;mediaScenes=plan;$("mediaReview").checked=false;buttons();sceneCardList();const used=new Set(),mode=$("mediaMode").value;
 try{task("Планування кадрів",0,plan.length+" фрагментів сценарію · "+(mode==="video"?"тільки відео":mode==="image"?"тільки фото":"відео в пріоритеті"));
 for(let i=0;i<plan.length&&!cancelled();i++){
  const s=plan[i],report=(stage,detail)=>task(stage,100*i/plan.length,"Кадр "+(i+1)+"/"+plan.length+" · "+detail);
  await searchScene(s,used,mode,report);
  if(version!==mediaVersion)return;const picked=s.choices[s.selected];if(s.asset)addMediaKeys(used,picked,s.assetHash);sceneCardList();draw(0);
 }mountStatus();say("Перевір відповідність кадрів і права на них. Якщо потрібне відео конкретної події, додай його вручну.");resetOutput();
 }finally{mediaBusy=false;mediaAbort=null;buttons();sceneCardList();draw(0);if(typeof historySaveCurrent==="function")void historySaveCurrent()}
};
$("mediaMode").onchange=()=>{if(mediaScenes.length)clearMediaScenes()};
$("clearScenes").onclick=clearMediaScenes;$("mediaReview").onchange=buttons;
function sceneWeights(count){
 const estimate=estimateParts(),known=clips.length===count&&clips.length>1&&segments.length===count;
 return known?clips.map(c=>c.duration):estimate.length===count?estimate.map(p=>p.duration):Array(count).fill(1);
}
function sceneDuration(s){
 const weights=sceneWeights(s.parts),sum=weights.reduce((a,b)=>a+b,0)||1;
 return weights.slice(s.from,s.to).reduce((a,b)=>a+b,0)*timelineDuration()/sum;
}
function sceneAt(t){
 if(!mediaScenes.length)return null;
 const count=mediaScenes[0].parts,weights=sceneWeights(count);
 const sum=weights.reduce((a,b)=>a+b,0),scale=sum>0?timelineDuration()/sum:1;
 let index=0,acc=0;
 for(let j=0;j<count;j++){const next=acc+weights[j]*scale;if(t<next||j===count-1){index=j;break}acc=next}
 const ix=Math.max(0,mediaScenes.findIndex(s=>index>=s.from&&index<s.to)),s=mediaScenes[ix];
 const start=weights.slice(0,s.from).reduce((a,b)=>a+b,0)*scale,end=start+weights.slice(s.from,s.to).reduce((a,b)=>a+b,0)*scale;
 return {scene:s,ix,local:Math.max(0,t-start),duration:Math.max(.1,end-start)}
}
function readyVisual(a){return Boolean(a&&(a.tagName==="VIDEO"?a.readyState>=2&&!a.seeking&&a.videoWidth:a.naturalWidth||a.width))}
function shotWindow(s,duration){
 const v=s.asset,max=Number.isFinite(v.duration)&&v.duration>0?v.duration:Infinity;
 const start=Math.max(0,Math.min(Number(s.startOffset)||0,Math.max(0,max-.08)));
 const end=Math.min(max,s.endOffset==null?max:Math.max(start+.02,Number(s.endOffset)||max));
 const span=end-start;
 // Slow a slightly short shot, otherwise replay only its verified forward interval.
 const speed=Number.isFinite(span)&&duration>0?Math.max(.8,Math.min(1,span/duration)):1;
 return {start,end,speed};
}
function prepareShot(s,ix){const v=s?.asset;if(v?.tagName!=="VIDEO")return;const shot=shotWindow(s,sceneDuration(s));v.loop=s.endOffset==null&&shot.start===0;v.playbackRate=shot.speed;if(Math.abs(v.currentTime-shot.start)>.04)try{v.currentTime=shot.start}catch{}}
function drawAutoBackdrop(t,w,h,full=false){
 const info=sceneAt(t);if(!info)return null;const {scene:s,ix,local,duration}=info,area=full?h:(h>w?h*.51:h*.7),asset=s.asset;
 if(lastScene!==ix){
  const old=mediaScenes[lastScene]?.asset;transitionFrame=null;transitionStart=null;
  if(running&&readyVisual(old)&&asset){try{const snap=document.createElement("canvas");snap.width=Math.min(720,w);snap.height=Math.round(snap.width*area/w);cover(old,0,0,snap.width,snap.height,snap.getContext("2d"));transitionFrame=snap}catch{}}
  old?.pause?.();lastScene=ix;playRetryAt=-Infinity;
  if(running&&preparedScene!==ix)prepareShot(s,ix);
 }
 if(running&&asset?.tagName==="VIDEO"){
  const shot=shotWindow(s,duration);
  if(asset.playbackRate!==shot.speed)asset.playbackRate=shot.speed;
  if(!asset.seeking&&!asset.loop&&(asset.ended||asset.currentTime>=shot.end-.035)&&duration-local>.04){
   try{asset.currentTime=shot.start}catch{}
  }
  if(asset.paused&&!asset.seeking&&performance.now()-playRetryAt>200){playRetryAt=performance.now();asset.play().catch(()=>{})}
 }
 if(running&&duration-local<.85&&ix+1<mediaScenes.length&&preparedScene!==ix+1){preparedScene=ix+1;prepareShot(mediaScenes[ix+1],ix+1)}
 if(asset){
  const ready=readyVisual(asset);
  if(transitionFrame&&ready&&transitionStart===null)transitionStart=t;
  const x=transitionFrame?(transitionStart===null?0:Math.min(1,Math.max(0,(t-transitionStart)/.65))):1,alpha=x*x*(3-2*x);
  if(transitionFrame&&alpha<1)cover(transitionFrame,0,0,w,area);
  if(ready){ctx.save();ctx.globalAlpha=alpha;ctx.translate(w/2,area/2);const zoom=asset.tagName==="VIDEO"?1:1+Math.min(.10,.07*local/duration);ctx.scale(zoom,zoom);cover(asset,-w/2,-area/2,w,area);ctx.restore()}
  if(alpha>=1)transitionFrame=null;
  if(!full){const fade=ctx.createLinearGradient(0,0,0,area);fade.addColorStop(0,"#101216aa");fade.addColorStop(.6,"#10121600");fade.addColorStop(1,"#101216");ctx.fillStyle=fade;ctx.fillRect(0,0,w,area)}
 }
 return info
}
function stopAutoPlayback(){for(const s of mediaScenes)if(s.asset?.tagName==="VIDEO")s.asset.pause();lastScene=-1;preparedScene=-1;transitionFrame=null;transitionStart=null;playRetryAt=-Infinity}
mediaControls();

async function loadMediaProviders(){const el=$("mediaProviders");if(!el)return;try{const r=await fetch("/api/media?providers=1",{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const d=await r.json();if(!Array.isArray(d.providers))throw Error();const active=d.providers.filter(x=>x.enabled).map(x=>x.name),off=d.providers.filter(x=>!x.enabled).map(x=>x.name);el.textContent="Джерела підключено: "+active.join(", ")+(off.length?". Потрібен ключ: "+off.join(", "):"")+". Наявність кадрів перевіряється під час пошуку."}catch{el.textContent="Не вдалося перевірити налаштування джерел."}}
loadMediaProviders();
