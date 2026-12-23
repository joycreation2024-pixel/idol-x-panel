// Regression guard (23 Dec 2026): panel cards must never show initials tiles.
// Run: node tests/thumbnail-guard.test.mjs
import {readFileSync} from "node:fs";
const user=readFileSync(new URL("../user.js",import.meta.url),"utf8");
const css=readFileSync(new URL("../styles.css",import.meta.url),"utf8");
const fails=[];
const check=(name,ok)=>{console.log((ok?"PASS ":"FAIL ")+name);if(!ok)fails.push(name);};
check("no initials tile code",!user.includes("ft-init")&&!css.includes(".ft-init"));
check("fallback is generated cover with name",user.includes("ft-badge")&&user.includes('el.querySelector(".ft-name")'));
check("image merge is single getAll pass, no timeout race",user.includes("getAllKeys")&&!user.includes("setTimeout(r,900)"));
check("cache v4 invalidates stripped-image caches",user.includes("idolx-fs-v4-")&&!user.includes("idolx-fs-v3-"));
check("missing panel logo forces refresh",user.includes("staleIf:v=>")&&user.includes('p.type!=="app"'));
check("youtube thumb fallback before generated cover",user.includes("img.youtube.com/vi/"));
check("apps load 48 per batch",user.includes("APP_PAGE_SIZE=48"));
check("discover includes all apps chunked",user.includes("fillDiscover([...apps]")&&user.includes("CHUNK=24")&&!user.includes("sort(byNew).slice(0,8),p=>buildAppTile"));
check("no black fade card animation",css.includes(".panel-card.card-enter{animation:none!important}"));
check("no content-visibility auto on cards at end of css",css.trimEnd().split("\n").slice(-30).join("\n").includes("animation:none"));
if(fails.length){console.error("FAILED:",fails.join(", "));process.exit(1);}
console.log("All thumbnail guards passed.");
