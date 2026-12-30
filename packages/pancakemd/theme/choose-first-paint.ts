/** Checks the reader's earlier choice while the page is parsed, by the same rules as the tabs. */
export const CHOOSE_SCRIPT = `function pcChoose(e,v){var k=e.dataset.pcChoose,p=navigator.platform;
if(!v)v=new URLSearchParams(location.search).get(k);
if(!v)try{v=localStorage.getItem("pc-tabs:"+k)}catch(x){}
if(!v&&k==="os")v=/mac|iphone|ipad/i.test(p)?"macos":/win/i.test(p)?"windows":"linux";
[].forEach.call(e.querySelectorAll("input"),function(i){i.checked=i.value===v})}
`;
