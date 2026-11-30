// Fractional-inch parsing and formatting (1/16" resolution), extracted verbatim from the
// original inline application script.
export function parseInches(s){s=String(s).trim().replace(/[″″]/g,'');if(!s)return NaN;let sign=1;if(s[0]==='-'){sign=-1;s=s.slice(1).trim()}let n=0;for(const p of s.split(/\s+/)){if(p.includes('/')){const[a,b]=p.split('/').map(Number);if(!b)return NaN;n+=a/b}else{const v=Number(p);if(!Number.isNaN(v))n+=v}}return sign*n}
export function fmt(n){const sign=n<0?'-':'';n=Math.abs(n);let w=Math.floor(n+1e-8),num=Math.round((n-w)*16),den=16;if(num===16){w++;num=0}if(!num)return sign+w;let a=num,b=den;while(b){const t=b;b=a%b;a=t}return sign+(w?w+' ':'')+(num/a)+'/'+(den/a)}
