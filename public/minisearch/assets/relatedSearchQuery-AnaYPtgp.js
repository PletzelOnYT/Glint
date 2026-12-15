import{t as e}from"./logEntries-o_av4Km2.js";import{r as t}from"./textGeneration-CwCS4Afl.js";import{n}from"./textGenerationUtilities-CSQGDUjX.js";var r={Latin:/\p{Script=Latin}/gu,Arabic:/\p{Script=Arabic}/gu,Bengali:/\p{Script=Bengali}/gu,Cyrillic:/\p{Script=Cyrillic}/gu,Devanagari:/\p{Script=Devanagari}/gu,Greek:/\p{Script=Greek}/gu,Hangul:/\p{Script=Hangul}/gu,Hebrew:/\p{Script=Hebrew}/gu,Thai:/\p{Script=Thai}/gu,CJK:/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu},i=Object.keys(r),a={Greek:`Greek`,CJK:`Chinese`,Hangul:`Korean`,Hebrew:`Hebrew`,Thai:`Thai`};function o(e,t){return e.match(r[t])?.length??0}function s(e,t){if(t===`CJK`||t===`Hangul`)return o(e,t);let n=RegExp(`(?:${r[t].source}){3,}`,`gu`);return e.match(n)?.length??0}function c(e){let t,n=0;for(let r of i){let i=s(e,r);r!==`Latin`&&i>n&&(t=r,n=i)}return t??(o(e,`Latin`)>0?`Latin`:void 0)}function l(e,t){let n=c(t);return n?o(e,n)===0?!1:n===`Latin`||i.every(n=>n===`Latin`||o(t,n)>0||o(e,n)<3):!0}function u(e){let t=c(e);return t===`CJK`&&/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(e)?`Japanese`:t&&a[t]}function d(e){return(n(e).trim().split(`
`).pop()?.trim()??``).replace(/^["'“”‘’「」『』«»]/,``).replace(/["'“”‘’「」『』«»]$/,``)}function f(t){return e(`Follow-up search query '${t}' is not in the question's language; searching for the question instead`),``}async function p(n,r){if(n===``||l(n,r))return n;let i=u(r);if(!i)return f(n);e(`Translating follow-up search query '${n}' into ${i}`);let a=d(await t([{role:`user`,content:`Translate this web search query into ${i}, keeping its meaning.

${n}

Respond with only the translated search query.`}]));return l(a,r)?a:f(a)}async function m(n){try{let r=[...n],i=r[r.length-1],a=i.content;r[r.length-1]={...i,content:`Generate a short web search query (no more than 12 words) to find the most relevant and up-to-date information for the following question:

${a}

The query must make sense on its own, without the rest of the conversation: if the question refers to something mentioned earlier, name that thing in the query.

If the question has a relative date, copy it word for word instead of writing a date.

Ensure the generated web search query is in the same language as the question above.

Respond with only the search query text, no quotes or additional text.`};let o=await p(d(await t(r)),a);return e(`Generated follow-up search query: '${o}'`),o}catch(t){return e(`Error generating follow-up search query: ${t}`),``}}export{m as generateRelatedSearchQuery};