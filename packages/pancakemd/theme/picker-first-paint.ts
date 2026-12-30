/**
 * Shows the block that the reader chose earlier while the page is parsed, so nothing jumps after the first paint.
 * The address wins (?api-language=go). CodePicker.client.ts calls the same function after a live edit.
 */
export const PICKER_SCRIPT = `function pcPicker(g){var k=g.dataset.pcPicker,s=g.querySelector("select"),p=g.children[1].children,v=k&&new URLSearchParams(location.search).get(k),i,f=function(x){return [].findIndex.call(s.options,function(o){return o.value===x})};
i=f(v);if(i<0&&k){try{i=f(localStorage.getItem("pc-tabs:"+k))}catch(e){}}
i=Math.max(i,0);s.selectedIndex=i;[].forEach.call(p,function(e,n){n===i?e.removeAttribute("hidden"):e.setAttribute("hidden","until-found")})}
`;
