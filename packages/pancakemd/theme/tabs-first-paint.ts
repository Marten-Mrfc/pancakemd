/**
 * Selects the reader's earlier choice while the page is parsed, so nothing jumps after the first paint.
 * The order is the address (?os=macos), the last choice, and for tabs named after systems the reader's own one.
 * Tabs.client.ts calls the same function after a live edit.
 */
export const TABS_SCRIPT = `function pcTabs(g){var k=g.dataset.pcTabs,b=[].slice.call(g.firstElementChild.children),p=g.children[1].children,v,i,f=function(x){return x?b.findIndex(function(e){return e.dataset.value===x}):-1};
i=f(new URLSearchParams(location.search).get(k));
if(i<0){try{v=localStorage.getItem("pc-tabs:"+k)}catch(e){}i=f(v)}
if(i<0&&b.filter(function(e){return/^(windows|macos|mac|linux)$/.test(e.dataset.value)}).length>1){v=navigator.platform;i=/mac|iphone|ipad/i.test(v)?Math.max(f("macos"),f("mac")):f(/win/i.test(v)?"windows":"linux")}
if(i>0)b.forEach(function(e,n){e.setAttribute("aria-selected",n===i);e.tabIndex=n===i?0:-1;n===i?(p[n].removeAttribute("hidden"),p[n].tabIndex=0):(p[n].setAttribute("hidden","until-found"),p[n].removeAttribute("tabindex"))})}
`;
