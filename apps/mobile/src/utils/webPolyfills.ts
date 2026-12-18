/**
 * Blocking `<head>` polyfills for legacy browsers / older Android System WebViews
 * (e.g. Chrome Mobile 90 on Android 11, where native builds of React Navigation
 * and third-party scripts such as Vercel Speed Insights call ES2022/ES2023 APIs).
 *
 * Referenced Sentry issues:
 * - REACT-NATIVE-Q: `Object.hasOwn` (ES2022, Chrome 93+)
 * - REACT-NATIVE-Y / REACT-NATIVE-Z / REACT-NATIVE-10: `Array.prototype.at` (ES2022, Chrome 92+)
 * - Follow-on guard in Speed Insights: `Array.prototype.findLast` (ES2023, Chrome 97+)
 *
 * Kept strict ES5 (`var` and `function` only) because this runs directly in the
 * browser before the Metro bundle evaluates.
 */
export const WEB_COMPAT_POLYFILL_SCRIPT = [
  "if(!Object.hasOwn){Object.defineProperty(Object,'hasOwn',{value:function(o,k){return Object.prototype.hasOwnProperty.call(o,k);},writable:true,configurable:true});}",
  "if(!Array.prototype.at){Object.defineProperty(Array.prototype,'at',{value:function(n){var a=Object(this),l=a.length>>>0,i=Number(n);i=i!==i||i===0?0:i<0?Math.ceil(i):Math.floor(i);if(i<0)i+=l;return i<0||i>=l?undefined:a[i];},writable:true,configurable:true});}",
  "if(!Array.prototype.findLast){Object.defineProperty(Array.prototype,'findLast',{value:function(fn,t){if(typeof fn!=='function')throw new TypeError(fn+' is not a function');var a=Object(this),l=a.length>>>0;for(var k=l-1;k>=0;k--){var v=a[k];if(fn.call(t,v,k,a))return v;}return undefined;},writable:true,configurable:true});}",
].join('');
