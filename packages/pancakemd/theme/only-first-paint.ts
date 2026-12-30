/**
 * Hides a block for other readers while the page is parsed. Without a choice yet, the reader's own system decides
 * for "os", and any other block stays visible with its label. Only.client.ts keeps it up to date.
 */
export const ONLY_SCRIPT = `function pcOnly(e,v){var k=e.dataset.pcOnly,p=navigator.platform;
if(!v)v=new URLSearchParams(location.search).get(k);
if(!v)try{v=localStorage.getItem("pc-tabs:"+k)}catch(x){}
if(!v&&k==="os")v=/mac|iphone|ipad/i.test(p)?"macos":/win/i.test(p)?"windows":"linux";
if(v){e.dataset.chosen="";e.hidden=e.dataset.values.split(" ").indexOf(v)<0}}
`;
